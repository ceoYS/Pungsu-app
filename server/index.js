'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { FileStore } = require('./store');
const { mockAdapter, tossAdapter } = require('./payments');
const { Orders, hash } = require('./orders');
const { check, RequestError } = require('./error');
const { seller, render } = require('./business');

const files = new Map([
  ['/', 'index.html'], ['/index.html', 'index.html'], ['/landing.html', 'shop.html'],
  ...['css/app.css', 'css/fonts.css', 'js/app.js', 'js/templates.js', 'js/calc.js', 'js/ipchun.js', 'js/compass.js',
    'js/catalog.js', 'js/checkout.js', 'js/orders.js', 'js/start.js', 'orders.html',
    'terms.html', 'privacy.html', 'refund.html', 'fonts/LICENSE.txt',
    ...['Light', 'Regular', 'SemiBold'].map(weight => `fonts/Pretendard-${weight}.subset.woff2`)].map(file => ['/' + file, file])
]);
const types = { '.css': 'text/css', '.html': 'text/html', '.js': 'text/javascript', '.txt': 'text/plain', '.woff2': 'font/woff2' };
const loopback = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const modes = {
  mock: '모의 결제 · 실제 결제가 없어요',
  'toss-docs': '토스페이먼츠 공용 키 테스트 결제 · 실제 결제가 없어요',
  'toss-test': '토스페이먼츠 시험 결제 · 실제 결제가 없어요',
  toss: '카드 결제'
};
// 이 기기에서만 여는 모드. 공용 테스트 키는 누구나 무료로 승인할 수 있어서 외부에 공개하지 않는다.
const localModes = new Set(['mock', 'toss-docs']);

function config(env) {
  const mode = env.PAYMENT_MODE || 'mock';
  if (!Object.hasOwn(modes, mode)) throw Error('PAYMENT_MODE를 확인하세요.');
  const local = localModes.has(mode);
  if (local && (env.NODE_ENV === 'production' || env.PUBLIC_ORIGIN || (env.HOST && !loopback.has(env.HOST)))) {
    throw Error('모의 결제와 공용 키 테스트는 외부 주소가 없는 로컬 개발 환경에서만 켤 수 있어요.');
  }
  if (mode === 'mock' && (env.TOSS_SECRET_KEY || env.TOSS_CLIENT_KEY)) throw Error('모의 결제에는 PG 키를 함께 쓰지 않아요.');
  const origin = env.PUBLIC_ORIGIN;
  if (!local) {
    if (!origin || new URL(origin).origin !== origin || !origin.startsWith('https://')) throw Error('PUBLIC_ORIGIN에 HTTPS 출처를 지정하세요.');
    if (!env.ORDER_KEY) throw Error('ORDER_KEY가 필요해요.');
    if (mode === 'toss' && env.LIVE_PAYMENTS !== 'approved') throw Error('실결제 승인 설정이 없어요.');
  }
  if (env.ORDER_KEY && !/^[a-f\d]{64}$/i.test(env.ORDER_KEY)) throw Error('ORDER_KEY는 64자리 16진수예요.');
  const business = seller(env);
  if (mode === 'toss' && !business) throw Error('실결제에는 사업자 정보(BIZ_*)가 모두 필요해요. .env.example을 확인하세요.');
  return {
    mode, origin, business, clientKey: env.TOSS_CLIENT_KEY, secretKey: env.TOSS_SECRET_KEY,
    key: env.ORDER_KEY ? Buffer.from(env.ORDER_KEY, 'hex') : null,
    directory: path.join(env.ORDER_DIR || path.join(__dirname, 'data'), mode)
  };
}

async function readBody(req) {
  check(/^application\/json(?:;\s*charset=utf-8)?$/i.test(req.headers['content-type'] || ''), 'JSON 요청만 받아요.', 415);
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    check(size <= 16384, '요청이 너무 커요.', 413);
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString()); }
  catch { throw new RequestError(400, '요청을 읽지 못했어요.'); }
}

function createServer(env = process.env, send) {
  const settings = config(env);
  const { mode, directory, key, origin, business } = settings;
  const pg = mode === 'mock' ? mockAdapter() : tossAdapter(settings, send);
  const store = new FileStore(directory, key);
  const orders = new Orders(store, pg);
  const cookie = origin ? '__Host-fengshui' : 'fengshui_local';
  const limits = new Map();
  const setSession = (res, token) => res.setHeader('Set-Cookie',
    `${cookie}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000${origin ? '; Secure' : ''}`);

  async function handle(req, res) {
    // 배포 환경의 상태 확인용. 주소 검사보다 먼저 답하고 설정이나 주문은 알려주지 않는다.
    if (req.url === '/healthz' && req.method === 'GET') return { ok: true };
    const host = req.headers.host;
    if (origin) {
      check(host === new URL(origin).host, '허용하지 않은 주소예요.', 403);
    } else {
      check(loopback.has(req.socket.remoteAddress) && /^(?:localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host)
        && !req.headers.forwarded && !req.headers['x-forwarded-for'] && !req.headers['x-forwarded-host'],
      '모의 결제와 공용 키 테스트는 로컬에서만 쓸 수 있어요.', 403);
    }
    const [pathname] = req.url.split('?');
    const post = req.method === 'POST';
    if (files.has(pathname)) {
      check(req.method === 'GET' || req.method === 'HEAD', '요청 방식을 확인해 주세요.', 405);
      const file = files.get(pathname);
      const sdk = file === 'orders.html' && mode !== 'mock';
      const toss = sdk ? ' https://*.tosspayments.com https://*.toss.im' : '';
      res.setHeader('Content-Security-Policy', `default-src 'self'; script-src 'self'${toss}; connect-src 'self'${toss}; frame-src 'self'${toss}; style-src 'self' 'unsafe-inline'; img-src 'self' data:${toss}; frame-ancestors 'none'; base-uri 'none'; object-src 'none'`);
      const full = path.join(__dirname, '..', 'app', file);
      if (file.endsWith('.woff2')) {
        // 글꼴은 deploy/fonts.js로 받는다. 없으면 화면은 기기 글꼴로 나온다.
        check(fs.existsSync(full), '글꼴 파일이 없어요.', 404);
        res.setHeader('Content-Type', types['.woff2']);
        res.setHeader('Cache-Control', 'public, max-age=604800');
        return res.end(fs.readFileSync(full));
      }
      res.setHeader('Content-Type', types[path.extname(file)] + '; charset=utf-8');
      let data = fs.readFileSync(full, 'utf8');
      if (file.endsWith('.html')) data = render(data, { mode: modes[mode], data: business, live: mode === 'toss', origin });
      return res.end(data);
    }

    check(pathname.startsWith('/api/') && req.url === pathname, '주소를 확인해 주세요.', 404);
    check(!req.headers['sec-fetch-site'] || req.headers['sec-fetch-site'] === 'same-origin', '같은 사이트에서 요청해 주세요.', 403);
    if (post || req.headers.origin) check(req.headers.origin === (origin || 'http://' + host), '요청 출처가 달라요.', 403);
    if (!post) check(req.method === 'GET' && !req.headers['transfer-encoding'] && !Number(req.headers['content-length']),
      '요청 방식을 확인해 주세요.', 405);
    const token = (req.headers.cookie || '').split(/;\s*/).find(x => x.startsWith(cookie + '='))?.slice(cookie.length + 1);
    const valid = typeof token === 'string' && /^[a-f0-9]{64}$/.test(token);
    if (pathname === '/api/config' && !post) {
      if (!valid) setSession(res, crypto.randomBytes(32).toString('hex'));
      return { mode, label: modes[mode] };
    }
    check(valid, '주문한 브라우저에서 쿠키를 허용해 주세요.', 401);
    const owner = hash(token);
    if (pathname === '/api/orders' && post) {
      const count = limits.get(owner) || 0;
      check(count < 20, '잠시 뒤에 다시 시도해 주세요.', 429);
      limits.set(owner, count + 1);
      const order = await orders.create(owner, await readBody(req));
      setSession(res, token);
      res.statusCode = 201;
      return order;
    }
    const found = /^\/api\/orders\/([0-9a-f]{40})(?:\/(confirm|report|refund))?$/.exec(pathname);
    check(found, '주문을 찾을 수 없어요.', 404);
    const [, id, action] = found;
    check(post === ['confirm', 'refund'].includes(action), '요청 방식을 확인해 주세요.', 405);
    return orders.access(owner, id, action, post ? await readBody(req) : undefined);
  }

  const server = http.createServer({ requestTimeout: 20000, headersTimeout: 10000 }, async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    try {
      const data = await handle(req, res);
      if (!res.writableEnded) res.end(JSON.stringify(data));
    } catch (err) {
      res.statusCode = err instanceof RequestError ? err.status : 500;
      if (res.statusCode === 500) console.error('서버 처리 실패', err.code || err.name);
      res.end(JSON.stringify({ error: res.statusCode === 500 ? '처리하지 못했어요. 잠시 뒤 주문 내역을 확인해 주세요.' : err.message }));
    }
  });
  const minute = setInterval(() => limits.clear(), 60000).unref();
  const clean = () => orders.clean().catch(() => console.error('만료 주문 정리 실패. 저장소와 키를 확인하세요.'));
  const sweep = setInterval(clean, 300000).unref();
  server.once('listening', clean);
  server.on('close', () => { clearInterval(sweep); clearInterval(minute); });
  return server;
}

if (require.main === module) {
  const port = Number(process.env.PORT || 8000);
  // 기본은 이 기기에서만 받는다. 컨테이너처럼 프록시가 다른 주소에 있을 때만 HOST를 바꾼다.
  const server = createServer().listen(port, process.env.HOST || '127.0.0.1', () => {
    console.log('풍수 집평가', process.env.PUBLIC_ORIGIN || 'http://127.0.0.1:' + port, process.env.PAYMENT_MODE || 'mock');
  });
  // 재배포할 때 진행 중인 승인과 저장을 마치고 끝낸다.
  for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => server.close(() => process.exit(0)));
}

module.exports = { createServer };
