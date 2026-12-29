/*
 * 풍수 집평가 계산 코어
 *
 * - 순수 함수만 둔다. DOM, 저장소, 시계, 난수, 네트워크, AI를 쓰지 않는다. 같은 입력이면 같은 결과다.
 * - 화면 문장은 여기서 만들지 않는다. 문장은 templates.js가 이 결과를 보고 만든다.
 * - 절 번호는 docs/PRD.md 기준이다.
 *
 * 가정 교체 지점 (한 곳씩)
 *   D2 동·서사택 기준  → houseGroup()
 *   D3 부엌 판정 기준  → kitchenStar()
 *   D4 본명괘 연도 경계 → effectiveYear()
 *   (잠금 범위와 가격은 app.js의 PAYWALL)
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.FengshuiCalc = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // ── 표 ────────────────────────────────────────────────────────────────

  // 방위 번호 0~7. lines는 괘의 세 줄(효)이고 순서는 아래, 가운데, 위다. (5.3, 5.5, 5.6)
  const DIRS = [
    { name: '북', gua: '감', group: '동', lines: [0, 1, 0] },
    { name: '동북', gua: '간', group: '서', lines: [0, 0, 1] },
    { name: '동', gua: '진', group: '동', lines: [1, 0, 0] },
    { name: '동남', gua: '손', group: '동', lines: [0, 1, 1] },
    { name: '남', gua: '리', group: '동', lines: [1, 0, 1] },
    { name: '서남', gua: '곤', group: '서', lines: [0, 0, 0] },
    { name: '서', gua: '태', group: '서', lines: [1, 1, 0] },
    { name: '서북', gua: '건', group: '서', lines: [1, 1, 1] }
  ];

  // 별 점수는 원전에 없고 서비스가 정한 값이다. (5.8)
  const STARS = {
    생기: { luck: '길', score: 100 },
    천의: { luck: '길', score: 90 },
    연년: { luck: '길', score: 90 },
    복위: { luck: '길', score: 80 },
    화해: { luck: '흉', score: 30 },
    육살: { luck: '흉', score: 20 },
    오귀: { luck: '흉', score: 10 },
    절명: { luck: '흉', score: 0 }
  };

  // 다른 줄의 조합 → 별. 키는 아래·가운데·위 순서로 다르면 1. (5.6)
  const STAR_BY_DIFF = {
    '000': '복위', '100': '화해', '001': '생기', '010': '절명',
    '110': '천의', '011': '오귀', '111': '연년', '101': '육살'
  };

  // 3x3 격자. 왼쪽 위가 0, 가운데(중궁)가 4. (5.3)
  const CELL_ANGLE = [315, 0, 45, 270, null, 90, 225, 180, 135];
  const CENTER = 4;
  const WALL_ANGLE = { top: 0, right: 90, bottom: 180, left: 270 };
  const EDGE_WALL = { 1: 'top', 3: 'left', 5: 'right', 7: 'bottom' };
  const CORNER_WALLS = { 0: ['top', 'left'], 2: ['top', 'right'], 6: ['bottom', 'left'], 8: ['bottom', 'right'] };

  // 본명괘 수 → 방위 번호. 5는 성별에 따라 2나 8로 바뀌므로 표에 없다. (5.4)
  const GUA_NUMBER_TO_DIR = { 1: 0, 2: 5, 3: 2, 4: 3, 6: 7, 7: 6, 8: 1, 9: 4 };

  const DEFAULT_ERROR_DEG = 5; // 측정 오차 기본값 (D11)
  const MAX_ERROR_DEG = 10; // 이보다 크면 다시 재야 한다 (5.2)
  const YEAR_MIN = 1900;
  const YEAR_MAX = 2099; // 본명괘 식을 검증한 범위

  // 가중치 3:2:1과 항목별 출처. (5.7, 5.8)
  const RULES = {
    R1: { weight: 3, source_ids: ['S8', 'S9', 'S10'], source_level: '2차' },
    R2: { weight: 2, source_ids: ['S6', 'S9'], source_level: '2차' },
    R3: { weight: 1, source_ids: ['S6', 'S9'], source_level: '2차' }
  };

  const SHAPE_RULES = {
    f1: { source_ids: ['S1', 'S4'], source_level: '원문' },
    f2: { source_ids: ['S1', 'S4'], source_level: '원문' },
    f3: { source_ids: ['S3'], source_level: '원문' },
    f4: { source_ids: ['S1'], source_level: '원문' },
    f5: { source_ids: ['S5'], source_level: '원문' }
  };
  const SHAPE_IDS = Object.keys(SHAPE_RULES);

  const mod = (x, n) => ((x % n) + n) % n;
  const unique = (list) => list.filter((x, i) => list.indexOf(x) === i);

  // ── 가정 교체 지점 ─────────────────────────────────────────────────────

  /**
   * [가정 D2] 집의 동·서사택을 무엇으로 정하나: 현관 칸의 방위.
   * 집의 좌(坐) 기준으로 바꾸려면 여기에 좌의 방위 번호를 넘긴다.
   * 그때는 R1도 "본명괘와 좌"로 바뀌므로 PRD 15.1의 D2를 함께 확인한다.
   */
  function houseGroup(doorDir) {
    return DIRS[doorDir].group;
  }

  /**
   * [가정 D3] 부엌을 어느 기준으로 보나: 양택삼요 배합(현관과 같은 무리면 길).
   * 좌흉향길 기준으로 바꾸려면 이 함수만 고친다. 화구가 향하는 방향 입력이 추가로 필요하다.
   */
  function kitchenStar(doorDir, kitchenDir) {
    return star(doorDir, kitchenDir);
  }

  /**
   * [가정 D4] 본명괘의 연도 경계: 입춘.
   * 계산에 쓸 연도 후보를 배열로 돌려준다. 입춘 전후를 모르면 후보가 둘이다.
   * ipchun은 ipchun.js가 입춘 시각표로 정한 값이다. 표에 없는 해에는 사용자의 답이 들어온다.
   */
  function effectiveYear(birthYear, ipchun) {
    if (ipchun === 'before') return [birthYear - 1];
    if (ipchun === 'unknown') return [birthYear, birthYear - 1];
    return [birthYear];
  }

  // ── 기본 계산 ──────────────────────────────────────────────────────────

  /** S(기준, 대상). 두 괘의 다른 줄로 별을 정한다. (5.6) */
  function star(baseDir, targetDir) {
    const a = DIRS[baseDir].lines;
    const b = DIRS[targetDir].lines;
    return STAR_BY_DIFF[a.map((line, i) => (line === b[i] ? '0' : '1')).join('')];
  }

  /** 격자 칸의 방위 번호. 중궁은 방위가 없어 null이다. (5.3) */
  function cellDirection(heading, cell, doorWall) {
    if (CELL_ANGLE[cell] === null) return null;
    const theta = mod(heading + CELL_ANGLE[cell] - WALL_ANGLE[doorWall], 360);
    return Math.round(theta / 45) % 8;
  }

  /** 가장 가까운 방위 경계까지의 각도 d. (5.2) */
  function boundaryDistance(heading) {
    return 22.5 - Math.abs(mod(heading + 22.5, 45) - 22.5);
  }

  /** 경계각인가. d ≤ e. 소수 계산에서 생기는 아주 작은 차이로 경계각을 놓치지 않게 여유를 둔다. (5.2) */
  function isBoundary(heading, error) {
    return boundaryDistance(heading) <= error + 1e-9;
  }

  /**
   * 가장 가까운 경계의 양쪽 방위 번호. 순서는 H−e 쪽, H+e 쪽이다.
   * d가 정확히 e이면 H−e나 H+e가 경계에 딱 걸린다. 그 각도를 반올림하면 두 후보가 같은 방위가 되므로
   * 각도를 다시 반올림하지 않고 경계의 양쪽을 바로 고른다. e는 10도까지라 다른 경계를 넘지 않는다.
   */
  function boundaryNeighbors(heading) {
    const k = Math.round((heading - 22.5) / 45);
    return [mod(k, 8), mod(k + 1, 8)];
  }

  /**
   * 나침반으로 잰 값을 하나로 합친다. (5.2)
   * 359도와 1도의 평균이 0도가 되도록 sin과 cos로 평균을 낸다. 각도는 0.1도 단위로 맞춘다.
   * steady가 false면 값이 너무 흩어져 쓸 수 없다. 다시 재야 한다.
   */
  function combineReadings(readings) {
    if (!readings.length || !readings.every(Number.isFinite)) throw new RangeError('계산할 수 없는 측정값');
    const rad = Math.PI / 180;
    const sum = (fn) => readings.reduce((acc, r) => acc + fn(r * rad), 0);
    const mean = mod(Math.atan2(sum(Math.sin), sum(Math.cos)) / rad, 360);
    const heading = mod(Math.round(mean * 10) / 10, 360);
    const spread = Math.max(...readings.map((r) => Math.abs(mod(r - heading + 180, 360) - 180)));
    const error = Math.max(DEFAULT_ERROR_DEG, Math.ceil(spread * 10 - 1e-6) / 10);
    return { heading, spread, error, steady: error <= MAX_ERROR_DEG };
  }

  /** 본명괘 수 1~9. 5는 남자 2, 여자 8로 바꾼 값이다. (5.4) */
  function guaNumber(year, sex) {
    const r = mod(year, 9);
    const n = sex === 'male' ? mod(10 - r, 9) + 1 : mod(r + 3, 9) + 1;
    if (n !== 5) return n;
    return sex === 'male' ? 2 : 8;
  }

  /** 본명괘를 방위 번호로 돌려준다. */
  function guaDirection(year, sex) {
    return GUA_NUMBER_TO_DIR[guaNumber(year, sex)];
  }

  /** 문이 난 벽. 변의 가운데 칸은 저절로 정해지고 모서리 칸은 사용자가 고른다. */
  function resolveDoorWall(cellDoor, doorWall) {
    return doorWall || EDGE_WALL[cellDoor] || null;
  }

  // ── 입력 확인 ──────────────────────────────────────────────────────────

  /** 계산할 수 없는 입력의 이름 목록. 비어 있으면 계산할 수 있다. */
  function validateHouse(input) {
    const bad = [];
    const isCell = (c) => c === 'unknown' || (Number.isInteger(c) && c >= 0 && c <= 8);
    const e = input.errorDeg === undefined ? DEFAULT_ERROR_DEG : input.errorDeg;

    if (input.heading !== null) {
      if (!Number.isFinite(input.heading) || input.heading < 0 || input.heading >= 360) bad.push('heading');
      // 직접 선택은 경계각 검사를 건너뛴다. 그래서 8방위의 한가운데 각도만 받는다.
      else if (input.headingSource === 'manual' && input.heading % 45 !== 0) bad.push('heading');
      if (!['compass', 'map', 'manual'].includes(input.headingSource)) bad.push('headingSource');
    }
    if (!Number.isFinite(e) || e < 0 || e > MAX_ERROR_DEG) bad.push('errorDeg');
    ['cellDoor', 'cellMain', 'cellKitchen'].forEach((k) => { if (!isCell(input[k])) bad.push(k); });
    // 문은 그 칸이 닿은 벽에만 날 수 있다. 어긋난 벽을 받으면 격자 전체가 다른 방향으로 돈다.
    const at = Number.isInteger(input.cellDoor) ? input.cellDoor : CENTER;
    const doorWalls = CORNER_WALLS[at] || (EDGE_WALL[at] ? [EDGE_WALL[at]] : null);
    if (doorWalls) {
      if (input.doorWall ? !doorWalls.includes(input.doorWall) : doorWalls.length > 1) bad.push('doorWall');
    } else if (input.doorWall && !Object.keys(WALL_ANGLE).includes(input.doorWall)) bad.push('doorWall');
    // 모르는 답을 "아니오"로 읽지 않는다.
    SHAPE_IDS.forEach((id) => {
      if (input.shape && ![undefined, 'yes', 'no', 'unknown'].includes(input.shape[id])) bad.push('shape.' + id);
    });
    return bad;
  }

  function validateInput(input) {
    const bad = validateHouse(input);
    if (!Number.isInteger(input.birthYear) || input.birthYear < YEAR_MIN || input.birthYear > YEAR_MAX) bad.push('birthYear');
    if (![null, undefined, 'before', 'after', 'unknown'].includes(input.ipchun)) bad.push('ipchun');
    if (!['male', 'female', 'both'].includes(input.sex)) bad.push('sex');
    return bad;
  }

  // ── 판정 ──────────────────────────────────────────────────────────────

  /** 현관 방향을 확정한다. 경계각이면 후보가 둘이다. (5.2) */
  function readHeading(input) {
    const error = input.errorDeg === undefined ? DEFAULT_ERROR_DEG : input.errorDeg;
    if (input.heading === null) {
      return { value: null, source: null, error, distance: null, boundary: false, unverified: false, candidates: [], facings: [] };
    }
    const value = input.heading;
    const distance = boundaryDistance(value);
    const manual = input.headingSource === 'manual';
    const boundary = !manual && isBoundary(value, error);
    return {
      value,
      source: input.headingSource,
      error: manual ? null : error,
      distance,
      boundary,
      unverified: manual, // 화면에 "방향 직접 선택, 오차 확인 안 됨"을 띄운다
      candidates: boundary ? [mod(value - error, 360), mod(value + error, 360)] : [value],
      facings: boundary ? boundaryNeighbors(value) : [Math.round(value / 45) % 8] // 문이 바라보는 방위 번호
    };
  }

  /**
   * 현관·안방·부엌 한 곳의 방위 후보.
   * state: ok | no_heading | unknown | center | no_door(현관이 정해지지 않아 격자를 돌릴 수 없음)
   */
  function locate(cell, heading, doorWall) {
    let state = 'ok';
    if (!heading.facings.length) state = 'no_heading';
    else if (cell === 'unknown') state = 'unknown';
    else if (cell === CENTER) state = 'center';
    else if (!doorWall) state = 'no_door';
    return { state, dirs: state === 'ok' ? heading.facings.map((f) => cellDirection(f * 45, cell, doorWall)) : [] };
  }

  /** 후보별 별을 판정 하나로 합친다. 후보가 여럿이면 별 이름과 점수를 내지 않는다. (5.2, 5.9) */
  function settle(stars) {
    if (stars.length === 1) {
      return { status: 'decided', star: stars[0], luck: STARS[stars[0]].luck, score: STARS[stars[0]].score };
    }
    const lucks = unique(stars.map((s) => STARS[s].luck));
    if (lucks.length === 1) return { status: 'luck_only', star: null, luck: lucks[0], score: null };
    return { status: 'undecided', star: null, luck: null, score: null };
  }

  /** 자리가 정해지지 않아 계산할 수 없는 이유. 현관을 먼저 본다. */
  function placeProblem(slots) {
    for (const [name, place] of slots) {
      if (place.state === 'no_heading') return 'heading_missing';
      if (place.state === 'unknown') return name + '_unknown';
      if (place.state === 'center') return name + '_center';
    }
    return null;
  }

  const UNDECIDED = { status: 'undecided', star: null, luck: null, score: null };

  /** 판정 기록 하나. (5.13) */
  function makeVerdict(ruleId, stars, reason, inputs, detail) {
    const settled = stars.length ? settle(stars) : UNDECIDED;
    const rule = RULES[ruleId];
    return Object.assign({ rule_id: ruleId }, settled, {
      inputs,
      detail, // 문장을 만들 때 쓰는 방위 번호 후보
      weight: rule.weight,
      source_ids: rule.source_ids.slice(),
      source_level: rule.source_level,
      reason: settled.status === 'decided' ? null : reason
    });
  }

  const dirLabel = (d) => DIRS[d].gua + '(' + DIRS[d].name + ')';
  function placeLabel(place) {
    if (place.state === 'center') return '중궁';
    if (place.state !== 'ok') return '모름';
    return unique(place.dirs).map(dirLabel).join(' 또는 ');
  }

  /** 형세 5문항. 점수로 바꾸지 않고 확인한 수와 충족한 수만 센다. (5.10) */
  function judgeShape(shape) {
    const items = SHAPE_IDS.map((id) => {
      const answer = (shape && shape[id]) || 'unknown';
      let state;
      if (answer === 'unknown') state = 'undecided';
      else if (id === 'f4' && answer === 'no') state = 'na';
      else if (id === 'f5') state = answer === 'no' ? 'met' : 'unmet';
      else state = answer === 'yes' ? 'met' : 'unmet';
      return Object.assign({ id, answer, state }, SHAPE_RULES[id]);
    });
    const count = (s) => items.filter((i) => i.state === s).length;
    return { items, met: count('met'), checked: count('met') + count('unmet'), na: count('na'), undecided: count('undecided') };
  }

  /** 본명괘 기준 길흉 지도. 격자 8칸에 별을 붙인다. */
  function buildLuckMap(guas, heading, doorWall) {
    return CELL_ANGLE.map((angle, cell) => cell).filter((cell) => cell !== CENTER).map((cell) => {
      const place = locate(cell, heading, doorWall);
      const stars = [];
      place.dirs.forEach((d) => guas.forEach((g) => stars.push(star(g, d))));
      return Object.assign({ cell, dirs: unique(place.dirs) }, stars.length ? settle(stars) : UNDECIDED);
    });
  }

  // 비보 규칙은 Node에서만 불러온다. 무료 판정에는 처방 데이터도 넣지 않는다.
  const buildRemedies = typeof module === 'object' && module.exports
    ? require('../../server/remedies')({ DIRS, STARS, star }) : null;

  /**
   * 종합 점수와 그 계산 과정. 세 항목이 모두 판정됐을 때만 sum과 total을 낸다. (5.8)
   * 화면의 점수 계산표도 이 값을 그대로 쓴다. 화면에서 따로 계산하지 않는다.
   */
  function scoreParts(verdicts) {
    const parts = verdicts.map((v) => ({
      rule_id: v.rule_id, luck: v.luck, score: v.score, weight: v.weight,
      points: v.status === 'decided' ? v.score * v.weight : null
    }));
    const weights = parts.reduce((acc, p) => acc + p.weight, 0);
    if (!verdicts.every((v) => v.status === 'decided')) return { parts, weights, sum: null, total: null };
    const sum = parts.reduce((acc, p) => acc + p.points, 0);
    return { parts, weights, sum, total: Math.round(sum / weights) };
  }

  /**
   * 집 하나를 평가한다.
   * 성별이 both면 reports에 남자, 여자 순서로 두 개가 들어간다.
   */
  function evaluate(input) {
    const bad = validateInput(input);
    if (bad.length) throw new RangeError('계산할 수 없는 입력: ' + bad.join(', '));

    const years = effectiveYear(input.birthYear, input.ipchun);
    const sexes = input.sex === 'both' ? ['male', 'female'] : [input.sex];
    return evaluateHouse(input, sexes.map((sex) => ({
      sex, years, guas: years.map((y) => guaDirection(y, sex))
    })));
  }

  // 주문에는 생년과 성별을 보내지 않는다. 확정된 본명괘 하나로 같은 코어를 실행한다.
  function evaluateGua(input, gua) {
    if (!Number.isInteger(gua) || !DIRS[gua] || validateHouse(input).length) {
      throw new RangeError('집이나 본명괘를 확인해 주세요.');
    }
    return evaluateHouse(input, [{ years: [], guas: [gua] }]);
  }

  function evaluateHouse(input, people) {
    const heading = readHeading(input);
    const doorOnGrid = input.cellDoor !== 'unknown' && input.cellDoor !== CENTER;
    const doorWall = doorOnGrid ? resolveDoorWall(input.cellDoor, input.doorWall) : null;
    const door = locate(input.cellDoor, heading, doorWall);
    const main = locate(input.cellMain, heading, doorWall);
    const kitchen = locate(input.cellKitchen, heading, doorWall);

    const shape = judgeShape(input.shape);
    const groups = unique(door.dirs.map(houseGroup));
    const house = { group: groups.length === 1 ? groups[0] : null, basis: '현관' };

    // R2와 R3은 사람과 상관없이 정해진다.
    const pairVerdict = (ruleId, name, place, judge) => {
      const problem = placeProblem([['door', door], [name, place]]);
      const stars = problem ? [] : door.dirs.map((d, i) => judge(d, place.dirs[i]));
      return makeVerdict(ruleId, stars, problem || 'boundary',
        { door: placeLabel(door), [name]: placeLabel(place), heading: heading.value, error: heading.error },
        { door, [name]: place });
    };
    const r2 = pairVerdict('R2', 'main', main, star);
    const r3 = pairVerdict('R3', 'kitchen', kitchen, kitchenStar);

    const reports = people.map(({ sex, years, guas }) => {
      const problem = placeProblem([['door', door]]);
      const stars = [];
      door.dirs.forEach((d) => guas.forEach((g) => stars.push(star(g, d))));
      let why = 'boundary';
      if (guas.length > 1) why = heading.boundary ? 'boundary_and_ipchun' : 'ipchun';
      const r1 = makeVerdict('R1', stars, problem || why,
        { gua: guas.map((g) => DIRS[g].gua).join(' 또는 '), door: placeLabel(door), heading: heading.value, error: heading.error },
        { guas, door });

      const verdicts = [r1, r2, r3];
      const luckMap = buildLuckMap(guas, heading, doorWall);
      const personGroups = unique(guas.map((g) => DIRS[g].group));
      return {
        sex,
        personGua: { years, guas, group: personGroups.length === 1 ? personGroups[0] : null },
        houseGroup: house,
        verdicts,
        totalScore: scoreParts(verdicts).total,
        goodCount: verdicts.filter((v) => v.luck === '길').length,
        luckMap,
        shapeSummary: shape,
        remedies: buildRemedies ? buildRemedies(r1, r2, r3, guas, luckMap, input.cellMain, shape) : []
      };
    });

    return { heading, doorWall, houseGroup: house, shape, irregularShape: !!input.irregularShape, reports };
  }

  /**
   * 구매를 막아야 하는 이유. 비어 있으면 살 수 있다. (7.2)
   * 판정 불가뿐 아니라 "길흉만" 나온 항목도 막는다. 방향이나 본명괘가 확정되지 않은 상태이고,
   * PRD가 "방향이 불확실한 집의 배치안을 팔지 않는다"고 정했기 때문이다.
   */
  function purchaseBlocks(result) {
    const blocks = [];
    result.reports.forEach((report) => report.verdicts.forEach((v) => {
      if (v.status === 'decided') return;
      const found = blocks.find((b) => b.reason === v.reason);
      if (!found) blocks.push({ reason: v.reason, rules: [v.rule_id] });
      else if (!found.rules.includes(v.rule_id)) found.rules.push(v.rule_id);
    }));
    return blocks;
  }

  return {
    DIRS, STARS, RULES, SHAPE_IDS, CENTER, CORNER_WALLS, DEFAULT_ERROR_DEG, MAX_ERROR_DEG, YEAR_MIN, YEAR_MAX,
    houseGroup, kitchenStar, effectiveYear,
    star, cellDirection, boundaryDistance, isBoundary, boundaryNeighbors, combineReadings,
    guaNumber, guaDirection, resolveDoorWall,
    validateInput, judgeShape, scoreParts, evaluate, evaluateGua, purchaseBlocks
  };
});
