'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { prepare } = require('../products');
const { render } = require('../report');
const { calendar } = require('../calendar');
const { layout, compare } = require('./fixtures');
const C = require('../../app/js/calc');
const T = require('../../app/js/templates');
const { RequestError } = require('../error');

test('서버에서 본명괘만으로 기존 판정과 비보를 똑같이 계산해요', () => {
  const input = layout();
  for (let birthYear = 1980; birthYear < 1990; birthYear++) for (const sex of ['male', 'female']) {
    const old = C.evaluate({ ...input.houses[0], birthYear, sex, ipchun: 'before' }).reports[0];
    const o = prepare({ ...input, gua: old.personGua.guas[0] }).results[0].reports[0];
    for (const key of ['verdicts', 'totalScore', 'remedies', 'luckMap']) assert.deepEqual(o[key], old[key]);
  }
});
test('추가 8칸 모두에서 S를 계산하고 현관·화구와 화장실은 옮기지 않아요', () => {
  const input = layout();
  input.rooms = [0,1,2,3,5,6,7,8].map(cell => ({ cell, room: cell === 8 ? 'bath' : 'living' }));
  const { rooms } = prepare(input).layout;
  assert.equal(rooms.length, 8);
  for (const r of rooms) {
    assert.equal(r.star, C.star(0, C.cellDirection(352, r.cell, 'top')));
    assert.ok(r.source_ids.every(x => T.SOURCES[x]));
    if ([1,2,8].includes(r.cell)) assert.equal(r.use, '그대로');
  }
});
test('잠자리와 책상부터 길방에 배정하고 남은 칸만 수납으로 써요', () => {
  const { rooms, steps } = prepare(layout()).layout;
  assert.deepEqual(rooms.map(r => r.use), ['수납 후보', '잠자리', '현재 안방', '책상']);
  assert.equal(rooms[1].star, '천의');
  assert.equal(steps.length, 3);
  assert.match(steps[0], /침대/);
  assert.match(steps[1], /책상/);
});
test('안방이 길방이면 유지하고 길방이 없으면 억지로 배정하지 않아요', () => {
  const input = layout();
  input.houses[0].cellMain = 8;
  assert.equal(prepare(input).layout.rooms.find(r => r.cell === 8).use, '잠자리');
  input.houses[0].cellMain = 6;
  input.rooms = [{ cell: 0, room: 'spare' }];
  assert.ok(!prepare(input).layout.rooms.some(r => ['잠자리', '책상'].includes(r.use)));
});
test('추가 칸 수, 중궁, 중복 칸, 임의 이름을 거절해요', () => {
  const a = { cell: 1, room: 'desk' };
  for (const rooms of [[], [a,a], [a, { ...a, cell: 4 }], [a, { ...a, cell: 9 }], Array(9).fill(a),
    [{ cell: 0, room: 'constructor' }], [{ cell: 1, room: '<script>' }]]) {
    assert.throws(() => prepare({ ...layout(), rooms }), RequestError);
  }
});
test('비교는 같은 괘 하나로 입력 순서대로 세 집과 형세를 모두 봐요', () => {
  const data = compare();
  const { results } = prepare(data);
  assert.deepEqual(results.map(r => r.reports[0].personGua.guas), [[0],[0],[0]]);
  assert.deepEqual(results.map(r => r.heading.value), [352,225,135]);
  assert.deepEqual(results.map(r => r.shape.met), [2,1,2]);
  const text = render(data);
  for (const s of ['R1','R2','R3','집 가','집 나','집 다','손 없음','겹침','안 겹침','출처 미확인','2차 자료','해당 없음','판정 불가',T.NOTICE_RESULT]) assert.ok(text.includes(s), s);
  assert.ok(!/1등|순위 추천|1위|수납 후보|방별 배치안/.test(text));
});
test('비교에서 미확정 집 하나, 임의 형세, 다른 본명괘, 다른 집 수를 각각 거절해요', () => {
  for (const patch of [{ heading: 20 }, { cellKitchen: 4 }, { cellDoor: 'unknown' }, { gua: 7 },
    { errorDeg: 0 }, { shape: {} }, { doorWall: 'top' }, { sex: 'female' }]) {
    const input = compare();
    Object.assign(input.houses[1], patch);
    assert.throws(() => prepare(input), RequestError);
  }
  assert.throws(() => prepare({ ...compare(), houses: layout().houses }), RequestError);
});
test('한국 음력 초하루, 작은달·큰달, 윤달과 연도 경계를 맞춰요', () => {
  const all = calendar({ ...compare().period, from: '2026-01-01', to: '2028-12-31' });
  assert.equal(all.length, 1096);
  assert.ok(all.every(x => x.lunarDay >= 1 && x.lunarDay <= 30));
  for (const [date, day] of [['2026-01-01',13], ['2026-02-16',29], ['2026-02-17',1],
    ['2027-01-07',30], ['2027-02-07',1], ['2028-02-29',5], ['2028-06-23',1], ['2028-12-31',16]]) {
    assert.equal(calendar({ ...compare().period, from: date, to: date })[0].lunarDay, day);
  }
});
test('음력 끝자리 9와 0, 방향별 세 구분과 마지막 날을 포함해요', () => {
  const days = calendar({ ...compare().period, to: '2027-01-07' });
  assert.equal(days.length, 30);
  assert.deepEqual(days.filter(d => !d.hand).map(d => d.lunarDay), [9,10,19,20,29,30]);
  assert.deepEqual(days.slice(0,8).map(x => x.hand), ['동','동','남','남','서','서','북','북']);
  assert.deepEqual(days[0].groups, ['겹침','안 겹침','안 겹침']);
});
test('날짜 범위와 형식, 방향을 검증해요', () => {
  for (const patch of [{ from:'2026-02-29' }, { from:'2026-12-32' }, { to:'2026-12-02' }, { to:'2029-01-01' },
    { from:'2025-12-31' }, { from: 20261209 }, { directions:['동','동','동남'] }, { directions:['서'] }]) {
    assert.throws(() => calendar({ ...compare().period, ...patch }), RequestError);
  }
});
test('두 상품의 본문이 다르고 근거·출처·비보는 공통이에요', () => {
  const a = render(layout());
  const b = render(compare());
  assert.ok(a.includes('어떤 순서로 옮길까요?') && !b.includes('어떤 순서로 옮길까요?'));
  assert.ok(!a.includes('날짜별 풀이') && !a.includes('손 없는 날') && b.includes('손 없는 날'));
  for (const html of [a,b]) {
    for (const text of [T.sourceLine('S9'), '비보 처방', '이론 규칙', '입력값', T.NOTICE_RESULT]) assert.ok(html.includes(text),text);
    assert.doesNotMatch(html, /재앙|흉가|사세요|사지 마|계약하세요|위험|지금 안|업체 소개|undefined|NaN|\[object|null|1990|male|여정|시너지/);
  }
});
