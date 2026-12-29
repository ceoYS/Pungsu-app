'use strict';

// 입력 선택지와 범위만 공유한다. 상품별 계산은 서버에서 한다.
const catalog = Object.freeze({
  rooms: { bedroom: '작은방', living: '거실', desk: '책상 자리', bath: '화장실', storage: '창고', spare: '빈방' },
  directions: ['동', '서', '남', '북'],
  houses: ['집 가', '집 나', '집 다'],
  first: '2026-01-01',
  last: '2028-12-31',
  products: {
    layout: {
      name: '방별 배치안', scope: '집 1곳',
      items: [
        { text: '판정 근거, 출처, 비보 처방', ready: true },
        { text: '나머지 방의 용도와 침대·책상 배치안', ready: true },
        { text: '옮기는 순서', ready: true }
      ]
    },
    compare: {
      name: '후보 집 3곳 비교와 택일', scope: '집 3곳',
      items: [
        { text: '판정 근거, 출처, 비보 처방', ready: true },
        { text: '집 3곳을 항목별로 나란히 놓은 비교표', ready: true },
        { text: '이사 날짜 후보 정리', ready: true }
      ],
      note: '방별 배치안은 들어 있지 않아요.'
    }
  }
});

if (typeof module === 'object' && module.exports) module.exports = catalog;
