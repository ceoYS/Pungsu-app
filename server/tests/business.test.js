'use strict';

// 사업자 표기 시험. 외부에 연결하지 않는다. 여기 적은 값은 모두 가짜다.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../index');
const { FIELDS, seller, render } = require('../business');
const { request } = require('./http');

const top = path.join(__dirname, '..', '..');
const random = n => randomBytes(n).toString('hex');
const local = 'http://127.0.0.1:8000';
const origin = 'https://shop.example';
const pages = ['/', '/landing.html', '/orders.html', '/terms.html', '/privacy.html', '/refund.html'];
const biz = () => ({
  BIZ_NAME: '시험상점 <b>&', BIZ_OWNER: '홍길동', BIZ_REG_NO: '123-45-67891', BIZ_MAIL_ORDER: '2027-시험-0001',
  BIZ_ADDRESS: '시험시 시험로 1', BIZ_PHONE: '02-000-0000', BIZ_EMAIL: 'help@shop.example',
  BIZ_PRIVACY_OFFICER: '홍길동', BIZ_HOSTING: '시험 호스팅(서울)', BIZ_EFFECTIVE_DATE: '2027-01-31'
});
const live = () => ({ PAYMENT_MODE: 'toss', LIVE_PAYMENTS: 'approved', PUBLIC_ORIGIN: origin, ORDER_KEY: random(32),
  TOSS_CLIENT_KEY: 'live_ck_' + random(8), TOSS_SECRET_KEY: 'live_sk_' + random(8) });

function site(t, env) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'feng-biz-'));
  const server = createServer({ ORDER_DIR: dir, ...env }, async () => { throw Error('외부 요청 금지'); });
  t.after(() => { server.close(); fs.rmSync(dir, { recursive: true }); });
  return server;
}

test('실결제는 사업자 정보가 모두 있어야 시작해요', t => {
  assert.throws(() => createServer(live()), /사업자 정보/);
  for (const key of Object.keys(FIELDS)) {
    assert.throws(() => createServer({ ...live(), ...biz(), [key]: ' ' }), new RegExp(key), key);
  }
  site(t, { ...live(), ...biz() });
});
test('형식이 틀린 사업자 정보로는 시작하지 않아요', () => {
  for (const extra of [{ BIZ_REG_NO: '123-45-67890' }, { BIZ_REG_NO: '1234567891' }, { BIZ_EMAIL: 'help' },
    { BIZ_PHONE: '없음' }, { BIZ_EFFECTIVE_DATE: '2027-02-30' }, { BIZ_EFFECTIVE_DATE: '미정' }]) {
    assert.throws(() => seller({ ...biz(), ...extra }), undefined, JSON.stringify(extra));
  }
  assert.equal(seller({}), null);
});
test('사업자 정보가 없으면 모든 화면이 초안 그대로이고 빈 자리가 남지 않아요', async t => {
  const server = site(t, {});
  for (const page of pages) {
    const { text } = await request(server, local + page);
    assert.doesNotMatch(text, /\{\{|<!--\/?(?:seller|draft)-->|사업자등록번호 \d/, page);
    assert.match(text, /content="noindex"/, page);
  }
  assert.match((await request(server, local + '/terms.html')).text, /법률 검토 전 초안/);
});
test('사업자 정보가 있으면 모든 화면에 표기하고 초안 문구를 빼요', async t => {
  const server = site(t, { ...live(), ...biz() });
  for (const page of pages) {
    const { text } = await request(server, origin + page);
    assert.doesNotMatch(text, /\{\{|<!--\/?(?:seller|draft)-->|판매 전에|법률 검토 전|시행일 미정/, page);
    assert.ok(text.includes('사업자등록번호 123-45-67891') && text.includes('통신판매업 신고 2027-시험-0001'), page);
    assert.ok(text.includes('시험상점 &#60;b&#62;&#38;') && !text.includes('시험상점 <b>'), page); // 입력은 글자로만 보인다
  }
  const landing = (await request(server, origin + '/landing.html')).text;
  assert.match(landing, /<meta name="robots" content="index,follow">/);
  assert.ok(landing.includes('<meta property="og:url" content="https://shop.example/landing.html">'));
  assert.match((await request(server, origin + '/orders.html')).text, /content="noindex"/); // 주문 화면은 검색에 내지 않는다
});
test('심사용 시험 결제에서도 사업자 정보를 보여주되 검색에는 내지 않아요', async t => {
  const server = site(t, { ...live(), ...biz(), PAYMENT_MODE: 'toss-test',
    TOSS_CLIENT_KEY: 'test_ck_' + random(8), TOSS_SECRET_KEY: 'test_sk_' + random(8) });
  const { text } = await request(server, origin + '/landing.html');
  assert.match(text, /사업자등록번호 123-45-67891/);
  assert.match(text, /content="noindex"/);
});
test('값 안의 자리 표시는 다시 채우지 않아요', () => {
  const data = seller({ ...biz(), BIZ_NAME: '{{BIZ_PHONE}} $&' });
  assert.equal(render('{{BIZ_NAME}}', { mode: '', data }), '{{BIZ_PHONE}} $&#38;');
});
test('사업자 환경변수가 README와 견본에 모두 있어요', () => {
  const readme = fs.readFileSync(path.join(top, 'README.md'), 'utf8');
  const sample = fs.readFileSync(path.join(top, '.env.example'), 'utf8');
  for (const key of Object.keys(FIELDS)) {
    assert.ok(readme.includes('`' + key + '`'), 'README ' + key);
    assert.match(sample, new RegExp(`^#${key}=`, 'm'), '.env.example ' + key);
  }
});
