'use strict';

// 정적 MVP의 동기식 화면 시험과 옛 랜딩 시안 전용. HTTP 경로와 주문 권한이 없다.
module.exports = {
  action: 'demoPay',
  key: 'fengshui.unlocked',
  products: {
    layout: { name: '방별 배치안', scope: '집 1곳', items: [{ text: '판정 근거와 비보', ready: true }, { text: '방 배치', ready: false }] },
    compare: { name: '후보 집 3곳 비교와 택일', scope: '집 3곳', items: [{ text: '판정 근거와 비보', ready: true }, { text: '비교와 택일', ready: false }] }
  },
  viewPay(p, T) {
    return `<h2>${T.PRODUCTS[p.id].name}</h2><p>실제 결제가 아니에요.</p>
      <button data-act="demoPay">데모 결제하기</button><p>${T.NOTICE_RESULT}</p>`;
  }
};
