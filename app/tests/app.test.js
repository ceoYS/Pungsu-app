/* 화면 흐름 시험. 브라우저 없이 act()와 view()로 끝까지 가 본다. 실행: node app/tests/app.test.js */
'use strict';
const assert = require('node:assert/strict');
const Calc = require('../js/calc.js');
const T = require('../js/templates.js');
const App = require('../js/app.js');

let passed = 0;
let failed = 0;
function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log('  ok   ' + name);
  } catch (err) {
    failed += 1;
    console.log('  FAIL ' + name + '\n       ' + String(err.message).slice(0, 600));
  }
}

const YEAR = 2026;
/** 브라우저의 dispatch와 route를 흉내 낸다. */
function drive(state, ...steps) {
  steps.forEach(([name, val]) => {
    const target = App.act(state, name, val === undefined ? '' : String(val));
    if (target) state.screen = App.guard(state, target);
  });
  return App.view(state);
}
const fresh = () => App.createState(null, YEAR);

// PRD 5.12 예 1을 화면에서 누르는 순서
const TO_PLAN = [['agree'], ['go', 'heading'], ['method', 'compass'], ['angle', '352'], ['next']];
const TO_BIRTH = [['cell', 1], ['cell', 6], ['cell', 2], ['next']];
const TO_SHAPE = [['year', '1990'], ['sex', 'male'], ['early', 'no'], ['next']];
const EXAMPLE_1 = [...TO_PLAN, ...TO_BIRTH, ...TO_SHAPE, ['shape', 'f1:no'], ['shape', 'f2:no'], ['shape', 'f5:yes'], ['next']];

/** 잠겨 있어야 하는 문장 전부. */
function secrets(state) {
  const result = Calc.evaluate(App.toInput(state.example ? App.EXAMPLE : state.draft));
  const out = [];
  result.reports.forEach((r) => {
    r.verdicts.forEach((v) => out.push(...T.ruleText(v), ...v.source_ids.map(T.sourceLine)));
    r.remedies.forEach((x) => { const t = T.remedyText(x); out.push(t.title); t.lines.forEach(([, s]) => out.push(...s)); });
  });
  result.shape.items.forEach((i) => out.push(...T.SHAPE[i.id].rule, ...T.SHAPE[i.id].meaning));
  return out;
}

test('시작 → 입력 → 미리보기 → 상품 → 결제 → 전체 리포트', () => {
  const s = fresh();
  drive(s, ...EXAMPLE_1);
  assert.equal(s.screen, 'preview');
  assert.match(App.view(s), /42<small>점/);
  drive(s, ['go', 'products']);
  assert.equal(s.screen, 'products');
  drive(s, ['toPay']);
  assert.equal(s.screen, 'products');
  assert.ok(s.error);
  drive(s, ['product', 'layout'], ['toPay']);
  assert.equal(s.screen, 'pay');
  drive(s, ['demoPay']);
  assert.equal(s.screen, 'report');
  assert.match(App.view(s), /42<small>점/);
});

test('잠금 상태의 HTML에는 근거와 비보 문장이 없고, 열면 모두 있다', () => {
  const s = fresh();
  drive(s, ...EXAMPLE_1);
  const list = secrets(s);
  assert.ok(list.length > 30);
  const preview = App.view(s);
  list.forEach((text) => assert.ok(!preview.includes(text), '미리보기에 노출: ' + text));
  drive(s, ['go', 'products'], ['product', 'compare'], ['toPay'], ['demoPay']);
  const report = App.view(s);
  list.forEach((text) => assert.ok(report.includes(text), '리포트에 없음: ' + text));
});

test('동의하지 않거나 입력이 비면 앞 단계로 돌아간다', () => {
  const s = fresh();
  assert.equal(App.guard(s, 'heading'), 'start');
  drive(s, ['agree']);
  assert.equal(App.guard(s, 'preview'), 'heading');
  assert.equal(App.guard(s, 'report'), 'heading');
  drive(s, ['go', 'heading'], ['next']);
  assert.equal(s.screen, 'heading');
  assert.ok(s.error);
});

test('결제하지 않으면 리포트 주소로 가도 미리보기다', () => {
  const s = fresh();
  drive(s, ...EXAMPLE_1);
  assert.equal(App.guard(s, 'report'), 'preview');
  assert.equal(App.guard(s, 'pay'), 'products');
});

test('판정 불가가 있으면 구매 버튼이 없고 이유가 나온다', () => {
  const s = fresh();
  drive(s, ...TO_PLAN, ['cell', 1], ['cell', 4], ['cell', 2], ['next'], ...TO_SHAPE, ['next']);
  const html = App.view(s);
  assert.equal(s.screen, 'preview');
  assert.ok(html.includes(T.LOCK.blockedTitle));
  assert.ok(html.includes('안방이 중궁(집 한가운데 칸)에 있어요.'));
  assert.ok(!html.includes('data-val="products"'));
  ['products', 'pay', 'report'].forEach((x) => assert.equal(App.guard(s, x), 'preview'));
});

test('경계각이면 다시 재라고 안내하고 구매를 막는다', () => {
  const s = fresh();
  assert.ok(drive(s, ['agree'], ['go', 'heading'], ['method', 'compass'], ['angle', '20']).includes('방위 경계에 가까운 각도예요'));
  drive(s, ['next'], ...TO_BIRTH, ...TO_SHAPE, ['next']);
  assert.ok(App.view(s).includes('종합 점수 없음'));
  assert.equal(App.guard(s, 'products'), 'preview');
});

test('8방위 직접 선택은 결과 맨 위에 미확인 표시를 단다', () => {
  const s = fresh();
  const html = drive(s, ['agree'], ['go', 'heading'], ['dir', 0], ['next'], ...TO_BIRTH, ...TO_SHAPE, ['next']);
  assert.ok(html.startsWith('<p class="flag">방향 직접 선택, 오차 확인 안 됨'));
});

test('모서리 현관은 벽을 고르기 전에 넘어가지 못한다', () => {
  const s = fresh();
  assert.ok(drive(s, ...TO_PLAN, ['cell', 0], ['cell', 6], ['cell', 2], ['next']).includes('현관문은 어느 벽에 있나요?'));
  assert.equal(s.screen, 'plan');
  drive(s, ['wall', 'left'], ['next']);
  assert.equal(s.screen, 'birth');
});

test('성별 둘 다 보기는 두 결과를 나란히 보여준다', () => {
  const s = fresh();
  const html = drive(s, ...TO_PLAN, ...TO_BIRTH, ['year', '1990'], ['sex', 'both'], ['early', 'no'], ['next'], ['next']);
  assert.ok(html.includes('남자 기준') && html.includes('여자 기준'));
  assert.equal((html.match(/class="scorebox"/g) || []).length, 2);
});

const BUY = [['go', 'products'], ['product', 'layout'], ['toPay'], ['demoPay']];
/** 저장했다가 다시 연 상태. 브라우저처럼 JSON을 거친다. */
const reopen = (s, patch) => App.createState(Object.assign(
  { input: JSON.parse(JSON.stringify(s.draft)), unlocked: s.paidFor, agreed: s.agreed }, patch), YEAR);

test('입력을 바꾸면 다시 잠기고, 결제한 입력으로 되돌리면 다시 열린다', () => {
  const s = fresh();
  drive(s, ...EXAMPLE_1, ...BUY, ['go', 'birth'], ['sex', 'male']);
  assert.equal(App.isUnlocked(s), true);
  drive(s, ['sex', 'female']);
  assert.equal(App.isUnlocked(s), false);
  assert.equal(App.guard(s, 'report'), 'preview');
  drive(s, ['sex', 'male']);
  assert.equal(App.isUnlocked(s), true);
});

test('저장된 값이 깨져 있어도 시작할 수 있다', () => {
  const s = App.createState({ input: { heading: 999, cellDoor: '<img>', sex: 'x', shape: null, birthYear: '1990' }, unlocked: 'yes' }, YEAR);
  assert.equal(App.isUnlocked(s), false);
  assert.deepEqual(s.draft, fresh().draft);
});

test('저장한 입력과 잠금 해제가 새로고침 뒤에도 이어진다', () => {
  const s = fresh();
  drive(s, ...EXAMPLE_1, ...BUY);
  const again = reopen(s);
  assert.deepEqual(again.draft, s.draft);
  assert.equal(App.visit(again, 'report'), 'report');
  // 동의가 이어지지 않으면(새 탭) 시작 화면부터다
  assert.equal(App.visit(reopen(s, { agreed: false }), 'report'), 'start');
});

test('잠금 해제 표시를 다른 집에 붙이거나 true로 바꿔도 열리지 않는다', () => {
  const s = fresh();
  drive(s, ...EXAMPLE_1, ...BUY);
  const other = Object.assign(JSON.parse(JSON.stringify(s.draft)), { birthYear: 1991 });
  assert.equal(App.visit(reopen(s, { input: other }), 'report'), 'preview');
  assert.equal(App.visit(reopen(s, { unlocked: 'true' }), 'report'), 'preview');
  assert.equal(App.visit(reopen(s, { unlocked: null }), 'report'), 'preview');
});

test('결제 화면을 거치지 않으면 데모 결제가 열리지 않는다', () => {
  const s = fresh();
  drive(s, ...EXAMPLE_1);
  assert.equal(App.act(s, 'demoPay', ''), 'products');
  assert.equal(App.isUnlocked(s), false);
  const blocked = fresh();
  drive(blocked, ...TO_PLAN, ['cell', 1], ['cell', 4], ['cell', 2], ['next'], ...TO_SHAPE, ['next'], ['product', 'layout']);
  assert.equal(App.act(blocked, 'demoPay', ''), 'preview');
  assert.equal(App.isUnlocked(blocked), false);
});

test('저장된 값끼리 어긋나면 어긋난 값만 버린다', () => {
  const saved = (patch) => App.createState({ input: Object.assign(fresh().draft, patch) }, YEAR).draft;
  assert.equal(saved({ headingSource: 'manual', heading: 20 }).heading, null);
  assert.equal(saved({ headingSource: 'manual', heading: 90 }).heading, 90);
  assert.equal(saved({ headingSource: 'compass', heading: 20, headingError: 7.5 }).headingError, 7.5);
  assert.equal(saved({ headingSource: 'compass', heading: 20, headingError: 1 }).headingError, null);
  assert.equal(saved({ headingSource: 'map', heading: 20, headingError: 7.5 }).headingError, null);
  assert.equal(saved({ cellDoor: 0, doorWall: 'bottom' }).doorWall, null);
  assert.equal(saved({ cellDoor: 0, doorWall: 'left' }).doorWall, 'left');
  assert.equal(saved({ bornEarly: 'no', ipchun: 'before' }).ipchun, null);
});

test('찍다가 나갔다 오면 비어 있는 자리부터 이어서 찍는다', () => {
  const s = fresh();
  drive(s, ...TO_PLAN, ['cell', 1], ['cell', 6]);
  assert.equal(reopen(s).placing, 'cellKitchen');
});

test('입력을 하나라도 저장했으면 시작 화면에서 지울 수 있다', () => {
  assert.ok(!App.view(fresh()).includes('저장된 입력 지우기'));
  const s = fresh();
  drive(s, ...TO_PLAN, ['go', 'start']);
  assert.ok(App.view(s).includes('저장된 입력 지우기'));
  drive(s, ['clear']);
  assert.deepEqual(s.draft, fresh().draft);
});

test('각도와 연도는 단위를 붙여 적어도 읽는다', () => {
  const s = fresh();
  drive(s, ['agree'], ['go', 'heading'], ['method', 'compass']);
  [['352°', 352], ['352도', 352], ['17.', 17], ['360', 0], ['361', null], ['-5', null], ['북', null], ['', null]].forEach(([text, value]) => {
    drive(s, ['angle', text]);
    assert.equal(s.draft.heading, value, text);
  });
  drive(s, ['year', '1990년']);
  assert.equal(s.draft.birthYear, 1990);
});

test('경계에 딱 걸린 각도도 두 방위 이름이 서로 다르게 나온다', () => {
  const s = fresh();
  const html = drive(s, ['agree'], ['go', 'heading'], ['method', 'compass'], ['angle', '27.5']);
  assert.ok(html.includes('북쪽과 동북쪽 사이라'));
  assert.ok(!html.includes('동북쪽과 동북쪽'));
});

test('필수 입력은 3단계로 세고 형세는 건너뛸 수 있다', () => {
  const s = fresh();
  assert.ok(drive(s, ...TO_PLAN).includes('입력 2 / 3'));
  const html = drive(s, ...TO_BIRTH, ...TO_SHAPE);
  assert.ok(html.includes('선택 문항') && html.includes('건너뛰고 결과 보기'));
  assert.ok(drive(s, ['shape', 'f1:yes']).includes('결과 미리보기'));
});

console.log('예시 집');

test('동의와 입력 없이 바로 보이고, 내 입력을 건드리지 않는다', () => {
  const s = fresh();
  const html = drive(s, ['example']);
  assert.equal(s.screen, 'preview');
  assert.match(html, /42<small>점/);
  assert.ok(html.includes(T.EXAMPLE.badge) && html.includes(T.NOTICE_RESULT));
  assert.deepEqual(s.draft, fresh().draft);
  assert.equal(App.act(s, 'leave', ''), 'start');
  assert.equal(s.example, false);
});

test('예시 집도 근거와 비보는 결제 화면을 거쳐야 열린다', () => {
  const s = fresh();
  drive(s, ['example']);
  const list = secrets(s);
  assert.ok(list.length > 30);
  list.forEach((text) => assert.ok(!App.view(s).includes(text), '예시 미리보기에 노출: ' + text));
  assert.equal(App.visit(s, 'example/report'), 'example');
  drive(s, ...BUY);
  assert.equal(s.screen, 'report');
  list.forEach((text) => assert.ok(App.view(s).includes(text), '예시 리포트에 없음: ' + text));
});

test('예시 집에서 푼 잠금은 내 집으로 넘어오지 않는다', () => {
  const s = fresh();
  drive(s, ...EXAMPLE_1, ['example'], ...BUY);
  assert.equal(App.isUnlocked(s), true);
  assert.equal(s.paidFor, null);
  assert.equal(App.visit(s, 'report'), 'preview');
  assert.equal(App.isUnlocked(s), false);
});

test('예시 집 주소는 내 집 주소와 따로 움직인다', () => {
  const s = fresh();
  assert.equal(App.visit(s, 'example'), 'example');
  assert.equal(App.visit(s, 'example/pay'), 'example/products');
  assert.equal(App.visit(s, 'example/heading'), 'example');
  assert.equal(App.visit(s, 'heading'), 'start');
  assert.equal(s.example, false);
});

console.log('나침반 측정');

const SENSE_ON = [['agree'], ['go', 'heading'], ['sense'], ['senseLive']];
const record = (...values) => values.map((v) => ['senseRecord', v]);

test('측정 버튼은 쓸 수 있는 기기에서만 보인다', () => {
  const s = fresh();
  assert.ok(!drive(s, ['agree'], ['go', 'heading']).includes('폰 나침반으로 재기'));
  s.canSense = true;
  assert.ok(App.view(s).includes('폰 나침반으로 재기'));
  assert.ok(App.view(s).includes('8방위로 고르기')); // 직접 입력은 그대로 있다
});

test('세 번 재면 평균과 오차가 입력으로 들어간다', () => {
  const s = fresh();
  s.canSense = true;
  drive(s, ...SENSE_ON, ...record(350, 353));
  assert.equal(s.draft.heading, null); // 다 재기 전에는 값이 없다
  const html = drive(s, ...record(356));
  assert.deepEqual([s.draft.heading, s.draft.headingError, s.draft.headingSource], [353, 5, 'compass']);
  assert.ok(html.includes('세 번 잰 평균은 353도예요.'));
  drive(s, ['next']);
  assert.equal(s.screen, 'plan');
});

test('값이 오기 전이나 읽을 수 없는 값은 기록하지 않는다', () => {
  const s = fresh();
  drive(s, ['agree'], ['go', 'heading'], ['sense'], ...record(10, 10, 10));
  assert.equal(s.draft.heading, null);
  drive(s, ['senseLive'], ['senseRecord', ''], ['senseRecord', 'x']);
  assert.equal(s.sensor.readings.length, 0);
});

test('값이 흩어지면 두 번까지 다시 재고, 그래도 안 되면 버리고 직접 입력으로 간다', () => {
  const s = fresh();
  s.canSense = true;
  assert.ok(drive(s, ...SENSE_ON, ...record(0, 0, 40)).includes(T.SENSE.retry[0]));
  drive(s, ...record(0, 0, 40));
  assert.equal(s.sensor.status, 'live');
  const html = drive(s, ...record(0, 0, 40));
  assert.deepEqual([s.draft.heading, s.draft.headingSource, s.sensor.status], [null, 'manual', 'giveup']);
  assert.ok(html.includes(T.SENSE.fail.giveup[0]) && html.includes('문이 바라보는 방향'));
});

test('센서가 안 되면 8방위 입력으로 넘어가고, 적어 둔 방향이 있으면 돌려준다', () => {
  ['denied', 'silent', 'unsupported'].forEach((why) => {
    const s = fresh();
    s.canSense = true;
    const html = drive(s, ['agree'], ['go', 'heading'], ['sense'], ['senseFail', why]);
    assert.ok(html.includes(T.SENSE.fail[why][0]) && html.includes('문이 바라보는 방향'));
    assert.equal(s.draft.heading, null);
  });
  const s = fresh();
  drive(s, ['agree'], ['go', 'heading'], ['dir', 2], ['sense'], ['senseFail', 'silent']);
  assert.deepEqual([s.draft.heading, s.draft.headingSource], [90, 'manual']);
});

test('재는 중에 화면을 떠나면 측정을 끝낸다', () => {
  const s = fresh();
  drive(s, ...SENSE_ON, ...record(10));
  App.visit(s, 'start');
  assert.equal(s.sensor.status, 'off');
  assert.equal(s.draft.headingSource, 'manual');
});

test('잰 값을 손으로 고치면 잰 오차를 버린다', () => {
  const s = fresh();
  drive(s, ...SENSE_ON, ...record(0, 8, 16));
  assert.equal(s.draft.headingError, 8);
  drive(s, ['angle', '9']);
  assert.equal(s.draft.headingError, null);
});

console.log('결과 화면과 문체');

test('미리보기에서 점수 계산 과정이 보인다', () => {
  const s = fresh();
  const html = drive(s, ...EXAMPLE_1);
  ['80점 × 3', '0점 × 2', '10점 × 1', '250 ÷ 6'].forEach((text) => assert.ok(html.includes(text), text));
  const none = fresh();
  assert.ok(drive(none, ...TO_PLAN, ['cell', 1], ['cell', 4], ['cell', 2], ['next'], ...TO_SHAPE, ['next']).includes(T.SUM_NONE[0]));
});

test('길흉 지도는 칸마다 길이나 흉을 글자로 적는다', () => {
  const s = fresh();
  const map = drive(s, ...EXAMPLE_1).split('class="grid3 map"')[1].split('class="legend"')[0];
  assert.equal((map.match(/<b>길<\/b>/g) || []).length, 4);
  assert.equal((map.match(/<b>흉<\/b>/g) || []).length, 4);
  ['현관', '안방', '부엌'].forEach((name) => assert.ok(map.includes(`<em>${name}</em>`)));
});

test('결과 화면마다 고지가 있고, 결제 화면에는 데모 표시가 있다', () => {
  const s = fresh();
  drive(s, ...EXAMPLE_1);
  assert.ok(App.view(s).includes(T.NOTICE_RESULT));
  assert.ok(drive(s, ['go', 'products'], ['product', 'layout'], ['toPay']).includes('실제 결제가 아니에요.'));
  assert.ok(drive(s, ['demoPay']).includes(T.NOTICE_RESULT));
});

// 문체 가이드 2절. 상투구, 번역투, 이중 피동, 겹존댓말
const AWKWARD = /펼쳐|선사하|만끽|자리매김|주목할 만한|핵심적인|다양한|활용|극대화|여정|시너지|에 의해|가지고 있|에 대하여|로부터|보여지|되어지|여겨진|만약|바랍니다|것입니다/;

test('여러 입력의 모든 화면에 금지 문구와 빈 값, 어색한 문체가 없다', () => {
  const banned = /재앙|흉가|사세요|사지 마|계약하세요|계약하지 마|입증|병이|죽음|이혼|돈이 모|부자|위험|서두르|undefined|NaN|\[object|null/;
  let views = 0;
  const look = (s) => {
    const html = App.view(s);
    const none = (text, pattern) => {
      const hit = text.match(pattern);
      assert.ok(!hit, hit && `${s.screen}: ${text.slice(Math.max(0, hit.index - 40), hit.index + 40)}`);
    };
    none(html, banned);
    const text = html.replace(/<[^>]+>/g, ' ');
    none(text, AWKWARD);
    // 해요체로 통일한다. 예외는 PRD가 정한 고지 두 문장뿐이다.
    none(text.split(T.NOTICE_START).join('').split(T.NOTICE_RESULT).join(''), /니다/);
    // 한자는 한글 뒤 괄호 안에만 둔다. 가나는 쓰지 않는다.
    none(text.replace(/[가-힣]\([\u4e00-\u9fff]+\)/g, ''), /[\u3040-\u30ff\u3400-\u9fff]/);
    views += 1;
  };
  const headings = [['method', 'compass'], ['method', 'map'], ['headingUnknown']];
  headings.forEach((method) => ['352', '20', '100'].forEach((angle) => [1, 4, 'unknown'].forEach((door) => [6, 7, 4].forEach((main) =>
    ['male', 'both'].forEach((sex) => ['before', 'unknown'].forEach((ipchun) => ['yes', 'no'].forEach((answer) => {
      const s = fresh();
      look(s);
      drive(s, ['agree'], ['go', 'heading'], method);
      if (method[0] === 'method') drive(s, ['angle', angle]);
      look(s);
      drive(s, ['next'], ['cell', door], ['cell', main], ['cell', 2]); look(s);
      drive(s, ['next'], ['year', '1990'], ['sex', sex], ['early', 'yes'], ['ipchun', ipchun]); look(s);
      drive(s, ['next'], ...Calc.SHAPE_IDS.map((id) => ['shape', `${id}:${answer}`])); look(s);
      drive(s, ['next']); look(s);
      assert.equal(s.screen, 'preview');
      drive(s, ['go', 'products']); look(s);
      if (s.screen !== 'products') return;
      drive(s, ['product', 'layout'], ['toPay']); look(s);
      drive(s, ['demoPay']); look(s);
      assert.equal(s.screen, 'report');
    })))))));
  assert.ok(views > 1000);
});

console.log('2차 재검증: 잠금과 저장');

/** 저장소만 있는 가짜 창. */
function fakeWindow() {
  const area = () => {
    const kept = new Map();
    return {
      getItem: (k) => (kept.has(k) ? kept.get(k) : null),
      setItem: (k, v) => { kept.set(k, String(v)); },
      removeItem: (k) => { kept.delete(k); }
    };
  };
  return { localStorage: area(), sessionStorage: area() };
}
const open = (win, today) => App.createState(App.createStore(win).load(), YEAR, today);
const save = (win, s) => App.createStore(win).save(s);

test('상품만 고르고 결제 화면을 보지 않았으면 데모 결제가 열리지 않는다', () => {
  const s = fresh();
  drive(s, ...EXAMPLE_1, ['go', 'products'], ['product', 'layout']);
  assert.equal(App.act(s, 'demoPay', ''), 'pay');
  assert.equal(App.isUnlocked(s), false);
});

test('나침반으로 다시 재다가 탭을 닫아도 방향과 결제한 리포트가 남는다', () => {
  const win = fakeWindow();
  const s = fresh();
  drive(s, ...EXAMPLE_1, ...BUY);
  save(win, s);
  drive(s, ['go', 'heading'], ['sense'], ['senseLive'], ['senseRecord', 10]);
  assert.equal(s.draft.heading, null); // 화면에서는 재는 중이라 비어 있다
  save(win, s);
  const again = open(win);
  assert.equal(again.draft.heading, 352);
  assert.equal(App.visit(again, 'report'), 'report');
});

test('먼저 열어 둔 다른 탭이 결제한 표시를 지우지 않는다', () => {
  const win = fakeWindow();
  const s = fresh();
  drive(s, ...EXAMPLE_1);
  save(win, s);
  const old = open(win); // 결제 전에 열어 둔 탭
  drive(s, ...BUY);
  save(win, s);
  drive(old, ['go', 'start']);
  save(win, old);
  assert.equal(App.isUnlocked(open(win)), true);
  App.createStore(win).clear();
  assert.equal(open(win).paidFor, null);
  assert.deepEqual(open(win).draft, fresh().draft);
});

test('저장이 막히거나 깨진 브라우저에서도 시작한다', () => {
  const blocked = { get localStorage() { throw new Error('x'); }, get sessionStorage() { throw new Error('x'); } };
  const s = open(blocked);
  assert.deepEqual(s.draft, fresh().draft);
  assert.doesNotThrow(() => { save(blocked, s); App.createStore(blocked).clear(); });
  const broken = fakeWindow();
  broken.localStorage.setItem('fengshui.input', '{');
  broken.localStorage.setItem('fengshui.tries', '[1');
  assert.deepEqual(open(broken).draft, fresh().draft);
});

test('측정에 실패하면 "방향을 모르겠어요"라는 답도 돌려준다', () => {
  const s = fresh();
  drive(s, ['agree'], ['go', 'heading'], ['headingUnknown'], ['sense'], ['senseFail', 'silent']);
  assert.equal(s.draft.headingUnknown, true);
  assert.equal(App.missing(s, 'heading'), null);
});

console.log('2차 재검증: 화면과 문장');

test('경계각과 입춘 모름이 겹치면 두 단계로 가는 버튼이 모두 나온다', () => {
  const s = fresh();
  const html = drive(s, ['agree'], ['go', 'heading'], ['method', 'compass'], ['angle', '27.5'], ['next'], ...TO_BIRTH,
    ['year', '1990'], ['sex', 'both'], ['early', 'yes'], ['ipchun', 'unknown'], ['next'], ['next']);
  assert.equal(s.screen, 'preview');
  assert.ok(html.includes('방향 다시 입력하기') && html.includes('입춘 전후 확인하기'));
  assert.ok(html.includes('현관은 북쪽(감) 또는 동북쪽(간)이에요.'));
  assert.ok(html.includes('항목별 점수') && !html.includes('점수는 이렇게 계산했어요'));
});

test('형세 요약: 해당 없음을 빠뜨리지 않고, 답한 문항이 있으면 "모두 모름"이라고 하지 않는다', () => {
  const text = (shape) => T.shapeSummary(Calc.judgeShape(shape)).join(' ');
  assert.ok(text({}).includes('다섯 문항 모두 모름'));
  assert.ok(!text({ f4: 'no' }).includes('모두 모름'));
  assert.ok(text({ f4: 'no' }).includes('1개는 해당하지 않아서') && text({ f4: 'no' }).includes('4개는 답을 몰라서'));
  assert.ok(text({ f1: 'yes', f2: 'no', f3: 'unknown', f4: 'no', f5: 'no' }).startsWith('확인한 3개 중 2개를 충족해요. 1개는 해당하지 않아서'));
});

test('창가로 옮기라는 처방에는 창문과 대피 공간을 막지 말라는 말이 있다', () => {
  ['B2', 'B4'].forEach((id) => {
    const text = T.remedyText({ id, kind: 'action', targets: [{ dir: 0, star: null }], source_ids: ['S1'] }).lines[0][1].join(' ');
    ['창문', '대피 공간', '완강기'].forEach((word) => assert.ok(text.includes(word), `${id}: ${word}`));
  });
});

console.log('같은 집을 되풀이해 잴 때 (PRD 10.2)');

const TODAY = '2026-12-25';
const AGAIN = [['go', 'heading'], ['next'], ['next'], ['next'], ['next']];
/** 같은 집을 n번 잰 상태. */
function measured(n, first) {
  const s = App.createState(null, YEAR, TODAY);
  drive(s, ...(first || EXAMPLE_1));
  for (let i = 1; i < n; i += 1) drive(s, ...AGAIN);
  return s;
}

test('네 번까지는 유료 안내가 있고, 다섯 번째부터 숨기고 결과가 바뀌지 않는다고 알린다', () => {
  assert.equal(App.REPEAT_LIMIT, 5);
  const four = measured(4);
  assert.equal(App.countToday(four), 4);
  assert.ok(App.view(four).includes(T.LOCK.cta) && !App.view(four).includes(T.REPEAT.title));
  const five = measured(5);
  const html = App.view(five);
  assert.equal(five.screen, 'preview');
  assert.ok(html.includes(T.REPEAT.title) && html.includes('오늘 이 집을 5번 쟀어요.') && html.includes(T.REPEAT.rest));
  assert.ok(!/결제|구매|data-val="products"|class="card lock"/.test(html));
  assert.match(html, /42<small>점/); // 판정과 점수는 그대로 보인다
  ['products', 'pay', 'report'].forEach((x) => assert.equal(App.guard(five, x), 'preview', x));
});

test('각도가 조금 달라도 같은 집으로 세고, 자리가 다르면 다른 집으로 센다', () => {
  const s = measured(4);
  drive(s, ['go', 'heading'], ['angle', '350'], ['next'], ['next'], ['next'], ['next']);
  assert.equal(App.resting(s), true);
  drive(s, ['go', 'plan'], ['placing', 'cellMain'], ['cell', 7], ['next'], ['next'], ['next']);
  assert.equal(App.countToday(s), 1);
  assert.ok(App.view(s).includes(T.LOCK.cta));
});

test('버튼을 두 번 누르거나 뒤로 갔다 온 것은 세지 않는다', () => {
  const s = App.createState(null, YEAR, TODAY);
  drive(s, ...EXAMPLE_1.slice(0, -1));
  App.act(s, 'next', '');
  App.act(s, 'next', '');
  assert.equal(App.countToday(s), 1);
  App.visit(s, 'preview');
  App.visit(s, 'shape');
  drive(s, ['next']);
  assert.equal(App.countToday(s), 1);
});

test('이미 연 리포트는 닫지 않고, 안내만 더한다', () => {
  const s = measured(1);
  drive(s, ...BUY);
  for (let i = 0; i < 4; i += 1) drive(s, ...AGAIN);
  assert.equal(s.screen, 'report');
  assert.ok(App.view(s).includes(T.REPEAT.title) && !App.view(s).includes(T.REPEAT.rest));
});

test('확정하지 못한 집도 구매 이야기 없이 이유와 고치는 방법을 보여준다', () => {
  const s = measured(5, [...TO_PLAN, ['cell', 1], ['cell', 4], ['cell', 2], ['next'], ...TO_SHAPE, ['next']]);
  const html = App.view(s);
  assert.ok(html.includes(T.REPEAT.blockedTitle) && html.includes('안방이 중궁(집 한가운데 칸)에 있어요.') && html.includes('자리 다시 찍기'));
  assert.ok(!/결제|구매|팔지/.test(html));
});

test('날짜가 바뀌면 새로 세고, 입력을 지워도 오늘 횟수는 남는다', () => {
  const s = measured(5);
  s.today = '2026-12-26';
  assert.equal(App.resting(s), false);
  drive(s, ...AGAIN);
  assert.equal(App.countToday(s), 1);
  drive(s, ['clear'], ...EXAMPLE_1.slice(1)); // 동의는 남아 있다
  assert.equal(App.countToday(s), 2);
});

test('횟수는 새로고침 뒤에도 이어지고, 날이 지났거나 깨진 값은 버린다', () => {
  const win = fakeWindow();
  save(win, measured(5));
  assert.equal(App.resting(open(win, TODAY)), true);
  assert.equal(App.resting(open(win, '2026-12-26')), false);
  assert.ok(!/1990|male/.test(win.localStorage.getItem('fengshui.tries'))); // 생년과 성별을 적지 않는다
  const tries = (raw) => App.createState({ tries: raw }, YEAR, TODAY).tries.counts;
  assert.deepEqual(tries({ day: TODAY, counts: { zzz: 9, '0123abcd': '5', '0123abce': -1 } }), {});
  assert.deepEqual(tries({ day: TODAY, counts: null }), {});
  assert.deepEqual(tries('x'), {});
});

test('예시 집은 횟수와 상관없고, 새 문장도 문체 기준을 지킨다', () => {
  const s = measured(5);
  const html = drive(s, ['example']);
  assert.ok(html.includes(T.LOCK.cta) && !html.includes(T.REPEAT.title));
  [T.REPEAT.title, ...T.REPEAT.text(5), T.REPEAT.rest, T.REPEAT.blockedTitle].forEach((text) => {
    assert.ok(!AWKWARD.test(text) && !/니다/.test(text), text);
    assert.ok(text.length <= 40, text);
  });
});

console.log(`\n${passed}개 통과, ${failed}개 실패`);
process.exitCode = failed ? 1 : 0;
