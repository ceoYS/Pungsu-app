'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../index');
const { FileStore } = require('../store');
const { layout, compare } = require('./fixtures');
const { request } = require('./http');
const C = require('../../app/js/calc');
const T = require('../../app/js/templates');
const root = 'http://127.0.0.1:8000';
const random = n => randomBytes(n).toString('hex');
const bodyOf = (input = layout()) => ({ input, consent: true, requestId: random(16) });

function site(t, config = {}, send) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'feng-test-'));
  const env = { ORDER_DIR: dir, ORDER_KEY: random(32), ...config };
  const origin = env.PUBLIC_ORIGIN || root;
  let server = createServer(env, send);
  t.after(() => { server.close(); fs.rmSync(dir, { recursive: true }); });
  async function client() {
    const res = await request(server, origin + '/api/config');
    const cookie = res.headers['set-cookie'][0].split(';')[0];
    const get = (url, headers = {}) => request(server, origin + url, { headers: { cookie, ...headers } });
    const post = (url, body, headers = {}) => request(server, origin + url, { method: 'POST',
      headers: { origin, cookie, 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
    const create = async body => {
      const result = await post('/api/orders', body || bodyOf());
      assert.equal(result.status, 201, result.text);
      const o = result.data;
      return { o, base: '/api/orders/' + o.id, approval: { amount: o.amount, paymentKey: o.mockKey } };
    };
    return { get, post, create, cookie, config: res };
  }
  return { dir, env, client, get server() { return server; }, restart() { server.close(); server = createServer(env, send); } };
}

test('무료 HTML·JS·CSS·랜딩 어디에도 유료 규칙과 처방 원문이 없어요', async t => {
  const { get } = await site(t).client();
  const r = C.evaluateGua(layout().houses[0], 0);
  const hidden = [...r.reports[0].verdicts.flatMap(v => [...T.ruleText(v), ...v.source_ids.map(T.sourceLine)]),
    ...r.reports[0].remedies.flatMap(v => T.remedyText(v).lines.flatMap(([, sentences]) => sentences)),
    ...Object.values(T.SHAPE).flatMap(s => [...s.rule, ...s.meaning]), 'function buildRemedies', '어느 자리를 먼저 쓸까요?', '끝자리가 1·2면 동쪽'];
  for (const file of ['/', '/index.html', '/css/app.css', '/landing.html', '/orders.html', '/terms.html', '/privacy.html', '/refund.html',
    ...['start','catalog','app','calc','checkout','compass','orders','templates'].map(name => '/js/' + name + '.js')]) {
    const res = await get(file);
    assert.equal(res.status, 200, file);
    for (const line of hidden) assert.ok(!res.text.includes(line), file + '에 노출 · ' + line);
  }
});
test('서버 파일, 예전 랜딩 시안, 테스트, 폴더 이동 경로는 공개하지 않아요', async t => {
  const { get } = await site(t).client();
  for (const file of ['/server/evidence.js', '/app/landing.html', '/landing-a.html', '/tests/app.test.js', '/server/data/mock/.mock-key',
    '/%2e%2e%2fserver%2fremedies.js', '/.env', '/fengshui-mvp-demo.html', '/js/templates.js.map']) {
    assert.equal((await get(file)).status, 404);
  }
});
test('로컬 모드에서 외부 요청, 위조 Host, 교차 출처, JSON 이외의 요청을 막아요', async t => {
  const site1 = site(t);
  const { post, get, config } = await site1.client();
  assert.match(config.headers['set-cookie'][0], /HttpOnly; SameSite=Lax/);
  assert.equal((await request(site1.server, root + '/', { address: '203.0.113.1' })).status, 403);
  assert.equal((await get('/', { host: 'bad.example' })).status, 403);
  assert.equal((await get('/', { 'x-forwarded-for': '127.0.0.1' })).status, 403);
  assert.equal((await post('/api/orders', bodyOf(), { origin: 'https://bad.example' })).status, 403);
  assert.equal((await post('/api/orders', bodyOf(), { 'content-type': 'text/plain' })).status, 415);
  assert.equal((await post('/api/orders', 'x'.repeat(17000))).status, 413);
});
test('승인 전 리포트 직접 호출, 승인값 추측, 임의 금액과 환불을 거부해요', async t => {
  const { create, post, get } = await site(t).client();
  const { base, o, approval } = await create();
  assert.equal(o.amount, 9900);
  assert.equal(o.status, 'pending');
  assert.equal((await get(base + '/report')).status, 403);
  assert.equal((await post(base + '/confirm', { ...approval, paymentKey: 'forged' })).status, 403);
  assert.equal((await post(base + '/confirm', { ...approval, amount: 1 })).status, 409);
  assert.equal((await post(base + '/refund', { full: true })).status, 409);
  assert.equal((await get(base)).data.status, 'pending');
});
test('주문번호·결제 상태·금액·생년·주소·본명괘 위조와 동의 누락을 막아요', async t => {
  const { post } = await site(t).client();
  for (const patch of [{ id: random(20) }, { status: 'paid' }, { amount: 1 }, { consent: false }]) {
    assert.equal((await post('/api/orders', { ...bodyOf(), ...patch })).status, 400);
  }
  for (const patch of [{ birthYear: 1990 }, { sex: 'male' }, { address: '위치' }, { gua: 8 }, { product: 'free' }]) {
    assert.equal((await post('/api/orders', bodyOf({ ...layout(), ...patch }))).status, 400);
  }
});
test('다른 브라우저는 주문번호와 승인값을 알아도 승인·열람·환불할 수 없어요', async t => {
  const s = site(t);
  const a = await s.client();
  const b = await s.client();
  const { base, approval } = await a.create();
  assert.equal((await b.post(base + '/confirm', approval)).status, 404);
  assert.equal((await a.post(base + '/confirm', approval)).data.status, 'paid');
  assert.equal((await b.get(base)).status, 404);
  assert.equal((await b.get(base + '/report')).status, 404);
  assert.equal((await b.get(base + '/report', { cookie: '' })).status, 401);
  assert.equal((await b.post(base + '/refund', { full: true })).status, 404);
  assert.equal((await a.get('/api/orders/' + random(20) + '/report')).status, 404);
});
test('모의 승인 후 같은 주문번호로 다른 입력과 상품을 재사용하지 못해요', async t => {
  const { create, post, get } = await site(t).client();
  const body = bodyOf();
  const { base, o, approval } = await create(body);
  await post(base + '/confirm', approval);
  for (const change of [x => { x.gua = 6; }, x => { x.rooms[0].cell = 3; }, x => { x.houses[0].heading = 90; }]) {
    const input = layout();
    change(input);
    assert.equal((await post('/api/orders', { ...body, input })).status, 409);
    assert.equal((await post(base + '/confirm', { ...approval, input })).status, 400);
  }
  assert.equal((await get(base + '/report?product=compare')).status, 404);
  assert.equal((await post(base + '/report', compare())).status, 405);
  const other = await create(bodyOf(compare()));
  assert.equal(other.o.amount, 19900);
  assert.equal((await post(other.base + '/confirm', { amount: 19900, paymentKey: o.mockKey })).status, 403);
  const report = await get(base + '/report');
  assert.match(report.data.html, /어느 자리를 먼저 쓸까요/);
  assert.ok(!report.data.html.includes('손 없는 날'));
  assert.match(report.headers['cache-control'], /no-store/);
});
test('주문 중복, 승인 동시 요청, 재지급, 열람 뒤 환불 차단을 확인해요', async t => {
  const { create, post, get } = await site(t).client();
  const body = bodyOf(compare());
  const { base, o, approval } = await create(body);
  assert.equal((await create(body)).o.id, o.id);
  const results = await Promise.all([1,2,3].map(() => post(base + '/confirm', approval)));
  assert.ok(results.every(r => r.data.paidAt === results[0].data.paidAt && r.data.status === 'paid'));
  const r = await get(base + '/report');
  assert.ok(r.data.html.includes('손 없는 날') && !r.data.html.includes('수납 후보'));
  assert.deepEqual((await get(base + '/report')).data, r.data);
  // 리포트를 연 뒤에는 전액 환불이 되지 않는다 (YSun 결정 2026-12-26)
  assert.equal((await post(base + '/refund', { full: true })).status, 409);
  assert.equal((await get(base + '/report')).status, 200);
});
test('재시작 후에도 암호화 주문과 지급 내역이 남고 민감한 입력은 없어요', async t => {
  const s = site(t);
  const { create, post, get } = await s.client();
  const { base, o, approval } = await create();
  await post(base + '/confirm', approval);
  const first = await get(base + '/report');
  const dir = path.join(s.dir, 'mock');
  const buf = fs.readFileSync(path.join(dir, o.id + '.enc'));
  for (const text of ['layout','9900','paid',o.id,'판정 근거',o.mockKey]) assert.ok(!buf.includes(text));
  const store = new FileStore(dir, Buffer.from(s.env.ORDER_KEY, 'hex'));
  const order = store.read(o.id);
  assert.doesNotMatch(JSON.stringify(order.input), /생년|sex|birth|address|ipchun|1990/);
  s.restart();
  assert.deepEqual((await get(base + '/report')).data, first.data);
  assert.throws(() => new FileStore(dir, randomBytes(32)).read(o.id));
});
test('만료 주문은 승인할 수 없어요', async t => {
  const s = site(t);
  const { create, post } = await s.client();
  const { base, o, approval } = await create();
  const store = new FileStore(path.join(s.dir, 'mock'), Buffer.from(s.env.ORDER_KEY, 'hex'));
  store.write({ ...store.read(o.id), createdAt: new Date(0).toISOString() });
  assert.equal((await post(base + '/confirm', approval)).status, 409);
});
const tossEnv = () => ({ PAYMENT_MODE: 'toss-test', PUBLIC_ORIGIN: 'https://shop.example',
  TOSS_CLIENT_KEY: 'test_ck_' + random(10), TOSS_SECRET_KEY: 'test_sk_' + random(10) });
test('운영 환경과 키 조합이 잘못되면 시작하지 않아요', () => {
  for (const env of [{ NODE_ENV: 'production' }, { PAYMENT_MODE: 'anything' }, { PUBLIC_ORIGIN: root },
    { PAYMENT_MODE: 'toss' }, { ...tossEnv(), PAYMENT_MODE: 'toss', ORDER_KEY: random(32) },
    { ...tossEnv(), TOSS_SECRET_KEY: 'bad', ORDER_KEY: random(32) }, { ...tossEnv(), ORDER_KEY: 'abc' }]) {
    assert.throws(() => createServer(env));
  }
});
function processor() {
  const calls = [];
  const data = { paymentKey: random(16), status: 'DONE', totalAmount: 9900, balanceAmount: 9900, currency: 'KRW' };
  const send = async (url, opts) => {
    calls.push({ url, opts });
    return { ok: true, json: async () => ({ ...data }) };
  };
  return { calls, data, send };
}
test('토스 대역으로 승인·재조회·취소의 값과 인증을 확인해요', async t => {
  const pg = processor();
  const env = tossEnv();
  const { create, post, get, config } = await site(t, env, pg.send).client();
  const { base, o } = await create();
  assert.ok(!o.mockKey && !JSON.stringify(o).includes(env.TOSS_SECRET_KEY));
  assert.match(config.headers['set-cookie'][0], /Secure/);
  pg.data.orderId = o.id;
  const approval = { amount: o.amount, paymentKey: pg.data.paymentKey };
  assert.equal((await post(base + '/confirm', approval)).data.status, 'paid');
  assert.deepEqual(JSON.parse(pg.calls[0].opts.body), { orderId: o.id, ...approval });
  assert.equal(pg.calls[0].opts.headers.Authorization, 'Basic ' + Buffer.from(env.TOSS_SECRET_KEY + ':').toString('base64'));
  assert.match(pg.calls[0].opts.headers['Idempotency-Key'], /confirm-/);
  Object.assign(pg.data, { status: 'CANCELED', balanceAmount: 0 });
  assert.equal((await post(base + '/refund', { full: true })).data.status, 'refunded');
  assert.match(pg.calls.at(-1).url, /\/cancel$/);
  assert.equal((await get(base + '/report')).status, 403);
});
test('토스 응답의 주문번호·승인키·금액·통화·잔액·상태 하나라도 다르면 잠가요', async t => {
  const pg = processor();
  const { create, post, get } = await site(t, tossEnv(), pg.send).client();
  const correct = { ...pg.data };
  for (const patch of [{ orderId: random(20) }, { paymentKey: 'wrong' }, { totalAmount: 1 }, { currency: 'USD' },
    { balanceAmount: 0 }, { status: 'IN_PROGRESS' }, { status: 'PARTIAL_CANCELED' }]) {
    const { base, o } = await create();
    Object.assign(pg.data, correct, { orderId: o.id }, patch);
    assert.equal((await post(base + '/confirm', { amount: o.amount, paymentKey: correct.paymentKey })).status, 502);
    assert.equal((await get(base + '/report')).status, 502);
  }
});
test('승인 응답이 끊기면 조회로 복구하고 외부 취소가 확인되면 즉시 닫아요', async t => {
  const pg = processor();
  const { create, post, get } = await site(t, tossEnv(), (url, opts) => {
    if (opts.method === 'POST') throw Error('connection lost');
    return pg.send(url, opts);
  }).client();
  const { base, o } = await create();
  pg.data.orderId = o.id;
  assert.equal((await post(base + '/confirm', { amount: o.amount, paymentKey: pg.data.paymentKey })).data.status, 'paid');
  assert.equal((await get(base + '/report')).status, 200);
  Object.assign(pg.data, { status: 'CANCELED', balanceAmount: 0 });
  assert.equal((await get(base + '/report')).status, 403);
  assert.equal((await get(base)).data.status, 'refunded');
});
test('환불 응답을 잃으면 지급을 멈추고 취소 조회로 복구해요', async t => {
  const pg = processor();
  const { create, post, get } = await site(t, tossEnv(), (url, opts) => {
    if (url.endsWith('/cancel')) throw Error('connection lost');
    return pg.send(url, opts);
  }).client();
  const { base, o } = await create();
  pg.data.orderId = o.id;
  await post(base + '/confirm', { amount: o.amount, paymentKey: pg.data.paymentKey });
  assert.equal((await post(base + '/refund', { full: true })).data.status, 'refunding');
  assert.equal((await get(base + '/report')).status, 403);
  Object.assign(pg.data, { status: 'CANCELED', balanceAmount: 0 });
  assert.equal((await get(base)).data.status, 'refunded');
});
test('토스 승인과 환불을 동시에 여러 번 눌러도 각각 한 번만 요청해요', async t => {
  const pg = processor();
  const { create, post } = await site(t, tossEnv(), pg.send).client();
  const { base, o } = await create();
  pg.data.orderId = o.id;
  const repeat = async (action, body, status) => {
    const responses = await Promise.all([1,2,3].map(() => post(base + '/' + action, body)));
    assert.ok(responses.every(x => x.data.status === status));
  };
  await repeat('confirm', { amount: o.amount, paymentKey: pg.data.paymentKey }, 'paid');
  Object.assign(pg.data, { status: 'CANCELED', balanceAmount: 0 });
  await repeat('refund', { full: true }, 'refunded');
  assert.equal(pg.calls.filter(x => x.url.endsWith('/confirm')).length, 1);
  assert.equal(pg.calls.filter(x => x.url.endsWith('/cancel')).length, 1);
});
test('토스 경로에는 모의 승인 기능이 없고 결제사 장애 중에는 본문을 주지 않아요', async t => {
  const { create, post, get } = await site(t, tossEnv(), async () => { throw Error('unavailable'); }).client();
  const { base, o } = await create();
  assert.equal((await post(base + '/mock', {})).status, 404);
  assert.equal((await post(base + '/confirm', { amount: o.amount, paymentKey: random(32) })).status, 502);
  assert.equal((await get(base + '/report')).status, 502);
});
