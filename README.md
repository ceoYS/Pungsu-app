# 풍수 집평가

이사나 계약 전에 전통 풍수 규칙으로 현관·안방·부엌을 살펴보는 독립 웹앱입니다. 전통 이론 기반 참고 자료입니다. 계약과 이사의 최종 판단은 본인에게 있습니다.

## 로컬 실행

Node.js 24 이상이 필요합니다. 빌드, 패키지 설치, 결제 키는 필요 없습니다. 프로젝트 루트에서 실행합니다.

```sh
node deploy/fonts.js    # 처음 한 번. Pretendard 글꼴 3개(약 800KB)를 app/fonts에 받는다
node server/index.js    # 모의 결제로 시작
```

글꼴을 받지 않아도 동작합니다. 그때는 기기에 있는 글꼴로 보입니다.

[앱 시작](http://127.0.0.1:8000/) · [판매용 랜딩](http://127.0.0.1:8000/landing.html) · [무료 예시](http://127.0.0.1:8000/index.html#/example) · [주문 내역](http://127.0.0.1:8000/orders.html)

- 기본값은 로컬 모의 결제입니다. 외부 결제창을 불러오지 않고 돈이 오가지 않습니다.
- 같은 브라우저와 호스트를 유지하세요. 주문 권한은 브라우저의 HttpOnly 쿠키에 연결됩니다. 쿠키를 지우거나 다른 기기에서 열면 주문번호만으로는 열리지 않습니다.
- `app/` 폴더나 프로젝트 전체를 정적 서버로 공개하면 안 됩니다. 이전 데모와 시안에는 유료 문장 견본이 있습니다. Node의 허용 목록만 공개합니다. 웹의 `/landing.html`은 `app/shop.html`입니다. 이전 `app/landing*.html`, 루트의 데모, `server/offline-demo.js`는 초기 시안과 회귀 시험용으로만 남겼습니다.

### 두 상품을 직접 확인하는 순서

1. 예시 집은 무료 미리보기 전용입니다. 시작 화면에서 동의하고 현관 방향 북, 현관 위, 안방 왼쪽 아래, 부엌 오른쪽 위를 고릅니다. 1990년, 남자, 1월 초~2월 초 출생 질문에 아니오를 선택하면 형세를 건너뛰어도 42점입니다. 예를 고르고 `1월 1일~2월 2일`을 선택하면 입춘 전이라 1989년으로 계산해 2점입니다.
2. 무료 결과 맨 아래에서 전체 리포트와 상품을 선택합니다. 판정 불가나 길흉만 나온 집은 구매할 수 없습니다. 같은 집을 하루 다섯 번 재면 해당 기기에서 유료 안내를 숨깁니다.
3. **방별 배치안 9,900원**은 오른쪽에 작은방, 아래에 책상 자리 등을 추가합니다. 한 칸에 하나, 가운데 제외 1~8칸입니다. 본명괘와 칸 방위로 별을 계산합니다. 현재 안방이 길방이면 유지합니다. 그 밖에는 점수순, 동점이면 북쪽부터 시계 방향순입니다. 현관·화구·화장실을 제외하고 잠자리, 책상, 수납 순서로 제안합니다. 쓸 길방이 없으면 억지로 옮기지 않습니다. 창고가 흉방에 맞는다는 규칙은 쓰지 않습니다.
4. **후보 집 3곳 비교와 택일 19,900원**은 첫 집과 후보 두 곳의 R1~R3, 형세 다섯 항목을 입력 순서로 비교합니다. 순위를 매기지 않습니다. 한 사람의 본명괘만 씁니다. '둘 다 보기'에서는 한 기준을 선택합니다. 주소 대신 지금 집에서 각 집을 본 동서남북을 직접 고릅니다. 달력에서 확인한 2026~2028년 안에서 기간을 고릅니다. [한국천문연구원 달력자료](https://astro.kasi.re.kr/life/post/calendardata?year=2027)의 초하루를 사용합니다. 발표 전 자료가 포함되어 있습니다. 음력 끝자리 9·0은 [PRD S13의 2차 자료](https://dallyeok.com/sonday/2026/) 기준입니다. 이사 방향과 겹침·안 겹침은 출처 미확인(U7)으로 표시합니다. 배치안은 포함되지 않습니다.
5. 주문을 만들고 입력과 금액을 다시 확인한 뒤 모의 결제를 누릅니다. 결제만으로는 리포트가 열리지 않습니다. **리포트 열기**를 누르고 확인 창에서 동의해야 열립니다. 두 상품 모두 판정 근거·출처와 비보를 제공합니다. 주문 내역에서 다시 열거나 PDF로 저장할 수 있습니다. 리포트를 열기 전에 전액 환불하면 서버에서 더 받을 수 없습니다. 리포트를 연 뒤에는 환불할 수 없습니다.

## 결제 모드

`PAYMENT_MODE`로 고릅니다. 앞의 세 모드에서는 돈이 오가지 않고, 화면 위쪽과 주문 화면에 그 사실을 표시합니다.

| 모드 | 결제창 | 키 | 여는 곳 |
|---|---|---|---|
| `mock` (기본) | 열리지 않음 | 없음 | 이 기기에서만 |
| `toss-docs` | 실제 테스트 결제창 | 토스페이먼츠 공용 테스트 키(내장) | 이 기기에서만 |
| `toss-test` | 실제 테스트 결제창 | 내 상점의 테스트 키 | HTTPS 주소 |
| `toss` | 실제 결제 | 내 상점의 운영 키 | HTTPS 주소, `LIVE_PAYMENTS=approved`, 사업자 정보 `BIZ_*` 전부 |

### 공용 테스트 키로 결제창 열어 보기

```sh
PAYMENT_MODE=toss-docs node server/index.js
```

1. [앱](http://127.0.0.1:8000/)에서 주문을 만들고 **테스트 결제수단 고르기**를 누르면 결제수단과 약관이 나옵니다.
2. 결제수단을 고르고 **9,900원 테스트 결제하기**를 누르면 토스페이먼츠 결제창이 열립니다. 가상계좌는 공용 키로 쓸 수 없습니다.
3. 인증을 마치면 주문 화면으로 돌아와 서버가 승인하고 **리포트 열기** 버튼이 나옵니다. 테스트 환경의 승인은 가상이라 결제수단에서 돈이 빠져나가지 않습니다.

- 공용 키는 가입 전에 연동을 시험하도록 토스페이먼츠가 공개한 **결제위젯용** 키입니다. [결제위젯 연동 문서](https://docs.tosspayments.com/guides/v2/payment-widget/integration)는 키를 화면에서만 그려 넣습니다. 그래서 값은 [토스페이먼츠 공식 샘플 저장소](https://github.com/tosspayments/tosspayments-sample/tree/fdf389a02440eb67a08212f83e9f7b3e1ac0c35a/express-javascript)에서 확인했습니다. 문서의 키가 바뀌면 `TOSS_CLIENT_KEY`와 `TOSS_SECRET_KEY`에 새 한 쌍을 넣어 덮어씁니다.
- 결제위젯 키와 아래의 API 개별 연동 키는 서로 바꿔 쓸 수 없습니다. 그래서 `toss-docs`만 위젯을 그리고 결제 키(paymentKey)로 조회합니다. 나머지 PG 모드는 통합결제창을 열고 주문번호로 조회합니다. 승인, 금액 대조, 환불, 열람 처리는 같은 코드입니다.
- 누구나 무료로 승인할 수 있는 키라서 `NODE_ENV=production`, `PUBLIC_ORIGIN`, 외부 `HOST`와 함께 쓰면 서버가 시작하지 않습니다.

## 토스페이먼츠 상점 키 연결

일반결제용 토스페이먼츠 **API 개별 연동 키**와 JavaScript SDK v2의 카드 통합결제창을 선택했습니다. 비회원 결제, 서버 승인, 주문번호 조회와 전액 취소를 한 PG로 처리할 수 있고 서버에 별도 결제 패키지를 설치할 필요가 없습니다. [통합결제창 연동 안내](https://docs.tosspayments.com/guides/v2/payment-window/integration)에서 이 방식을 결제창(구버전)으로 구분합니다. 계약 전에 지원 범위를 확인하세요. [키 종류](https://docs.tosspayments.com/reference/using-api/api-keys)와 [승인·조회·취소 API](https://docs.tosspayments.com/reference), [멱등키](https://docs.tosspayments.com/reference/using-api/authorization)를 함께 참조하세요.

YSun은 같은 일반결제 상점(MID)의 **클라이언트 키와 시크릿 키 한 쌍**을 시험용과 운영용으로 각각 발급받습니다. 결제위젯 키와 구분하세요. 개인사업자 등록 전이라 상점 계약과 운영 키는 아직 없습니다. 가입·계약·키 발급·실결제는 이번 작업에 포함하지 않았습니다.

## 환경변수

견본은 [.env.example](.env.example)입니다. `.env`로 복사하고 `node --env-file=.env server/index.js`로 읽습니다.

| 환경변수 | 필요한 모드 | 기본값과 역할 |
|---|---|---|
| `PAYMENT_MODE` | 선택 | `mock`. `toss-docs`, `toss-test`, `toss` 중 하나로 바꿉니다. 다른 값은 시작을 거부합니다. |
| `PORT` | 선택 | 8000 |
| `HOST` | 선택 | 127.0.0.1. 컨테이너처럼 프록시가 다른 주소에 있을 때만 0.0.0.0으로 바꿉니다. `mock`과 `toss-docs`에서는 외부 주소를 거부합니다. |
| `NODE_ENV` | 배포 | `production`이면 `mock`과 `toss-docs`로 시작하지 않습니다. |
| `PUBLIC_ORIGIN` | `toss-test`, `toss` | 경로와 마지막 슬래시를 뺀 HTTPS 출처입니다. 프록시는 원래 Host를 유지합니다. |
| `TOSS_CLIENT_KEY` | `toss-test`, `toss` | `toss-test`는 `test_ck_`, `toss`는 `live_ck_` 계열입니다. 결제창을 열 때 브라우저에 전달됩니다. `toss-docs`에서는 넣지 않으면 공용 키를 씁니다. |
| `TOSS_SECRET_KEY` | `toss-test`, `toss` | `toss-test`는 `test_sk_`, `toss`는 `live_sk_` 계열입니다. 서버에서만 씁니다. |
| `ORDER_KEY` | `toss-test`, `toss` | 무작위 32바이트를 적은 16진수 64자입니다. `mock`과 `toss-docs`는 넣지 않으면 로컬 전용 키 파일을 만듭니다. |
| `ORDER_DIR` | 배포 권장 | `server/data`. 모드별 하위 폴더를 만듭니다. 운영은 웹 루트 밖의 영구 디스크를 지정하세요. |
| `LIVE_PAYMENTS` | `toss` | 기본 꺼짐. YSun의 별도 승인 후에만 `approved`로 설정합니다. 운영 키만 등록해서는 실제 결제가 열리지 않습니다. |
| `BIZ_NAME`, `BIZ_OWNER`, `BIZ_REG_NO` | `toss`, 심사용 `toss-test` | 상호, 대표자, 사업자등록번호(000-00-00000, 검증 숫자 확인) |
| `BIZ_MAIL_ORDER` | 위와 같음 | 통신판매업 신고번호. 면제 대상이면 그 사유를 적습니다. |
| `BIZ_ADDRESS`, `BIZ_PHONE`, `BIZ_EMAIL` | 위와 같음 | 사업장 주소, 전화번호, 문의 이메일 |
| `BIZ_PRIVACY_OFFICER`, `BIZ_HOSTING`, `BIZ_EFFECTIVE_DATE` | 위와 같음 | 개인정보 보호책임자, 호스팅 회사와 서버 위치, 약관 시행일(2027-01-31 형식) |

`BIZ_*` 열 개를 모두 채우면 화면 아래와 약관·환불·개인정보 문서에 표기하고 '법률 검토 전 초안' 문구를 뺍니다. 일부만 채우거나 형식이 틀리면 서버가 시작하지 않습니다. `toss`에서는 비어 있어도 시작하지 않습니다. 검색 노출(`index,follow`)은 `toss`의 랜딩에서만 켜집니다. 코드는 `server/business.js`입니다.

운영 키는 비밀 저장소에서 주입하세요. 암호화 키 생성 예시는 `openssl rand -hex 32`입니다. 결제 키와 별도로 관리하고 안전하게 백업하세요. 기존 파일을 이전하지 않고 키를 바꾸면 과거 주문을 열 수 없습니다. 소스와 로그에 키를 넣지 마세요.

## 배포

아직 배포하지 않았습니다. 공개 주소에는 `toss-test`나 `toss`만 올릴 수 있습니다. 내 상점의 테스트 키가 있으면 사업자 등록 전에도 `toss-test`로 배포 과정을 연습할 수 있습니다. 아래 두 방법 중 하나를 고릅니다.

준비는 같습니다.

1. `node deploy/fonts.js`로 글꼴을 받습니다. 해시가 다르면 멈춥니다. 글꼴 파일은 고치지 말고 `app/fonts/LICENSE.txt`와 함께 배포합니다.
2. `npm test`를 통과하는지 확인합니다.
3. `openssl rand -hex 32`로 `ORDER_KEY`를 만들고 따로 백업합니다.
4. 도메인을 서버로 연결합니다. HTTPS 프록시 견본은 [deploy/Caddyfile](deploy/Caddyfile)입니다. nginx를 쓰면 `proxy_set_header Host $host;`가 필요합니다. Host가 `PUBLIC_ORIGIN`과 다르면 403을 줍니다.

### 도커

```sh
docker build -t fengshui .
docker run -d --name fengshui --restart unless-stopped \
  --env-file .env -v fengshui-orders:/data -p 127.0.0.1:8000:8000 fengshui
```

`.env`에는 `PAYMENT_MODE`, `PUBLIC_ORIGIN`, `ORDER_KEY`, `TOSS_CLIENT_KEY`, `TOSS_SECRET_KEY`를 넣습니다. `NODE_ENV`, `HOST`, `ORDER_DIR`은 이미지에 들어 있습니다. [.dockerignore](.dockerignore)가 시안, 데모, 테스트, 주문 데이터를 이미지에서 뺍니다.

### Railway

도커 이미지를 그대로 씁니다. 아직 실제로 빌드해 보지는 않았습니다.

1. 영구 볼륨을 `/data`에 연결합니다. 연결하지 않으면 다시 배포할 때 주문 기록이 지워집니다. Dockerfile에 `VOLUME`을 쓰면 빌드가 거부되므로 넣지 않았습니다.
2. 볼륨은 root 소유로 붙고 이 이미지는 `node` 계정으로 돕니다. 서비스 변수에 `RAILWAY_RUN_UID=0`을 넣습니다.
3. 주문 기록이 파일이라 서버는 한 대만 켭니다. 복제본을 늘리지 않습니다.
4. 위 `.env` 값을 서비스 변수에 넣습니다. `PUBLIC_ORIGIN`은 실제로 접속할 주소와 같아야 합니다.

### 리눅스 서버에 직접

1. Node.js 24를 설치하고 `fengshui` 계정을 만듭니다.
2. 이미지에 넣는 것과 같은 파일을 `/srv/fengshui`에 둡니다. `package.json`, `deploy/fonts.js`, `server/*.js`, `app/`의 `css`·`js`·`fonts`와 HTML 여섯 개(index, shop, orders, terms, privacy, refund)입니다.
3. 환경변수를 `/etc/fengshui.env`에 적고 root만 읽게 합니다(`chmod 600`).
4. [deploy/fengshui.service](deploy/fengshui.service)를 `/etc/systemd/system/`에 복사하고 `systemctl enable --now fengshui`로 켭니다.

### 올린 뒤 확인

- `GET /healthz`가 `{"ok":true}`를 돌려줍니다. 서버 상태만 답하고 설정은 알려주지 않습니다.
- 첫 화면의 결제 모드 표시가 의도한 모드인지 봅니다.
- 주문은 파일로 저장합니다. **서버 프로세스는 하나만** 띄우고, 주문 폴더와 `ORDER_KEY`를 함께 백업합니다. 종료 신호를 받으면 진행 중인 요청을 마치고 끝냅니다.

## 결제와 지급

| 경로 | 역할 |
|---|---|
| `GET /healthz` | 서버가 켜져 있는지만 답합니다. |
| `GET /api/config` | 주문용 무작위 쿠키를 발급합니다. PG 모드는 Secure 및 __Host- 접두사를 씁니다. |
| `POST /api/orders` | requestId, 동의, 본명괘와 상품별 입력만 받습니다. 서버에서 계산과 가격을 확인하고 주문을 고정합니다. |
| `GET /api/orders/{id}` | 본인 주문 요약과 처리 상태를 돌려줍니다. 모의 승인값은 로컬 모의 모드의 승인 전 주문에서만 나옵니다. |
| `POST /api/orders/{id}/confirm` | 주문 금액과 paymentKey를 확인합니다. 토스는 서버가 직접 승인한 뒤 주문번호·키·원화 금액·잔액·상태를 대조합니다. |
| `GET /api/orders/{id}/report` | 입력을 새로 받지 않습니다. 승인한 주문의 내용만 만들고 다시 열 때 같은 본문을 줍니다. |
| `POST /api/orders/{id}/refund` | `{"full":true}`로 전액 취소합니다. 취소 확인 중에도 지급은 멈춥니다. |

- POST는 같은 출처의 JSON만 허용합니다. 글꼴을 뺀 HTTP 응답은 저장하지 않도록 설정했습니다. 주문할 때 쓴 입력이나 상품을 바꾸려면 새 주문을 만듭니다. 브라우저의 이전 데모 잠금 값은 웹 권한에 쓰지 않습니다.
- PG 모드에서만 결제 버튼을 누르면 토스 SDK를 불러옵니다. 성공과 실패는 `/orders.html`로 돌아옵니다. 복귀 URL은 승인 증거가 아닙니다. 같은 요청은 같은 주문으로 처리합니다. 승인·취소에 서로 다른 멱등키를 사용합니다.
- `pending → confirming → paid → refunding → refunded` 순서입니다. 로컬 모의 승인은 중간 확인을 즉시 마칩니다. 승인과 취소 응답을 잃으면 주문번호(`toss-docs`는 결제 키)로 다시 조회합니다. PG 모드는 리포트를 열 때마다 PG 상태를 다시 확인합니다. 웹훅은 사용하지 않습니다. 취소가 확인되면 본문과 평가 입력을 삭제합니다. 통신 장애와 금액 불일치, 부분 취소 시에는 지급하지 않습니다. 상태가 불분명하면 재결제 전에 PG 관리자에서 주문번호를 대조하세요.
- **리포트를 연 뒤에는 전액 환불을 막습니다.** (YSun 결정, 2026-12-26) 서버가 409로 거부하고 화면에도 환불 버튼이 나오지 않습니다. 열기 전에는 전액 환불할 수 있습니다. 약관 표현은 법률 검토 전입니다. 모의 결과와 테스트 결제는 결제 증빙이 될 수 없습니다.

## 데이터와 구조

- 무료 계산은 기기에서 합니다. 무료 입력은 localStorage, 동의는 sessionStorage에 둡니다. 주소와 좌표는 받지 않습니다. 태어난 날은 1월 1일~2월 5일 출생자에게만 네 칸(`1/1~2/2`, `2/3`, `2/4`, `2/5`)으로 묻고, 입춘 당일이면 시각도 묻습니다. 이 두 값은 저장하지 않고 다음 단계로 가면 버립니다. 입춘 전·후·모름만 남깁니다. 주문할 때도 생년·성별은 보내지 않습니다. 기기에는 주문번호 목록, 쿠키에는 무작위 값만 따로 둡니다. 쿠키 유효 기간은 30일이며 주문할 때 갱신합니다.
- 서버는 동의한 주문의 본명괘, 집 정보, 추가 입력과 주문·결제 상태를 암호화합니다. 미승인 대기 주문은 30분 후 만료하고 시작 시와 5분마다 정리합니다. 승인 확인 중인 주문은 자동 삭제하지 않습니다. 결제 완료 기록의 자동 파기 기간은 미확정입니다.
- `server/index.js`가 허용한 파일과 API만 제공합니다. `server/store.js`는 AES-256-GCM, 임시 파일과 이름 변경, 주문별 잠금을 씁니다. **단일 프로세스 전용**입니다. 여러 서버를 쓰기 전에 read/write/remove/ids/locked를 트랜잭션과 주문별 잠금이 있는 저장소로 교체합니다.
- `server/payments.js`에서 confirm/lookup/cancel 어댑터를 교체합니다. `server/orders.js`가 상태 전이를 관리하고 `server/products.js`, `calendar.js`, `report.js`가 결과물을 만듭니다. 비보 규칙과 유료 문장은 `server/remedies.js`, `server/evidence.js`에 있습니다.
- 판정 기준은 `app/js/calc.js`의 houseGroup, kitchenStar, effectiveYear를 유지합니다. `app/js/app.js`의 PAYWALL이 가격과 잠금 설정입니다. 비보와 근거는 모두 잠금 상태입니다. 브라우저에 유료 문장을 포함하지 않으므로 무료 범위를 바꿀 때는 서버 응답도 함께 검토해야 합니다.

### 입춘 시각표

`app/js/ipchun.js`가 태어난 해와 날로 입춘 전후를 정해 `effectiveYear()`에 넘깁니다. 연도 경계 규칙은 그대로입니다. 입춘과 같은 분에 태어났으면 입춘 뒤로 봅니다.

| 태어난 해 | 출처 |
|---|---|
| 2021~2028 | [한국천문연구원 달력자료](https://astro.kasi.re.kr/life/post/calendarData?search_year=2026)에서 직접 확인 |
| 2000~2020 | [한국천문연구원 특일 정보](https://www.data.go.kr/data/15012690/openapi.do). API 키가 없어 이 자료를 옮겨 실은 [month2k.com](https://month2k.com/dates/division24/2000)에서 옮김 |
| 1950~1999, 1948 | [일본 국립천문대 역요항](https://eco.mtk.nao.ac.jp/koyomi/yoko/). 한국천문연구원 공개 자료에서 2000년 전 시각을 찾지 못해 보완 |
| 1949, 1947 이전 | 시각을 적은 공식 자료를 찾지 못함. 2월 3~5일 출생만 전후를 직접 묻고, 2월 2일까지는 입춘 전으로 계산 |

두 기관의 값이 모두 있는 2005·2012·2017·2021·2024·2025·2027년은 분까지 같습니다. 1955~1961년은 당시 한국 표준시(UTC+8:30)에 맞춰 30분을 뺍니다. 특일 정보 API 키를 받으면 2000~2020년을 원본과 한 번 더 대조하세요.

### 글꼴

[Pretendard 1.3.9](https://github.com/orioncactus/pretendard)의 subset 웹폰트 세 굵기를 서버가 직접 내려줍니다. 외부 CDN은 설치할 때만 씁니다. SIL Open Font License 1.1이고 전문은 [app/fonts/LICENSE.txt](app/fonts/LICENSE.txt)에 있습니다. 이용약관 화면에도 표기했습니다. 한자는 이 글꼴에 없어서 `본명괘(本命卦)` 같은 괄호 안 글자는 기기 글꼴로 보입니다.

## 검증

```sh
npm test
```

아래 명령을 차례로 실행합니다. npm이 없으면 직접 실행하세요.

```sh
node app/tests/calc.test.js
node app/tests/ipchun.test.js
node app/tests/app.test.js
node app/tests/compass.test.js
node app/tests/landing.test.js
node --test --test-isolation=none server/tests/*.test.js
```

기존 화면·계산 114개와 서버·상품 28개에 입춘 19개, 공용 키·글꼴·배포 14개를 더해 175개이고, 2026-12-27에 모두 통과한 기록이 있습니다. 그 뒤 같은 날 결제·환불 화면을 고치고 사업자 표기 시험 7개(`server/tests/business.test.js`)를 더했습니다. **이 변경 뒤에는 작업 환경에서 `node --test`가 막혀 182개를 다시 돌리지 못했습니다. 배포 전에 `npm test`를 돌리세요.** 모두 Node 내장 기능만 씁니다. 글꼴을 받기 전에는 글꼴 파일 시험 하나를 건너뜁니다. 서버 시험은 메모리의 두 스트림을 통해 실제 Node HTTP 파서와 요청 처리기를 실행합니다. 토스는 주입한 대역만 씁니다. 별도 개발 도구인 jsdom 25를 쓸 수 있으면 `node server/tests/dom.js`로 브라우저용 스크립트의 흐름 6개를 추가 확인합니다. 실제 렌더링과 센서는 기기에서 따로 확인합니다.

## 판매 전 확인할 일

- YSun이 판정표, 표현, 가격, 열람·환불 조건과 비보 잠금을 검수합니다. [이용약관](app/terms.html), [환불 안내](app/refund.html), [개인정보 처리방침](app/privacy.html)은 법률 검토 전 초안입니다. `BIZ_*`를 채우면 나오는 문구도 초안입니다. 재열람 30일(쿠키 기간), 보관 5년·3년, 이메일로 주문번호와 결제 시각을 받아 확인하는 절차를 넣었습니다. 시행일을 넣기 전에 YSun이 이 세 가지를 확정합니다. 쿠키를 잃은 구매자에게 리포트를 다시 보내는 운영 도구는 아직 없습니다. 검토 기준은 [전자상거래법 제17조](https://www.law.go.kr/lsLinkCommonInfo.do?chrClsCd=010202&lsJoLnkSeq=1031805931), [제18조](https://www.law.go.kr/법령/전자상거래법/제18조), [시행령 제6조](https://www.law.go.kr/LSW/lsLinkCommonInfo.do?lsJoLnkSeq=1018638379), [개인정보 보호법 제30조](https://www.law.go.kr/lsLinkCommonInfo.do?lsJoLnkSeq=1006185717)입니다.
- 서버와 도메인을 정하고 영구 디스크, 암호화 키 백업과 복원 시험, 요청 제한, 모니터링, 결제 내역 대조를 준비합니다. 로그에 쿼리 문자열·쿠키·주문 입력·결제 키를 남기지 마세요. 모의 서버를 프록시나 터널로 외부에 노출하지 마세요.
- PG 지원 업종과 키 종류를 확인합니다. 승인한 시험 환경에서 결제창 보안 정책, 모바일 인증 복귀, 주문 승인·조회·취소와 재지급을 검증합니다. 실제 결제·환불 검증은 추가 승인이 필요한 별도 작업입니다.
- iPhone과 Android에서 같은 현관을 반복 측정합니다. 자북·진북, 철문 영향, 센서 권한 거부, 오차와 경계각을 확인합니다. 지도 각도는 자북 보정 전입니다. 원전 대조, 손 방향 출처와 달력 갱신도 남아 있습니다.
