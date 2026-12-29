/* 계산 코어 시험. 실행: node app/tests/calc.test.js */
'use strict';
const assert = require('node:assert/strict');
const C = require('../js/calc.js');

let passed = 0;
let failed = 0;
function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log('  ok   ' + name);
  } catch (err) {
    failed += 1;
    console.log('  FAIL ' + name + '\n       ' + String(err.message).split('\n').join('\n       '));
  }
}

// 격자 칸 번호
const TL = 0, T = 1, TR = 2, L = 3, MID = 4, R = 5, BL = 6, B = 7, BR = 8;
const GUA = C.DIRS.map((d) => d.gua);
const guaOf = (year, sex) => GUA[C.guaDirection(year, sex)];

const base = {
  heading: 352, headingSource: 'compass', errorDeg: 5, doorWall: 'top',
  cellDoor: T, cellMain: BL, cellKitchen: TR,
  birthYear: 1990, ipchun: null, sex: 'male',
  shape: { f1: 'unknown', f2: 'unknown', f3: 'unknown', f4: 'unknown', f5: 'unknown' },
  irregularShape: false
};
const run = (patch) => C.evaluate(Object.assign({}, base, patch));
const one = (patch) => run(patch).reports[0];
const stars = (rep) => rep.verdicts.map((v) => v.star);
const scores = (rep) => rep.verdicts.map((v) => v.score);
const statuses = (rep) => rep.verdicts.map((v) => v.status);
const reasons = (rep) => rep.verdicts.map((v) => v.reason);

console.log('PRD 5.12 검산 예시');

test('예 1: 42점, 3개 중 1개 길방', () => {
  const r = one({});
  assert.equal(r.verdicts[0].inputs.gua, '감');
  assert.equal(r.verdicts[0].inputs.door, '감(북)');
  assert.equal(r.verdicts[1].inputs.main, '곤(서남)');
  assert.equal(r.verdicts[2].inputs.kitchen, '간(동북)');
  assert.deepEqual(stars(r), ['복위', '절명', '오귀']);
  assert.deepEqual(scores(r), [80, 0, 10]);
  assert.equal(r.totalScore, 42);
  assert.equal(r.goodCount, 1);
});

test('예 2: 52점, 3개 중 1개 길방', () => {
  const r = one({ birthYear: 1993, sex: 'female', heading: 225, doorWall: 'bottom', cellDoor: B, cellMain: TL, cellKitchen: R });
  assert.equal(r.verdicts[0].inputs.gua, '간');
  assert.equal(r.verdicts[0].inputs.door, '곤(서남)');
  assert.equal(r.verdicts[1].inputs.main, '감(북)');
  assert.equal(r.verdicts[2].inputs.kitchen, '손(동남)');
  assert.deepEqual(stars(r), ['생기', '절명', '오귀']);
  assert.deepEqual(scores(r), [100, 0, 10]);
  assert.equal(r.totalScore, 52);
  assert.equal(r.goodCount, 1);
});

test('예 3: 93점, 3개 모두 길방', () => {
  const r = one({ birthYear: 2000, heading: 135, doorWall: 'bottom', cellDoor: B, cellMain: TR, cellKitchen: BL });
  assert.equal(r.verdicts[0].inputs.gua, '리');
  assert.equal(r.verdicts[0].inputs.door, '손(동남)');
  assert.equal(r.verdicts[1].inputs.main, '감(북)');
  assert.equal(r.verdicts[2].inputs.kitchen, '리(남)');
  assert.deepEqual(stars(r), ['천의', '생기', '천의']);
  assert.deepEqual(scores(r), [90, 100, 90]);
  assert.equal(r.totalScore, 93);
  assert.equal(r.goodCount, 3);
});

test('예 4: 입춘 전 출생, 2점', () => {
  const r = one({ ipchun: 'before' });
  assert.deepEqual(r.personGua.years, [1989]);
  assert.equal(r.verdicts[0].inputs.gua, '곤');
  assert.deepEqual(scores(r), [0, 0, 10]);
  assert.equal(r.totalScore, 2);
});

test('예 5: H=20, e=5는 경계각. 후보는 북과 동북', () => {
  assert.equal(C.boundaryDistance(20), 2.5);
  const res = run({ heading: 20 });
  assert.equal(res.heading.boundary, true);
  assert.deepEqual(res.heading.candidates, [15, 25]);
  assert.deepEqual(res.heading.candidates.map((h) => C.DIRS[C.cellDirection(h, T, 'top')].name), ['북', '동북']);
  assert.equal(res.reports[0].totalScore, null);
});

test('예 6: 안방만 중궁이면 종합 점수 없음', () => {
  const r = one({ cellMain: MID });
  assert.deepEqual(statuses(r), ['decided', 'undecided', 'decided']);
  assert.equal(r.verdicts[1].reason, 'main_center');
  assert.equal(r.totalScore, null);
  assert.equal(r.goodCount, 1);
});

console.log('PRD 5.6 길흉 방위표');

// PRD 표를 그대로 옮겼다. 열 순서: 북 동북 동 동남 남 서남 서 서북
const TABLE = {
  감: '복위 오귀 천의 생기 연년 절명 화해 육살',
  간: '오귀 복위 육살 절명 화해 생기 연년 천의',
  진: '천의 육살 복위 연년 생기 화해 절명 오귀',
  손: '생기 절명 연년 복위 천의 오귀 육살 화해',
  리: '연년 화해 생기 천의 복위 육살 오귀 절명',
  곤: '절명 생기 화해 오귀 육살 복위 천의 연년',
  태: '화해 연년 절명 육살 오귀 천의 복위 생기',
  건: '육살 천의 오귀 화해 절명 연년 생기 복위'
};

test('64칸이 효 비교 규칙과 같다', () => {
  let cells = 0;
  Object.keys(TABLE).forEach((g) => TABLE[g].split(' ').forEach((expected, col) => {
    assert.equal(C.star(GUA.indexOf(g), col), expected, `${g} 행 ${C.DIRS[col].name} 열`);
    cells += 1;
  }));
  assert.equal(cells, 64);
});

test('표는 대칭이고, 길성과 같은 무리는 같은 말이다', () => {
  for (let a = 0; a < 8; a += 1) {
    for (let b = 0; b < 8; b += 1) {
      assert.equal(C.star(a, b), C.star(b, a));
      assert.equal(C.STARS[C.star(a, b)].luck === '길', C.DIRS[a].group === C.DIRS[b].group);
    }
  }
});

console.log('PRD 5.4 본명괘');

test('1900~2099 남녀 전수: 통합식이 시중 공식과 같다', () => {
  // 시중 공식은 1900년대생과 2000년대생을 따로 쓴다. 0은 9로, 5는 남 2 / 여 8로 읽는다.
  let checked = 0;
  for (let year = 1900; year <= 2099; year += 1) {
    const yy = year % 100;
    const old = year < 2000;
    const male = (old ? 100 - yy : 99 - yy) % 9 || 9;
    const female = (old ? yy + 5 : yy + 6) % 9 || 9; // 1900년대 여자 공식 (yy − 4)와 나머지가 같다
    assert.equal(C.guaNumber(year, 'male'), male === 5 ? 2 : male, year + ' 남자');
    assert.equal(C.guaNumber(year, 'female'), female === 5 ? 8 : female, year + ' 여자');
    checked += 2;
  }
  assert.equal(checked, 400);
});

test('나머지별 표 9줄과 같다', () => {
  const rows = [
    [1980, '곤', '손'], [1981, '감', '간'], [1982, '리', '건'], [1983, '간', '태'], [1984, '태', '간'],
    [1985, '건', '리'], [1986, '곤', '감'], [1987, '손', '곤'], [1988, '진', '진']
  ];
  rows.forEach(([year, male, female]) => [year, year + 9, year + 18].forEach((y) => {
    assert.equal(guaOf(y, 'male'), male, y + ' 남자');
    assert.equal(guaOf(y, 'female'), female, y + ' 여자');
  }));
});

test('2000년생 남자는 감이 아니라 리다', () => {
  assert.equal(guaOf(2000, 'male'), '리');
});

test('입춘 전, 후, 모름의 연도 후보', () => {
  assert.deepEqual(C.effectiveYear(1990, 'before'), [1989]);
  assert.deepEqual(C.effectiveYear(1990, 'after'), [1990]);
  assert.deepEqual(C.effectiveYear(1990, null), [1990]);
  assert.deepEqual(C.effectiveYear(1990, 'unknown'), [1990, 1989]);
});

console.log('경계각, 중궁, 모름');

test('경계각은 경계에서 5도까지다', () => {
  const isBoundary = (heading) => run({ heading }).heading.boundary;
  [17.5, 22.5, 27.5, 62.5, 72.5, 332.5, 342.5].forEach((h) => assert.equal(isBoundary(h), true, String(h)));
  [0, 17.4, 27.6, 45, 332.4, 342.6, 359.9].forEach((h) => assert.equal(isBoundary(h), false, String(h)));
});

test('경계각에서 길흉이 같으면 길흉만, 다르면 판정 불가', () => {
  // 후보: 현관 북/동북, 안방 동/동남, 부엌 서북/북
  const r = one({ heading: 20, cellMain: R, cellKitchen: TL });
  // R1 감×북(길), 감×동북(흉) → 다름. R2 감×진(길), 간×손(흉) → 다름. R3 감×건(흉), 간×감(흉) → 같음
  assert.deepEqual(statuses(r), ['undecided', 'undecided', 'luck_only']);
  assert.deepEqual(reasons(r), ['boundary', 'boundary', 'boundary']);
  assert.equal(r.verdicts[2].luck, '흉');
  assert.equal(r.verdicts[2].star, null);
  assert.equal(r.verdicts[2].score, null);
  assert.equal(r.totalScore, null);
});

test('360개 각도 전수: 경계각이면 점수도 별도 나오지 않는다', () => {
  for (let heading = 0; heading < 360; heading += 0.5) {
    const res = run({ heading });
    const r = res.reports[0];
    const shouldScore = C.boundaryDistance(heading) > 5;
    assert.equal(r.totalScore !== null, shouldScore, String(heading));
    if (!shouldScore) r.verdicts.forEach((v) => { assert.equal(v.star, null); assert.equal(v.score, null); });
  }
});

test('8방위 직접 선택은 경계각 검사를 건너뛰고 미확인 표시를 남긴다', () => {
  const res = run({ heading: 0, headingSource: 'manual' });
  assert.equal(res.heading.boundary, false);
  assert.equal(res.heading.unverified, true);
  assert.notEqual(res.reports[0].totalScore, null);
});

test('현관이 중궁이면 셋 다 판정 불가', () => {
  const r = one({ cellDoor: MID, doorWall: null });
  assert.deepEqual(statuses(r), ['undecided', 'undecided', 'undecided']);
  assert.deepEqual(reasons(r), ['door_center', 'door_center', 'door_center']);
  assert.ok(r.luckMap.every((m) => m.status === 'undecided'));
});

test('부엌만 중궁이면 부엌만 판정 불가', () => {
  assert.deepEqual(statuses(one({ cellKitchen: MID })), ['decided', 'decided', 'undecided']);
});

test('방향이나 위치를 모르면 판정 불가', () => {
  assert.deepEqual(reasons(one({ heading: null })), ['heading_missing', 'heading_missing', 'heading_missing']);
  assert.deepEqual(reasons(one({ cellDoor: 'unknown', doorWall: null })), ['door_unknown', 'door_unknown', 'door_unknown']);
  assert.deepEqual(reasons(one({ cellKitchen: 'unknown' })), [null, null, 'kitchen_unknown']);
});

test('입춘을 모를 때: 길흉이 다르면 판정 불가, 같으면 길흉만', () => {
  // 1990 남: 감(동) 또는 곤(서) → 북쪽 현관의 길흉이 갈린다
  const split = one({ ipchun: 'unknown' });
  assert.deepEqual(statuses(split), ['undecided', 'decided', 'decided']);
  assert.equal(split.verdicts[0].reason, 'ipchun');
  // 1988 남: 진(동) 또는 손(동) → 어느 쪽이든 북쪽 현관은 길
  const same = one({ birthYear: 1988, ipchun: 'unknown' });
  assert.equal(same.verdicts[0].status, 'luck_only');
  assert.equal(same.verdicts[0].luck, '길');
  assert.equal(same.totalScore, null);
});

console.log('나머지 규칙');

test('성별 둘 다 보기는 결과 두 개를 낸다', () => {
  const res = run({ sex: 'both' });
  assert.deepEqual(res.reports.map((r) => r.sex), ['male', 'female']);
  assert.deepEqual(res.reports.map((r) => r.verdicts[0].inputs.gua), ['감', '간']);
  assert.equal(res.reports[0].totalScore, 42);
});

test('모서리 현관은 문이 난 벽에 따라 방위가 달라진다', () => {
  const dir = (doorWall) => one({ heading: 0, cellDoor: TL, doorWall }).verdicts[0].inputs.door;
  assert.equal(dir('top'), '건(서북)');
  assert.equal(dir('left'), '간(동북)');
  assert.throws(() => run({ cellDoor: TL, doorWall: null }), /doorWall/);
});

test('형세: F5는 아니오가 충족, F4 아니오와 모름은 분모에서 빠진다', () => {
  const count = (shape) => { const s = C.judgeShape(shape); return [s.met, s.checked, s.undecided]; };
  assert.deepEqual(count({ f1: 'yes', f2: 'yes', f3: 'no', f4: 'no', f5: 'no' }), [3, 4, 0]);
  assert.deepEqual(count({ f1: 'yes', f2: 'unknown', f3: 'unknown', f4: 'yes', f5: 'yes' }), [2, 3, 2]);
  assert.deepEqual(count({}), [0, 0, 5]);
});

test('비보 B1의 세 경우와 부엌 처방 없음', () => {
  const pick = (r, id) => r.remedies.find((x) => x.id === id);
  // R1 길, R2 흉: 옮기면 안방도 길. 순서는 생기, 천의·연년, 복위
  const a = one({});
  assert.equal(pick(a, 'B1').effect, 'r2_good');
  assert.deepEqual(pick(a, 'B1').targets.map((t) => C.DIRS[t.dir].name), ['동남', '동', '남', '북']);
  assert.ok(pick(a, 'B2'));
  assert.equal(pick(a, 'R3').kind, 'none');
  // R1 흉, R2 길: 옮기면 안방 항목은 흉
  const b = one({ ipchun: 'before', cellMain: B });
  assert.deepEqual(b.verdicts.slice(0, 2).map((v) => v.luck), ['흉', '길']);
  assert.equal(pick(b, 'B1').effect, 'r2_bad');
  // R1 흉, R2 흉: 이미 본명괘 길방
  const c = one({ ipchun: 'before' });
  assert.equal(pick(c, 'B1').kind, 'keep');
  assert.equal(pick(c, 'B2'), undefined);
});

test('비보 B1의 효과 설명이 다시 계산한 결과와 같다', () => {
  // 처방대로 안방을 옮긴 집을 실제로 다시 계산해 본다.
  for (let y = 1980; y < 1989; y += 1) {
    for (let main = 0; main < 9; main += 1) {
      if (main === MID) continue;
      const b1 = one({ birthYear: y, cellMain: main }).remedies.find((x) => x.id === 'B1');
      if (!b1 || b1.kind !== 'action') continue;
      b1.cells.forEach((cell) => {
        const after = one({ birthYear: y, cellMain: cell }).verdicts[1].luck;
        assert.equal(after, b1.effect === 'r2_good' ? '길' : '흉');
      });
    }
  }
});

test('판정이 확정되지 않으면 구매를 막는다', () => {
  assert.deepEqual(C.purchaseBlocks(run({})), []);
  assert.deepEqual(C.purchaseBlocks(run({ cellMain: MID })), [{ reason: 'main_center', rules: ['R2'] }]);
  assert.deepEqual(C.purchaseBlocks(run({ cellDoor: MID, doorWall: null })), [{ reason: 'door_center', rules: ['R1', 'R2', 'R3'] }]);
  assert.equal(C.purchaseBlocks(run({ heading: 20 })).length, 1);
});

test('모든 판정에 출처가 있고, 확정되지 않은 판정에는 이유가 있다', () => {
  [{}, { heading: 20 }, { cellDoor: MID, doorWall: null }, { ipchun: 'unknown' }, { heading: null }].forEach((patch) => {
    one(patch).verdicts.forEach((v) => {
      assert.ok(v.source_ids.length > 0);
      if (v.status !== 'decided') assert.ok(v.reason);
    });
  });
});

test('같은 입력이면 같은 결과, 입력은 바꾸지 않는다', () => {
  const input = Object.freeze(Object.assign({}, base, { sex: 'both', shape: Object.freeze(Object.assign({}, base.shape)) }));
  assert.deepEqual(C.evaluate(input), C.evaluate(input));
});

test('잘못된 입력은 계산하지 않는다', () => {
  assert.throws(() => run({ heading: 360 }), /heading/);
  assert.throws(() => run({ birthYear: 1899 }), /birthYear/);
  assert.throws(() => run({ sex: null }), /sex/);
  assert.throws(() => run({ errorDeg: 11 }), /errorDeg/);
});

console.log('고친 결함');

test('현관 칸과 맞지 않는 벽은 받지 않는다', () => {
  assert.throws(() => run({ cellDoor: T, doorWall: 'left' }), /doorWall/);
  assert.throws(() => run({ cellDoor: TL, doorWall: 'bottom' }), /doorWall/);
  assert.throws(() => run({ cellDoor: MID, doorWall: 'toString' }), /doorWall/);
  assert.equal(run({ cellDoor: T, doorWall: null }).doorWall, 'top');
});

test('직접 선택은 8방위 각도만 받는다 (경계각 검사를 피하는 길을 막는다)', () => {
  assert.throws(() => run({ heading: 20, headingSource: 'manual' }), /heading/);
  C.DIRS.forEach((d, i) => assert.doesNotThrow(() => run({ heading: i * 45, headingSource: 'manual' })));
});

test('모르는 형세 답을 아니오로 읽지 않는다', () => {
  assert.throws(() => run({ shape: { f1: 'maybe' } }), /shape\.f1/);
  assert.doesNotThrow(() => run({ shape: null }));
  assert.doesNotThrow(() => run({ shape: { f1: 'yes' } }));
});

test('경계각이면 양쪽 방위가 항상 서로 다르고 이웃이다', () => {
  assert.deepEqual(C.boundaryNeighbors(17.5), [0, 1]);
  assert.deepEqual(C.boundaryNeighbors(27.5), [0, 1]); // 예전에는 "동북쪽과 동북쪽 사이"로 나왔다
  assert.deepEqual(C.boundaryNeighbors(340), [7, 0]);
  let checked = 0;
  for (let h = 0; h < 360; h += 0.5) {
    if (!C.isBoundary(h, 5)) continue;
    const [a, b] = C.boundaryNeighbors(h);
    assert.equal((a + 1) % 8, b, String(h));
    assert.ok([a, b].includes(Math.round(h / 45) % 8), String(h));
    checked += 1;
  }
  assert.ok(checked > 100);
});

test('나침반 세 값 합치기: 0도를 넘어가도 평균이 맞고, 흩어지면 쓰지 않는다', () => {
  const pick = (list) => { const r = C.combineReadings(list); return [r.heading, r.error, r.steady]; };
  assert.deepEqual(pick([359, 1, 0]), [0, 5, true]);
  assert.deepEqual(pick([350, 353, 356]), [353, 5, true]);
  assert.deepEqual(pick([0, 8, 16]), [8, 8, true]); // 가장 먼 값이 5도를 넘으면 그 각도를 오차로 쓴다
  assert.equal(C.combineReadings([359.97, 359.98, 359.99]).heading, 0); // 360이 나오지 않는다
  assert.equal(C.combineReadings([0, 0, 40]).steady, false);
  assert.equal(C.combineReadings([0, 120, 240]).steady, false);
  assert.throws(() => C.combineReadings([]), /측정값/);
  assert.throws(() => C.combineReadings([1, NaN, 3]), /측정값/);
});

test('잰 오차가 크면 경계각 범위도 넓어진다', () => {
  assert.equal(run({ heading: 15 }).heading.boundary, false);
  assert.equal(run({ heading: 15, errorDeg: 8 }).heading.boundary, true);
});

test('점수 계산표가 종합 점수와 같은 값에서 나온다', () => {
  const s = C.scoreParts(one({}).verdicts);
  assert.deepEqual(s.parts.map((p) => p.points), [240, 0, 10]);
  assert.deepEqual([s.sum, s.weights, s.total], [250, 6, 42]);
  const none = C.scoreParts(one({ cellMain: MID }).verdicts);
  assert.deepEqual([none.parts[1].points, none.sum, none.total], [null, null, null]);
});

console.log('2차 재검증');

test('d가 정확히 e여도 현관 후보가 경계 양쪽으로 갈린다', () => {
  // 예전에는 27.5도의 두 후보(22.5, 32.5)가 모두 동북으로 반올림돼 "흉"으로 단정했다. 17.5도와 결과가 달랐다.
  [17.5, 22.5, 27.5].forEach((heading) => {
    const r = one({ heading });
    assert.deepEqual(r.verdicts[0].detail.door.dirs, [0, 1], String(heading));
    assert.equal(r.verdicts[0].inputs.door, '감(북) 또는 간(동북)', String(heading));
    assert.deepEqual(statuses(r), ['undecided', 'undecided', 'luck_only'], String(heading));
  });
});

test('잰 오차 5.0~10.0도 전수: 경계에서 딱 e만큼 떨어진 각도도 두 방위로 계산한다', () => {
  let checked = 0;
  for (let e = 50; e <= 100; e += 1) {
    for (let k = 0; k < 8; k += 1) {
      [-e, e].forEach((gap) => {
        const heading = (225 + 450 * k + gap) / 10; // 0.1도 단위 소수라 뺄셈 오차가 생긴다
        const res = run({ heading, errorDeg: e / 10 });
        assert.equal(res.heading.boundary, true, `${heading} ±${e / 10}`);
        assert.deepEqual(res.reports[0].verdicts[0].detail.door.dirs, [k, (k + 1) % 8], `${heading} ±${e / 10}`);
        checked += 1;
      });
    }
  }
  assert.equal(checked, 816);
});

test('0도와 360도 둘레에서 방위가 튀지 않는다', () => {
  const north = one({ heading: 0 });
  [0.1, 359.9, 352, 8].forEach((heading) => assert.deepEqual(stars(one({ heading })), stars(north), String(heading)));
  assert.equal(C.combineReadings([359.9, 0, 0.1]).heading, 0);
  assert.throws(() => run({ heading: 360 }), /heading/);
  assert.throws(() => run({ heading: -0.1 }), /heading/);
});

test('중궁이 겹치면 고칠 수 있는 것부터 이유로 낸다', () => {
  const both = run({ cellMain: MID, cellKitchen: MID });
  assert.deepEqual(reasons(both.reports[0]), [null, 'main_center', 'kitchen_center']);
  assert.equal(both.reports[0].totalScore, null);
  assert.equal(C.purchaseBlocks(both).length, 2);
  const all = { cellDoor: MID, cellMain: MID, cellKitchen: MID, doorWall: null };
  assert.deepEqual(reasons(one(all)), ['door_center', 'door_center', 'door_center']);
  assert.deepEqual(reasons(one(Object.assign({ heading: null }, all))), ['heading_missing', 'heading_missing', 'heading_missing']);
});

test('입춘 모름 + 성별 둘 다: 모든 현관 칸과 각도에서 점수가 새지 않고 이유가 맞다', () => {
  let checked = 0;
  for (let birthYear = 1980; birthYear < 1989; birthYear += 1) {
    for (let heading = 0; heading < 360; heading += 7.5) {
      [0, 1, 2, 3, 4, 5, 6, 7, 8, 'unknown'].forEach((cellDoor) => {
        const doorWall = C.CORNER_WALLS[cellDoor] ? C.CORNER_WALLS[cellDoor][0] : null;
        const res = run({ birthYear, heading, cellDoor, doorWall, sex: 'both', ipchun: 'unknown' });
        const want = cellDoor === MID ? 'door_center' : cellDoor === 'unknown' ? 'door_unknown'
          : res.heading.boundary ? 'boundary_and_ipchun' : 'ipchun';
        assert.deepEqual(res.reports.map((r) => r.sex), ['male', 'female']);
        res.reports.forEach((r) => {
          const r1 = r.verdicts[0];
          assert.notEqual(r1.status, 'decided');
          assert.deepEqual([r1.star, r1.score, r1.reason, r.totalScore], [null, null, want, null]);
        });
        assert.deepEqual(res.reports[0].verdicts.slice(1), res.reports[1].verdicts.slice(1)); // 안방과 부엌은 사람과 상관없다
        assert.ok(C.purchaseBlocks(res).length > 0);
        checked += 1;
      });
    }
  }
  assert.equal(checked, 4320);
});

test('형세 답 243가지: 충족, 어긋남, 해당 없음, 모름을 더하면 늘 5개이고 방위 점수는 그대로다', () => {
  const answers = ['yes', 'no', 'unknown'];
  for (let n = 0; n < 243; n += 1) {
    const shape = {};
    C.SHAPE_IDS.forEach((id, i) => { shape[id] = answers[Math.floor(n / 3 ** i) % 3]; });
    const s = C.judgeShape(shape);
    assert.equal(s.checked + s.na + s.undecided, 5);
    assert.ok(s.met <= s.checked);
    assert.equal(one({ shape }).totalScore, 42);
  }
  const only = C.judgeShape({ f4: 'no' });
  assert.deepEqual([only.checked, only.na, only.undecided], [0, 1, 4]);
});

console.log(`\n${passed}개 통과, ${failed}개 실패`);
process.exitCode = failed ? 1 : 0;
