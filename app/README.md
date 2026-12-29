# 풍수 집평가 웹앱

프로젝트 루트에서 `node deploy/fonts.js`로 글꼴을 한 번 받고 `node server/index.js`를 실행한 뒤 [앱](http://127.0.0.1:8000/) 또는 [랜딩](http://127.0.0.1:8000/landing.html)을 엽니다. Node.js 24에서 확인했습니다. 기본값은 로컬 모의 결제입니다.

[실행법, 환경변수, 토스페이먼츠 키, 검증과 판매 전 점검](../README.md)을 먼저 확인하세요.

- 서버가 `shop.html`을 `/landing.html`로 제공합니다. 이 폴더의 `landing.html`과 A·B·C 시안은 이전 정적 데모의 회귀 시험 자료입니다. 폴더를 통째로 공개하지 마세요.
- `js/calc.js`는 무료와 유료가 공유하는 계산 코어입니다. `houseGroup()`, `kitchenStar()`, `effectiveYear()`가 가정 교체 지점입니다. `js/app.js`의 `PAYWALL`이 가격과 잠금 설정입니다.
- `js/ipchun.js`는 입춘 시각표와 출처입니다. 태어난 날로 입춘 전후를 정해 `effectiveYear()`에 넘깁니다. `css/fonts.css`와 `fonts/`는 Pretendard 웹폰트와 라이선스입니다.
- `js/catalog.js`는 상품과 입력 선택지, `js/checkout.js`는 주문 전 추가 입력, `js/orders.js`는 주문 조회·결제·환불·리포트 화면을 맡습니다. 유료 원문은 서버에서만 불러옵니다.
- `js/compass.js`는 보안 연결이나 localhost에서 동작합니다. 실제 기기 오차와 자북 보정은 검증 전입니다. 같은 집을 하루 다섯 번째 재면 기기에서 상품 안내를 숨깁니다.
