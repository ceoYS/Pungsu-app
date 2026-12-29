'use strict';

// 선택 시험. jsdom 25를 개발 환경에 따로 둔다. 실행 중 네트워크에 연결하지 않는다.
const { JSDOM, VirtualConsole } = require('jsdom');
const vm = require('node:vm');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { request } = require('./http');
const { createServer } = require('../index');
const wait = () => new Promise(resolve => setTimeout(resolve, 10));

for (const product of ['layout', 'compare']) test(product + ' 입력부터 주문, 모의 결제, 리포트 열기까지', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'feng-dom-'));
  const server = createServer({ ORDER_DIR: dir });
  const origin = 'http://127.0.0.1:8000';
  const errors = [];
  const windows = [];
  let cookie = '', orderId;
  t.after(() => {
    windows.forEach(w => w.close());
    server.close();
    fs.rmSync(dir, { recursive: true });
  });
  async function page(uri) {
    const url = origin + uri;
    const html = await request(server, url);
    const virtualConsole = new VirtualConsole();
    virtualConsole.on('jsdomError', err => {
      // jsdom은 문서 사이의 이동을 지원하지 않는다. 생성한 주문으로 다음 문서를 직접 연다.
      if (!err.message.includes('Not implemented: navigation')) errors.push(err.message);
    });
    const dom = new JSDOM(html.text, { runScripts: 'outside-only', url, virtualConsole });
    const w = dom.window;
    windows.push(w);
    w.confirm = () => true;
    w.scrollTo = w.Element.prototype.scrollIntoView = () => {};
    w.fetch = async (route, init = {}) => {
      assert.match(route, /^\/api\//);
      if (route === '/api/orders') assert.doesNotMatch(init.body, /1990|sex|birthYear|ipchun/);
      const res = await request(server, origin + route, { ...init, headers: { origin, cookie, ...init.headers } });
      if (res.headers['set-cookie']) cookie = res.headers['set-cookie'][0].split(';')[0];
      if (route === '/api/orders') orderId = res.data.id;
      return { ok: res.status < 300, json: async () => res.data };
    };
    for (const script of w.document.scripts) {
      const res = await request(server, script.src);
      vm.runInContext(res.text, dom.getInternalVMContext(), { filename: script.src });
    }
    return w;
  }
  const w = await page('/');
  const q = s => w.document.querySelector(s);
  async function click(key, val) {
    const css = '[data-act="' + key + '"]' + (val === undefined ? '' : '[data-val="' + val + '"]');
    assert.ok(q(css), css + ' ' + errors);
    q(css).click();
    await wait();
  }
  function change(el, value) {
    el.value = value;
    el.dispatchEvent(new w.Event('input', { bubbles: true }));
    el.dispatchEvent(new w.Event('change', { bubbles: true }));
  }
  q('[data-check=agree]').click();
  await click('go','heading');
  await click('dir',0);
  await click('next');
  for (const cell of [1,6,2]) await click('cell',cell);
  await click('next');
  change(q('#year'), '1990');
  await click('sex','male');
  await click('early','no');
  await click('next');
  await click('next');
  assert.ok(w.document.body.textContent.includes('42점'));
  assert.ok(!w.FengshuiTemplates.ruleText && !w.FengshuiTemplates.remedyText);
  await click('go','products');
  await click('product',product);
  await click('toPay');
  if (product === 'layout') change(q('[name=cell5]'), 'bedroom');
  else {
    for (const field of w.document.querySelectorAll('.candidate')) {
      change(field.elements.heading, '90');
      change(field.elements.cellDoor, '0');
      change(field.elements.wall, 'top');
      change(field.elements.cellMain, '6');
      change(field.elements.cellKitchen, '2');
    }
    for (const i of [0,1,2]) change(q('[name=dir' + i + ']'), '동');
    change(q('[name=from]'), '2026-12-01');
    change(q('[name=to]'), '2026-12-30');
  }
  q('[name=consent]').click();
  q('[type=submit]').click();
  await wait();
  assert.ok(orderId, q('.error').textContent + errors);
  const receipt = await page('/orders.html?id=' + orderId);
  await wait();
  const r = s => receipt.document.querySelector(s);
  assert.equal(r('#report').textContent, '');
  assert.match(r('#terms').textContent, /한 번 열면 단순 변심으로는 환불할 수 없어요/); // 결제 전에 알린다
  r('[data-action=pay]').click();
  for (let i=0; i<20 && !r('[data-action=open]'); i++) await wait();
  // 결제만으로는 열리지 않는다. 열기 전에는 환불 버튼과 안내가 함께 있다.
  assert.equal(r('#report').textContent, '', r('#error').textContent);
  assert.ok(r('[data-action=refund]') && r('#terms'));
  receipt.confirm = () => false;
  r('[data-action=open]').click();
  await wait();
  assert.equal(r('#report').textContent, ''); // 확인 창에서 취소하면 열지 않는다
  receipt.confirm = () => true;
  r('[data-action=open]').click();
  for (let i=0; i<20 && !r('#report').textContent; i++) await wait();
  assert.ok(r('#report').textContent.includes(product === 'layout' ? '어떤 순서로 옮길까요?' : '손 없는 날'), r('#error').textContent);
  assert.ok(r('#report').textContent.includes('비보 처방'));
  assert.ok(!r('[data-action=refund]') && !r('#terms')); // 거절될 환불 버튼을 남기지 않는다
  // 이미 연 주문은 다시 들어오면 바로 보여주고 환불 버튼은 없다.
  const again = await page('/orders.html?id=' + orderId);
  for (let i=0; i<20 && !again.document.querySelector('#report').textContent; i++) await wait();
  assert.ok(again.document.querySelector('#report').textContent.includes('비보 처방'));
  assert.ok(!again.document.querySelector('[data-action=refund]'));
  assert.deepEqual(errors, []);
});

test('결제한 뒤 리포트를 열기 전에는 화면에서 전액 환불할 수 있어요', async t => {
  const { randomBytes } = require('node:crypto');
  const { layout } = require('./fixtures');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'feng-dom-'));
  const origin = 'http://127.0.0.1:8000';
  const server = createServer({ ORDER_DIR: dir });
  t.after(() => { server.close(); fs.rmSync(dir, { recursive: true }); });
  const config = await request(server, origin + '/api/config');
  const headers = { cookie: config.headers['set-cookie'][0].split(';')[0], origin, 'content-type': 'application/json' };
  const create = await request(server, origin + '/api/orders', { method: 'POST', headers,
    body: JSON.stringify({ input: layout(), consent: true, requestId: randomBytes(16).toString('hex') }) });
  const html = await request(server, origin + '/orders.html');
  const js = await request(server, origin + '/js/orders.js');
  const dom = new JSDOM(html.text, { runScripts: 'outside-only', url: origin + '/orders.html?id=' + create.data.id });
  const w = dom.window;
  t.after(() => w.close());
  w.confirm = () => true;
  w.fetch = async (route, opts = {}) => {
    const res = await request(server, origin + route, { ...opts, headers });
    return { ok: res.status < 300, json: async () => res.data };
  };
  await vm.runInContext(js.text, dom.getInternalVMContext());
  const q = s => w.document.querySelector(s);
  q('[data-action=pay]').click();
  for (let i=0; i<20 && !q('[data-action=refund]'); i++) await wait();
  q('[data-action=refund]').click();
  for (let i=0; i<20 && !/환불 완료/.test(q('#order').textContent); i++) await wait();
  assert.match(q('#order').textContent, /환불 완료/);
  assert.equal(q('#report').textContent, '');
  assert.ok(!q('[data-action=open]'));
});

test('토스 SDK 대역에서 인증 후 복귀하고, 금액이 다른 복귀 주소는 거부해요', async t => {
  const { randomBytes } = require('node:crypto');
  const { layout } = require('./fixtures');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'feng-dom-'));
  const origin = 'https://shop.example';
  const pg = { status: 'DONE', currency: 'KRW', paymentKey: randomBytes(16).toString('hex'), totalAmount: 9900, balanceAmount: 9900 };
  const calls = [];
  const server = createServer({
    PAYMENT_MODE: 'toss-test', ORDER_DIR: dir, PUBLIC_ORIGIN: origin,
    ORDER_KEY: randomBytes(32).toString('hex'), TOSS_CLIENT_KEY: 'test_ck_' + randomBytes(16).toString('hex'),
    TOSS_SECRET_KEY: 'test_sk_' + randomBytes(16).toString('hex')
  }, async (url, options) => {
    calls.push(options.method);
    return { ok: true, json: async () => pg };
  });
  t.after(() => { server.close(); fs.rmSync(dir, { recursive: true }); });
  const config = await request(server, origin + '/api/config');
  const cookie = config.headers['set-cookie'][0].split(';')[0];
  const headers = { cookie, origin, 'content-type': 'application/json' };
  const create = await request(server, origin + '/api/orders', { method: 'POST', headers,
    body: JSON.stringify({ input: layout(), consent: true, requestId: randomBytes(16).toString('hex') }) });
  const id = pg.orderId = create.data.id;
  const html = await request(server, origin + '/orders.html');
  const js = await request(server, origin + '/js/orders.js');
  let payment;
  async function receipt(url, state) {
    const dom = new JSDOM(html.text, { runScripts: 'outside-only', url });
    const w = dom.window;
    t.after(() => w.close());
    w.fetch = async (route, opts = {}) => {
      assert.match(route, /^\/api\//);
      const res = await request(server, origin + route, { ...opts, headers });
      return { ok: res.status < 300, json: async () => res.data };
    };
    w.Element.prototype.scrollIntoView = () => {};
    w.confirm = () => true;
    w.TossPayments = key => {
      assert.equal(key, create.data.clientKey);
      return { payment: options => {
        assert.equal(options.customerKey, 'anonymous');
        return { requestPayment: data => { payment = data; } };
      } };
    };
    w.TossPayments.ANONYMOUS = 'anonymous';
    if (state) w.sessionStorage.setItem('checkout.' + id, state);
    await vm.runInContext(js.text, dom.getInternalVMContext());
    return w.document;
  }
  const pending = await receipt(origin + '/orders.html?id=' + id);
  pending.querySelector('[data-action=pay]').click();
  await wait();
  assert.equal(payment.method, 'CARD');
  assert.equal(payment.amount.value, 9900);
  assert.equal(payment.orderId, id);
  const state = new URL(payment.successUrl).searchParams.get('state');
  const callback = payment.successUrl + '&orderId=' + id + '&paymentKey=' + pg.paymentKey + '&amount=';
  const forged = await receipt(callback + '1', state);
  assert.match(forged.getElementById('error').textContent, /맞지 않아요/);
  assert.deepEqual(calls, []);
  const approved = await receipt(callback + '9900', state);
  assert.equal(approved.getElementById('report').textContent, ''); // 승인만으로는 열지 않는다
  assert.deepEqual(calls, ['POST']);
  approved.querySelector('[data-action=open]').click();
  for (let i=0; i<20 && !approved.getElementById('report').textContent; i++) await wait();
  assert.match(approved.getElementById('report').textContent, /비보 처방/);
  assert.deepEqual(calls, ['POST','GET']);
  assert.ok(!approved.location.search.includes('paymentKey'));
});

test('공용 키 모드는 결제수단을 먼저 그리고 두 번째 클릭에 결제창을 열어요', async t => {
  const { randomBytes } = require('node:crypto');
  const { layout } = require('./fixtures');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'feng-dom-'));
  const origin = 'http://127.0.0.1:8000';
  const server = createServer({ PAYMENT_MODE: 'toss-docs', ORDER_DIR: dir }, async () => { throw Error('승인 전에는 부르지 않아요.'); });
  t.after(() => { server.close(); fs.rmSync(dir, { recursive: true }); });
  const config = await request(server, origin + '/api/config');
  const headers = { cookie: config.headers['set-cookie'][0].split(';')[0], origin, 'content-type': 'application/json' };
  const create = await request(server, origin + '/api/orders', { method: 'POST', headers,
    body: JSON.stringify({ input: layout(), consent: true, requestId: randomBytes(16).toString('hex') }) });
  const id = create.data.id;
  const html = await request(server, origin + '/orders.html');
  const js = await request(server, origin + '/js/orders.js');
  const dom = new JSDOM(html.text, { runScripts: 'outside-only', url: origin + '/orders.html?id=' + id });
  const w = dom.window;
  t.after(() => w.close());
  w.fetch = async (route, opts = {}) => {
    const res = await request(server, origin + route, { ...opts, headers });
    return { ok: res.status < 300, json: async () => res.data };
  };
  const drawn = [];
  let payment;
  w.TossPayments = key => {
    assert.equal(key, create.data.clientKey);
    return { widgets: options => {
      assert.equal(options.customerKey, 'anonymous');
      return {
        setAmount: async amount => { drawn.push(amount.currency + amount.value); },
        renderPaymentMethods: async o => { drawn.push(o.selector); },
        renderAgreement: async o => { drawn.push(o.selector); },
        requestPayment: async data => { payment = data; }
      };
    } };
  };
  w.TossPayments.ANONYMOUS = 'anonymous';
  await vm.runInContext(js.text, dom.getInternalVMContext());
  const q = s => w.document.querySelector(s);
  assert.match(q('#practice').textContent, /테스트 결제예요.*실제 돈은 빠져나가지 않아요/);
  assert.ok(q('#methods') && q('#agreement'));
  q('[data-action=pay]').click();
  await wait();
  assert.deepEqual(drawn, ['KRW9900', '#methods', '#agreement']);
  assert.equal(payment, undefined);
  assert.equal(q('[data-action=pay]').textContent, '9,900원 테스트 결제하기');
  q('[data-action=pay]').click();
  await wait();
  assert.equal(payment.orderId, id);
  assert.ok(payment.successUrl.startsWith(origin + '/orders.html?result=success&state='));
  assert.equal(drawn.length, 3);
  assert.equal(q('#error').textContent, '');
});

test('생년 단계에서 해와 시각을 적는 동안 입춘 안내가 바로 바뀌어요', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'feng-dom-'));
  const origin = 'http://127.0.0.1:8000';
  const server = createServer({ ORDER_DIR: dir });
  t.after(() => { server.close(); fs.rmSync(dir, { recursive: true }); });
  const html = await request(server, origin + '/');
  const dom = new JSDOM(html.text, { runScripts: 'outside-only', url: origin + '/' });
  const w = dom.window;
  t.after(() => w.close());
  w.scrollTo = () => {};
  for (const script of w.document.scripts) {
    vm.runInContext((await request(server, script.src)).text, dom.getInternalVMContext(), { filename: script.src });
  }
  const q = s => w.document.querySelector(s);
  const click = async (key, val) => {
    q('[data-act="' + key + '"]' + (val === undefined ? '' : '[data-val="' + val + '"]')).click();
    await wait();
  };
  const type = (css, value) => {
    q(css).value = value;
    q(css).dispatchEvent(new w.Event('input', { bubbles: true }));
  };
  q('[data-check=agree]').click();
  await click('go', 'heading');
  await click('dir', 0);
  await click('next');
  for (const cell of [1, 6, 2]) await click('cell', cell);
  await click('next');
  type('#year', '1990');
  await click('early', 'yes');
  await click('birthDay', '02-04');
  type('#time', '11:13');
  assert.match(q('#ipchun-note').textContent, /1989년으로 계산해요/);
  type('#time', '11:14');
  assert.match(q('#ipchun-note').textContent, /1990년으로 계산해요/);
  type('#year', '1984');
  assert.equal(q('#time'), null); // 1984년 입춘은 2월 5일이라 시각이 필요 없다
  assert.match(q('#ipchun-note').textContent, /1983년으로 계산해요/);
  assert.doesNotMatch(w.localStorage.getItem('fengshui.input'), /02-04|11:1/);
});
