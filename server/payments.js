'use strict';

const { check, RequestError } = require('./error');

function mockAdapter() {
  return {
    mode: 'mock',
    async confirm(order) {
      check(order.paymentKey === order.mockKey, '모의 승인값이 맞지 않아요.', 403);
      return 'paid';
    },
    async lookup(order) { return order.status; },
    async cancel() { return 'refunded'; }
  };
}

// 토스페이먼츠가 가입 전 연동 시험용으로 공개한 결제위젯 테스트 키다. 비밀값이 아니고 돈이 오가지 않는다.
// 문서(https://docs.tosspayments.com/guides/v2/payment-widget/integration)는 키를 화면에서만 그려 넣는다.
// 그래서 토스페이먼츠 공식 샘플 저장소의 같은 키를 옮겼다. (tosspayments/tosspayments-sample, 커밋 fdf389a, 2024-06-19)
// https://github.com/tosspayments/tosspayments-sample/tree/fdf389a02440eb67a08212f83e9f7b3e1ac0c35a/express-javascript
// 문서의 키가 바뀌면 TOSS_CLIENT_KEY와 TOSS_SECRET_KEY로 한 쌍을 덮어쓴다.
const DOCS_KEYS = Object.freeze({
  clientKey: 'test_gck_docs_Ovk5rk1EwkEbP0W43n07xlzm',
  secretKey: 'test_gsk_docs_OaPz8L5KdmQXkzRz3y47BMw6'
});

// 키 종류. toss-docs는 결제위젯 키(gck/gsk), 나머지는 API 개별 연동 키(ck/sk)다. 서로 바꿔 쓸 수 없다.
const KEY_PREFIX = {
  'toss-docs': ['test_gck_', 'test_gsk_'], 'toss-test': ['test_ck_', 'test_sk_'], toss: ['live_ck_', 'live_sk_']
};

// 승인·조회·전액 취소만 취급한다.
function tossAdapter({ mode, clientKey, secretKey }, send = fetch) {
  const docs = mode === 'toss-docs';
  if (docs && !clientKey && !secretKey) ({ clientKey, secretKey } = DOCS_KEYS);
  const [client, secret] = KEY_PREFIX[mode];
  if (!clientKey?.startsWith(client) || !secretKey?.startsWith(secret)) {
    throw Error(`토스페이먼츠 키의 환경과 종류를 확인하세요. ${mode}에는 ${client}와 ${secret}로 시작하는 한 쌍을 써요.`);
  }
  const authorization = 'Basic ' + Buffer.from(secretKey + ':').toString('base64');
  const unavailable = () => new RequestError(502, '결제 상태를 확인하지 못했어요. 다시 결제하지 말고 주문 내역에서 확인해 주세요.');

  async function call(order, path, body, action) {
    const headers = { Authorization: authorization };
    if (body) {
      headers['Content-Type'] = 'application/json';
      headers['Idempotency-Key'] = action + '-' + order.id;
    }
    let data;
    try {
      const res = await send('https://api.tosspayments.com/v1/payments/' + path, {
        method: body ? 'POST' : 'GET', headers, redirect: 'error',
        body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(12000)
      });
      data = await res.json();
      if (!res.ok) {
        // 원인 확인용. 토스가 정한 오류 코드만 남긴다. 주문 입력, 결제 키, 메시지는 적지 않는다.
        console.error('토스페이먼츠 응답 오류', action || 'lookup', res.status, /^[A-Z_]{1,60}$/.test(data?.code) ? data.code : '');
        throw unavailable();
      }
    } catch { throw unavailable(); }
    if (!data || data.orderId !== order.id || data.paymentKey !== order.paymentKey ||
        data.totalAmount !== order.amount || data.currency !== 'KRW') throw unavailable();
    if (data.status === 'DONE' && data.balanceAmount === order.amount) return 'paid';
    if (data.status === 'CANCELED' && data.balanceAmount === 0) return 'refunded';
    // 부분 취소·승인 대기·미상 상태는 지급하지 않는다.
    throw unavailable();
  }
  return {
    mode, clientKey,
    confirm: o => call(o, 'confirm', { paymentKey: o.paymentKey, orderId: o.id, amount: o.amount }, 'confirm'),
    // 결제위젯 시크릿 키(gsk)로는 주문번호 조회를 부를 수 없다. 이 모드만 paymentKey로 조회한다.
    // https://docs.tosspayments.com/reference (주문번호로 결제 조회의 주의 사항)
    lookup: o => call(o, docs ? encodeURIComponent(o.paymentKey) : 'orders/' + o.id),
    cancel: o => call(o, encodeURIComponent(o.paymentKey) + '/cancel', { cancelReason: '구매자 전액 환불 요청' }, 'refund')
  };
}

module.exports = { DOCS_KEYS, mockAdapter, tossAdapter };
