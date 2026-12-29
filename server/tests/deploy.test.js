'use strict';

// 공용 키 테스트 결제, 글꼴, 배포 준비 시험. 외부에 연결하지 않는다. 토스는 주입한 대역만 쓴다.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash, randomBytes } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../index');
const { DOCS_KEYS } = require('../payments');
const { FILES, DIR } = require('../../deploy/fonts');
const { layout } = require('./fixtures');
const { request } = require('./http');

const top = path.join(__dirname, '..', '..');
const local = 'http://127.0.0.1:8000';
const random = n => randomBytes(n).toString('hex');

function site(t, env = {}, send = async () => { throw Error('외부 요청 금지'); }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'feng-deploy-'));
  const server = createServer({ ORDER_DIR: dir, ...env }, send);
  t.after(() => { server.close(); fs.rmSync(dir, { recursive: true }); });
  return server;
}
/** 공용 키 모드에서 주문 하나를 만들고 토스 대역을 붙인다. */
async function docsOrder(t, env = {}) {
  const calls = [];
  const data = { paymentKey: 'tgen_' + random(12), status: 'DONE', totalAmount: 9900, balanceAmount: 9900, currency: 'KRW' };
  let broken = false;
  const server = site(t, { PAYMENT_MODE: 'toss-docs', ...env }, async (url, opts) => {
    calls.push({ url, opts });
    if (broken && opts.method === 'POST') throw Error('connection lost');
    return { ok: true, json: async () => ({ ...data }) };
  });
  const config = await request(server, local + '/api/config');
  const cookie = config.headers['set-cookie'][0].split(';')[0];
  const headers = { origin: local, cookie, 'content-type': 'application/json' };
  const post = (url, body) => request(server, local + url, { method: 'POST', headers, body: JSON.stringify(body) });
  const get = url => request(server, local + url, { headers: { cookie } });
  const created = await post('/api/orders', { input: layout(), consent: true, requestId: random(16) });
  assert.equal(created.status, 201, created.text);
  data.orderId = created.data.id;
  return { server, calls, data, config, post, get, order: created.data, base: '/api/orders/' + created.data.id,
    approval: { amount: 9900, paymentKey: data.paymentKey }, breakLine() { broken = true; } };
}

test('공용 키 모드는 키를 넣지 않아도 시작하고 테스트 결제라고 알려요', async t => {
  const { server, config, order } = await docsOrder(t);
  assert.equal(config.data.mode, 'toss-docs');
  assert.match(config.data.label, /테스트 결제 · 실제 결제가 없어요/);
  assert.equal(order.mode, 'toss-docs');
  assert.equal(order.clientKey, DOCS_KEYS.clientKey);
  assert.ok(!order.mockKey);
  for (const page of ['/', '/orders.html']) {
    assert.match((await request(server, local + page)).text, /공용 키 테스트 결제 · 실제 결제가 없어요/);
  }
  const script = (await request(server, local + '/js/orders.js')).text;
  assert.ok(script.includes('실제 돈은 빠져나가지 않아요') && script.includes('id="practice"'));
});
test('공용 키는 결제위젯용 한 쌍이고 시크릿 키는 응답에 나오지 않아요', async t => {
  assert.match(DOCS_KEYS.clientKey, /^test_gck_docs_/);
  assert.match(DOCS_KEYS.secretKey, /^test_gsk_docs_/);
  const { server, config, order, get, base } = await docsOrder(t);
  const seen = [config.text, JSON.stringify(order), (await get(base)).text];
  for (const file of ['/', '/orders.html', '/js/orders.js', '/js/checkout.js', '/js/app.js']) seen.push((await request(server, local + file)).text);
  assert.ok(seen.every(text => !text.includes('gsk')));
});
test('공용 키 모드에서 승인하고 리포트를 열면 환불할 수 없어요', async t => {
  const { calls, post, get, base, approval, order } = await docsOrder(t);
  assert.equal((await get(base + '/report')).status, 403);
  assert.equal((await post(base + '/confirm', { ...approval, amount: 1 })).status, 409);
  assert.equal(calls.length, 0);
  assert.equal((await post(base + '/confirm', approval)).data.status, 'paid');
  assert.equal(calls[0].url, 'https://api.tosspayments.com/v1/payments/confirm');
  assert.equal(calls[0].opts.headers.Authorization, 'Basic ' + Buffer.from(DOCS_KEYS.secretKey + ':').toString('base64'));
  assert.deepEqual(JSON.parse(calls[0].opts.body), { orderId: order.id, ...approval });
  assert.match((await get(base + '/report')).data.html, /비보 처방/);
  assert.equal((await post(base + '/refund', { full: true })).status, 409);
});
test('공용 키 모드에서 열기 전에는 전액 환불하고 다시 열 수 없어요', async t => {
  const { calls, data, post, get, base, approval } = await docsOrder(t);
  await post(base + '/confirm', approval);
  Object.assign(data, { status: 'CANCELED', balanceAmount: 0 });
  assert.equal((await post(base + '/refund', { full: true })).data.status, 'refunded');
  assert.ok(calls.at(-1).url.endsWith('/' + data.paymentKey + '/cancel'));
  assert.equal((await get(base + '/report')).status, 403);
});
test('공용 키 모드는 주문번호가 아니라 결제 키로 조회해요', async t => {
  // 결제위젯 시크릿 키로는 주문번호 조회를 쓸 수 없다
  const order = await docsOrder(t);
  order.breakLine();
  assert.equal((await order.post(order.base + '/confirm', order.approval)).data.status, 'paid');
  const lookup = order.calls.at(-1);
  assert.equal(lookup.opts.method, 'GET');
  assert.equal(lookup.url, 'https://api.tosspayments.com/v1/payments/' + order.data.paymentKey);
  assert.ok(order.calls.every(call => !call.url.includes('/orders/')));
});
test('문서의 공용 키가 바뀌면 환경변수 한 쌍으로 덮어쓸 수 있어요', async t => {
  const env = { TOSS_CLIENT_KEY: 'test_gck_docs_' + random(8), TOSS_SECRET_KEY: 'test_gsk_docs_' + random(8) };
  const { calls, order, post, base, approval } = await docsOrder(t, env);
  assert.equal(order.clientKey, env.TOSS_CLIENT_KEY);
  await post(base + '/confirm', approval);
  assert.equal(calls[0].opts.headers.Authorization, 'Basic ' + Buffer.from(env.TOSS_SECRET_KEY + ':').toString('base64'));
});
test('공용 키 모드는 외부 공개, 운영 환경, 섞인 키로 시작하지 않아요', async t => {
  const pair = (kind, client, secret) => ({ TOSS_CLIENT_KEY: `${kind}_${client}_${random(8)}`, TOSS_SECRET_KEY: `${kind}_${secret}_${random(8)}` });
  for (const extra of [{ NODE_ENV: 'production' }, { PUBLIC_ORIGIN: 'https://shop.example' }, { HOST: '0.0.0.0' },
    { TOSS_CLIENT_KEY: DOCS_KEYS.clientKey }, { TOSS_SECRET_KEY: DOCS_KEYS.secretKey },
    pair('live', 'gck', 'gsk'), pair('test', 'ck', 'sk')]) {
    assert.throws(() => createServer({ PAYMENT_MODE: 'toss-docs', ...extra }), undefined, JSON.stringify(Object.keys(extra)));
  }
  assert.throws(() => createServer({ PAYMENT_MODE: 'mock', HOST: '0.0.0.0' }));
  const server = site(t, { PAYMENT_MODE: 'toss-docs' });
  assert.equal((await request(server, local + '/', { address: '203.0.113.1' })).status, 403);
  assert.equal((await request(server, local + '/', { headers: { host: 'bad.example' } })).status, 403);
});
test('결제위젯 키를 시험·운영 모드에 넣으면 시작하지 않아요', () => {
  const common = { PUBLIC_ORIGIN: 'https://shop.example', ORDER_KEY: random(32) };
  assert.throws(() => createServer({ ...common, PAYMENT_MODE: 'toss-test', TOSS_CLIENT_KEY: DOCS_KEYS.clientKey, TOSS_SECRET_KEY: DOCS_KEYS.secretKey }));
  assert.throws(() => createServer({ ...common, PAYMENT_MODE: 'toss-test' })); // 키가 없을 때 공용 키로 넘어가지 않는다
  assert.throws(() => createServer({ ...common, PAYMENT_MODE: 'toss', LIVE_PAYMENTS: 'approved', TOSS_CLIENT_KEY: DOCS_KEYS.clientKey, TOSS_SECRET_KEY: DOCS_KEYS.secretKey }));
});

test('상태 확인 주소는 어디서 물어도 정상 여부만 답해요', async t => {
  const server = site(t, { PAYMENT_MODE: 'toss-test', PUBLIC_ORIGIN: 'https://shop.example', ORDER_KEY: random(32),
    TOSS_CLIENT_KEY: 'test_ck_' + random(8), TOSS_SECRET_KEY: 'test_sk_' + random(8) });
  const res = await request(server, local + '/healthz', { address: '10.0.0.7' });
  assert.equal(res.status, 200);
  assert.deepEqual(res.data, { ok: true });
  assert.ok(!res.headers['set-cookie']);
  assert.equal((await request(server, local + '/')).status, 403); // 다른 주소는 그대로 Host를 검사한다
});
test('화면이 부르는 스타일, 스크립트, 라이선스를 모두 제공해요', async t => {
  const server = site(t);
  for (const page of ['/', '/landing.html', '/orders.html', '/terms.html', '/privacy.html', '/refund.html']) {
    const html = (await request(server, local + page)).text;
    assert.ok(html.includes('href="css/fonts.css"'), page);
    for (const [, file] of html.matchAll(/(?:src|href)="((?:css|js)\/[^"]+)"/g)) {
      assert.equal((await request(server, local + '/' + file)).status, 200, page + ' ' + file);
    }
  }
  const license = await request(server, local + '/fonts/LICENSE.txt');
  assert.equal(license.status, 200);
  assert.match(license.headers['content-type'], /text\/plain/);
  for (const line of ['Copyright (c) 2021, Kil Hyung-jin', "Reserved Font Name 'Pretendard'", 'SIL OPEN FONT LICENSE Version 1.1']) {
    assert.ok(license.text.includes(line), line);
  }
});
test('글꼴 선언은 내려받기 목록과 같고 굵기는 400과 600뿐이에요', () => {
  const css = fs.readFileSync(path.join(top, 'app', 'css', 'fonts.css'), 'utf8');
  const urls = [...css.matchAll(/url\("\.\.\/fonts\/([^"]+)"\)/g)].map(m => m[1]);
  assert.deepEqual([...urls].sort(), Object.keys(FILES).sort());
  assert.deepEqual([...new Set([...css.matchAll(/font-weight:\s*(\d+)/g)].map(m => m[1]))].sort(), ['400', '600']);
  assert.equal((css.match(/font-display:\s*swap/g) || []).length, 3);
  assert.ok(css.includes('SIL Open Font License 1.1') && css.includes('LICENSE.txt'));
});
test('글꼴 파일이 제작자 원본과 같고 글꼴 형식으로 내려가요', async t => {
  const missing = Object.keys(FILES).filter(name => !fs.existsSync(path.join(DIR, name)));
  if (missing.length) return t.skip('글꼴이 없어요. node deploy/fonts.js를 먼저 실행하세요.');
  const server = site(t);
  for (const [name, hash] of Object.entries(FILES)) {
    const data = fs.readFileSync(path.join(DIR, name));
    assert.equal(createHash('sha256').update(data).digest('hex'), hash, name);
    const res = await request(server, local + '/fonts/' + name);
    assert.equal(res.status, 200);
    assert.equal(res.headers['content-type'], 'font/woff2');
    assert.equal(Number(res.headers['content-length']), data.length);
  }
});

test('서버가 읽는 환경변수가 README와 견본에 모두 있어요', () => {
  const read = file => fs.readFileSync(path.join(top, file), 'utf8');
  const names = new Set([...read('server/index.js').matchAll(/\benv\.([A-Z_]+)/g)].map(m => m[1]));
  assert.ok(names.size >= 10, [...names].join(', '));
  const readme = read('README.md');
  const sample = read('.env.example');
  for (const name of names) {
    assert.ok(readme.includes('`' + name + '`'), 'README ' + name);
    assert.match(sample, new RegExp(`^#?${name}=`, 'm'), '.env.example ' + name);
  }
  assert.doesNotMatch(sample, /^[A-Z_]+=\s*$/m); // 빈 값이 도커와 systemd의 설정을 덮어쓰지 않게 한다
  assert.doesNotMatch(sample, /(?:live|test)_g?[cs]k_\w{8}/); // 견본에 키를 적지 않는다
});
test('배포 이미지에는 공개할 화면과 서버만 들어가요', () => {
  const read = file => fs.readFileSync(path.join(top, file), 'utf8');
  const allow = read('.dockerignore').split('\n').filter(line => line && !line.startsWith('#'));
  assert.equal(allow[0], '*');
  const inside = file => allow.slice(1).some(rule => {
    const name = rule.slice(1);
    return file === name || file.startsWith(name + '/') || (name === 'server/*.js' && /^server\/[^/]+\.js$/.test(file));
  });
  const served = [...read('server/index.js').matchAll(/'((?:css|js|fonts)\/[^']+|[a-z]+\.html)'/g)].map(m => 'app/' + m[1]);
  assert.ok(served.length > 12);
  for (const file of [...served, 'server/index.js', 'server/offline-demo.js', 'package.json', 'deploy/fonts.js']) {
    assert.ok(inside(file), file);
  }
  for (const file of ['.env', 'server/data/toss/x.enc', 'server/tests/api.test.js', 'app/landing.html', 'app/tests/app.test.js', 'fengshui-mvp-demo.html', 'docs/PRD.md']) {
    assert.ok(!inside(file), file);
  }
  const docker = read('Dockerfile');
  assert.ok(docker.includes('USER node') && docker.includes('NODE_ENV=production') && docker.includes('/healthz'));
  assert.equal(JSON.parse(read('package.json')).dependencies, undefined);
});
