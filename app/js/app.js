/*
 * 풍수 집평가 화면 흐름
 *
 * 시작 → 입력 3단계와 선택 문항 → 결과 미리보기 → 상품 → 추가 입력 → 주문 내역에서 결제와 리포트 확인
 * 예시 집은 #/example 아래에 따로 둔다. 사용자의 입력과 저장값을 건드리지 않는다.
 *
 * 구조: act()가 상태를 바꾸고, view()가 상태를 HTML 문자열로 바꾼다.
 * 둘 다 DOM을 쓰지 않아서 Node로 시험할 수 있다. DOM은 boot()만 만진다.
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./calc.js'), require('./templates.js'), require('./compass.js'), require('./ipchun.js'), require('../../server/offline-demo'));
  else root.FengshuiApp = factory(root.FengshuiCalc, root.FengshuiTemplates, root.FengshuiCompass, root.FengshuiIpchun);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Calc, T, Compass, Ipchun, offline) {
  'use strict';

  /**
   * [가정 교체 지점] 잠금 범위와 가격.
   * - 브라우저에서는 공개 범위를 표시하고 서버에서는 판매 여부와 가격을 결정한다.
   * - 근거와 비보 원문은 서버에만 있다. 공개 정책을 바꿀 때는 응답 범위도 검토한다.
   */
  const PAYWALL = {
    enabled: true,
    locked: { evidence: true, remedies: true },
    products: [
      { id: 'layout', price: 9900 },
      { id: 'compare', price: 19900 }
    ]
  };

  const STEPS = ['heading', 'plan', 'birth', 'shape'];
  const REQUIRED_STEPS = 3; // 형세(shape)는 건너뛸 수 있어서 단계 수에 넣지 않는다
  const RESULTS = ['preview', 'products', 'pay', 'report'];
  const SCREENS = ['start', ...STEPS, ...RESULTS];
  const PLACES = [
    { key: 'cellDoor', name: '현관', mark: 'door', hint: '현관문 문짝의 한가운데를 찍어 주세요.' },
    { key: 'cellMain', name: '안방', mark: 'main', hint: '안방의 한가운데를 찍어 주세요. 원룸이면 잠자리를 찍어 주세요.' },
    { key: 'cellKitchen', name: '부엌', mark: 'kitchen', hint: '가스레인지나 인덕션이 놓인 자리를 찍어 주세요.' }
  ];
  const WALL_NAME = { top: '위쪽 벽', right: '오른쪽 벽', bottom: '아래쪽 벽', left: '왼쪽 벽' };
  const MIN_AGE = 14; // PRD 9.2
  const READINGS = 3; // 나침반은 세 번 잰다 (PRD FR-03)
  const MAX_RETRIES = 2; // 다시 재기는 두 번까지 (PRD 5.2)
  const REPEAT_LIMIT = 5; // 하루에 같은 집을 이만큼 재면 유료 안내를 숨긴다 (PRD 10.2)

  // ── 상태 ──────────────────────────────────────────────────────────────

  function newDraft() {
    return {
      headingSource: 'manual', heading: null, headingError: null, headingUnknown: false,
      cellDoor: null, cellMain: null, cellKitchen: null, doorWall: null, irregularShape: false,
      birthYear: null, bornEarly: null, ipchun: null, sex: null,
      shape: { f1: 'unknown', f2: 'unknown', f3: 'unknown', f4: 'unknown', f5: 'unknown' }
    };
  }

  /** 예시 집. PRD 5.12 예 1과 같은 집이다. 형세 답만 네 가지 상태가 다 나오게 골랐다. */
  const EXAMPLE = Object.freeze(Object.assign(newDraft(), {
    headingSource: 'compass', heading: 352,
    cellDoor: 1, cellMain: 6, cellKitchen: 2,
    birthYear: 1990, bornEarly: 'no', sex: 'male',
    shape: Object.freeze({ f1: 'yes', f2: 'no', f3: 'unknown', f4: 'no', f5: 'no' })
  }));

  /** 저장소에서 읽은 값은 아는 값만 골라 쓰고, 서로 어긋나는 값은 버린다. */
  function cleanDraft(raw) {
    const d = newDraft();
    if (!raw || typeof raw !== 'object') return d;
    const pick = (key, allowed) => { if (allowed.includes(raw[key])) d[key] = raw[key]; };
    pick('headingSource', ['compass', 'map', 'manual']);
    pick('headingUnknown', [true, false]);
    if (!d.headingUnknown && Number.isFinite(raw.heading) && raw.heading >= 0 && raw.heading < 360) d.heading = raw.heading;
    // 직접 선택은 8방위 각도만 있다. 다른 값이면 경계각 검사를 피한 값이므로 버린다.
    if (d.headingSource === 'manual' && d.heading !== null && d.heading % 45 !== 0) d.heading = null;
    if (d.headingSource === 'compass' && d.heading !== null && Number.isFinite(raw.headingError) &&
      raw.headingError >= Calc.DEFAULT_ERROR_DEG && raw.headingError <= Calc.MAX_ERROR_DEG) d.headingError = raw.headingError;
    PLACES.forEach((p) => pick(p.key, [0, 1, 2, 3, 4, 5, 6, 7, 8, 'unknown']));
    pick('doorWall', Calc.CORNER_WALLS[d.cellDoor] || []);
    pick('irregularShape', [true, false]);
    if (Number.isInteger(raw.birthYear) && raw.birthYear >= Calc.YEAR_MIN && raw.birthYear <= Calc.YEAR_MAX) d.birthYear = raw.birthYear;
    pick('bornEarly', ['yes', 'no']);
    if (d.bornEarly === 'yes') pick('ipchun', ['before', 'after', 'unknown']);
    pick('sex', ['male', 'female', 'both']);
    Calc.SHAPE_IDS.forEach((id) => {
      if (raw.shape && ['yes', 'no', 'unknown'].includes(raw.shape[id])) d.shape[id] = raw.shape[id];
    });
    return d;
  }

  const newSensor = (status) => ({ status: status || 'off', readings: [], misses: 0, before: null });

  /** 저장된 측정 횟수. 오늘 것이 아니거나 모양이 다르면 버리고 새로 센다. */
  function cleanTries(raw, today) {
    const tries = { day: today, counts: {} };
    if (!raw || raw.day !== today || !raw.counts || typeof raw.counts !== 'object') return tries;
    Object.keys(raw.counts).forEach((key) => {
      const n = raw.counts[key];
      if (/^[0-9a-f]{8}$/.test(key) && Number.isInteger(n) && n > 0) tries.counts[key] = n;
    });
    return tries;
  }

  /** today는 '2026-12-25'처럼 날짜를 적은 글자다. 상태는 시계를 직접 보지 않는다. */
  function createState(saved, thisYear, today) {
    const draft = cleanDraft(saved && saved.input);
    const empty = PLACES.find((p) => draft[p.key] === null);
    return {
      screen: 'start',
      agreed: !!(saved && saved.agreed === true),
      draft,
      paidFor: offline && saved && /^[0-9a-f]{8}$/.test(saved.unlocked) ? saved.unlocked : null,
      example: false, // 예시 집을 보는 중인가
      examplePaid: false,
      thisYear,
      today: today || '',
      tries: cleanTries(saved && saved.tries, today || ''), // 오늘 집마다 몇 번 쟀나
      touched: false, // 마지막으로 센 뒤에 다시 재기 시작했나
      placing: empty ? empty.key : 'cellDoor',
      product: null,
      error: null,
      canSense: false, // 측정 버튼을 보여줄 기기인가. boot()가 정한다
      sensor: newSensor(),
      angleText: null, // 입력 중인 글자. 화면을 다시 그려도 지워지지 않게 둔다
      yearText: null,
      birthDay: null, // 입춘 전후를 정할 때만 쓴다. draft에 넣지 않아서 저장되지 않는다 (PRD 9.2)
      birthTime: null
    };
  }

  /** 지금 화면이 보여줄 집. */
  const draftOf = (state) => (state.example ? EXAMPLE : state.draft);

  /** 화면 입력을 계산 코어의 입력으로 바꾼다. */
  function toInput(d) {
    return {
      heading: d.headingUnknown ? null : d.heading,
      headingSource: d.headingSource,
      errorDeg: d.headingError === null ? Calc.DEFAULT_ERROR_DEG : d.headingError,
      doorWall: d.cellDoor in Calc.CORNER_WALLS ? d.doorWall : null,
      cellDoor: d.cellDoor, cellMain: d.cellMain, cellKitchen: d.cellKitchen,
      birthYear: d.birthYear,
      ipchun: d.bornEarly === 'yes' ? d.ipchun : null,
      sex: d.sex,
      shape: Object.assign({}, d.shape),
      irregularShape: d.irregularShape
    };
  }

  /** 글자를 8자리로 줄인다. 측정 횟수와 오프라인 시안에서만 쓴다. */
  function shorten(text) {
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
    return (h >>> 0).toString(16).padStart(8, '0');
  }
  /** 입력 전체를 줄인 값. 어느 집의 잠금을 풀었는지 적어 두는 데 쓴다. */
  const fingerprint = (draft) => shorten(JSON.stringify(toInput(draft)));

  // ── 같은 집을 되풀이해 잴 때 (PRD 10.2) ─────────────────────────────────

  /**
   * 같은 집인지 가려내는 값. 문이 바라보는 방위와 격자 자리만 본다.
   * 각도는 잴 때마다 조금씩 달라서 방위로 묶는다. 생년과 성별은 넣지 않는다.
   */
  function houseKey(draft) {
    const result = Calc.evaluate(toInput(draft));
    return shorten(JSON.stringify([result.heading.facings, result.doorWall, draft.cellDoor, draft.cellMain, draft.cellKitchen]));
  }
  /** 다시 재서 결과까지 온 것만 센다. 뒤로 가기나 새로고침, 버튼을 두 번 누른 것은 세지 않는다. */
  function countMeasure(state) {
    if (!state.touched || firstMissing(state)) return;
    state.touched = false;
    if (state.tries.day !== state.today) state.tries = cleanTries(null, state.today);
    const key = houseKey(state.draft);
    state.tries.counts[key] = (state.tries.counts[key] || 0) + 1;
  }
  /** 지금 집을 오늘 몇 번 쟀나. 입력이 다 차 있을 때만 부른다. */
  function countToday(state) {
    return state.tries.day === state.today ? state.tries.counts[houseKey(state.draft)] || 0 : 0;
  }
  /** 유료 안내를 쉬는 집인가. 예시 집은 세지 않는다. */
  const resting = (state) => !state.example && countToday(state) >= REPEAT_LIMIT;

  /** 웹 주문은 orders.html에서 서버에 확인한다. 이 표시는 오프라인 시안에만 있다. */
  function isUnlocked(state) {
    if (!offline) return false;
    if (state.example) return state.examplePaid;
    return state.paidFor !== null && state.paidFor === fingerprint(state.draft);
  }
  const isOpen = (state, part) => !PAYWALL.enabled || !PAYWALL.locked[part] || isUnlocked(state);

  /** "352°", "352도", "352."처럼 적어도 읽는다. */
  function parseAngle(text) {
    const t = String(text).replace(/[°도\s]/g, '');
    if (!/^\d{1,3}(\.\d*)?$/.test(t)) return null;
    const n = Number(t);
    if (n > 360) return null;
    return n === 360 ? 0 : n;
  }
  function parseYear(text) {
    const t = String(text).replace(/[년\s]/g, '');
    return /^\d{4}$/.test(t) ? Number(t) : null;
  }

  /** 이 단계에서 더 필요한 입력. 없으면 null. */
  function missing(state, step) {
    const d = state.draft;
    if (step === 'heading') {
      if (d.headingUnknown || d.heading !== null) return null;
      if (sensing(state)) return '방향을 세 번 기록하거나 아래에 각도를 적어 주세요.';
      return d.headingSource === 'manual' ? '방향을 하나 골라 주세요.' : '0부터 360 사이의 각도를 적어 주세요.';
    }
    if (step === 'plan') {
      const empty = PLACES.find((p) => d[p.key] === null);
      if (empty) return `${empty.name} 자리를 찍어 주세요.`;
      const walls = Calc.CORNER_WALLS[d.cellDoor];
      return walls && !walls.includes(d.doorWall) ? '현관문이 난 벽을 골라 주세요.' : null;
    }
    if (step === 'birth') {
      const max = state.thisYear - MIN_AGE;
      if (d.birthYear === null || d.birthYear < Calc.YEAR_MIN || d.birthYear > max) {
        return `태어난 해를 ${Calc.YEAR_MIN}부터 ${max} 사이로 적어 주세요.`;
      }
      if (!d.sex) return '성별을 골라 주세요.';
      if (!d.bornEarly) return '1월 1일~2월 5일 사이에 태어났는지 골라 주세요.';
      if (d.bornEarly === 'no' || d.ipchun) return null;
      if (!state.birthDay) return '태어난 날을 골라 주세요.';
      return Ipchun.at(d.birthYear) ? '태어난 시각을 적어 주세요. 모르면 모름을 골라 주세요.'
        : '입춘 전인지 후인지 골라 주세요. 모르면 모름을 골라 주세요.';
    }
    return null;
  }
  const firstMissing = (state) => STEPS.find((s) => missing(state, s)) || null;

  /** 갈 수 없는 화면이면 갈 수 있는 화면으로 바꾼다. */
  function guard(state, screen) {
    if (state.example) {
      if (!offline || !RESULTS.includes(screen)) return 'preview';
    } else {
      if (!SCREENS.includes(screen) || !state.agreed || screen === 'start') return 'start';
      const gap = firstMissing(state);
      if (STEPS.includes(screen)) {
        return gap && STEPS.indexOf(screen) > STEPS.indexOf(gap) ? gap : screen;
      }
      if (gap) return gap;
    }
    if (!PAYWALL.enabled) return 'report';
    // 확정되지 않은 결과는 팔지 않는다. (PRD 7.2)
    if (Calc.purchaseBlocks(Calc.evaluate(toInput(draftOf(state)))).length) return 'preview';
    if (isUnlocked(state)) return 'report'; // 이미 연 리포트는 여러 번 재도 닫지 않는다
    if (screen === 'report' || resting(state)) return 'preview';
    if (screen === 'pay' && !state.product) return 'products';
    return screen;
  }

  // ── 주소 ──────────────────────────────────────────────────────────────
  // 내 집은 #/preview, 예시 집은 #/example, #/example/products처럼 쓴다.

  function setExample(state, on) {
    Object.assign(state, { example: on, examplePaid: false, product: null });
  }
  function pathOf(state, screen) {
    if (!state.example) return screen;
    return screen === 'preview' ? 'example' : 'example/' + screen;
  }
  /** 주소를 따라 화면을 바꾼다. 갈 수 없는 화면이면 고친 주소를 돌려준다. */
  function visit(state, path) {
    const found = /^example(?:\/(.*))?$/.exec(path);
    if (!!found !== state.example) setExample(state, !!found);
    if (sensing(state)) dropSensor(state, 'off');
    state.error = null;
    state.screen = guard(state, found ? found[1] || 'preview' : path);
    if (state.screen !== 'birth') forgetBirthday(state);
    return pathOf(state, state.screen);
  }

  // ── 동작 ──────────────────────────────────────────────────────────────

  /** 센서를 쓰는 중인가. */
  function sensing(state) {
    return state.sensor.status === 'asking' || state.sensor.status === 'live';
  }
  /** 측정을 그만두면 재기 전의 답으로 돌아간다. 답이 없었으면 8방위 고르기를 보여준다. */
  function dropSensor(state, status) {
    const before = state.sensor.before;
    if (before) {
      const answered = before.heading !== null || before.headingUnknown;
      Object.assign(state.draft, before, answered ? null : { headingSource: 'manual' });
    }
    state.sensor = newSensor(status);
  }
  /**
   * 저장할 입력. 재는 동안에는 재기 전의 답을 저장한다.
   * 재다가 탭을 닫아도 적어 둔 방향이 남고, 결제한 집의 리포트도 다시 열린다.
   */
  function draftToSave(state) {
    return sensing(state) ? Object.assign({}, state.draft, state.sensor.before) : state.draft;
  }

  /** 생일과 시각은 입춘 전후를 정한 뒤 버린다. draft에는 전, 후, 모름만 남는다. (PRD 9.2) */
  function forgetBirthday(state) {
    state.birthDay = null;
    state.birthTime = null;
  }
  /** 입춘 시각표로 전후를 정한다. 아직 정할 수 없으면 비워 두고 missing()이 다음 질문을 정한다. */
  function settleIpchun(state) {
    state.draft.ipchun = state.birthDay ? Ipchun.judge(state.draft.birthYear, state.birthDay, state.birthTime) : null;
  }

  const INPUT_ACTIONS = {
    method(state, val) {
      const d = state.draft;
      // 손으로 적은 각도만 나침반과 지도 사이에서 그대로 둔다. 8방위와 센서 값은 뜻이 달라서 지운다.
      if (val !== d.headingSource && (val === 'manual' || d.headingSource === 'manual' || d.headingError !== null)) {
        d.heading = null;
        d.headingError = null;
        state.angleText = null;
      }
      d.headingSource = val;
      d.headingUnknown = false;
      state.sensor = newSensor();
    },
    dir(state, val) {
      Object.assign(state.draft, { headingSource: 'manual', heading: Number(val) * 45, headingError: null, headingUnknown: false });
      state.sensor = newSensor();
    },
    angle(state, val) {
      state.angleText = val;
      Object.assign(state.draft, { heading: parseAngle(val), headingError: null, headingUnknown: false });
      state.sensor = newSensor();
    },
    headingUnknown(state) {
      Object.assign(state.draft, { headingUnknown: !state.draft.headingUnknown, heading: null, headingError: null });
      state.angleText = null;
      state.sensor = newSensor();
    },
    sense(state) {
      const d = state.draft;
      const before = { headingSource: d.headingSource, heading: d.heading, headingError: d.headingError, headingUnknown: d.headingUnknown };
      Object.assign(d, { headingSource: 'compass', heading: null, headingError: null, headingUnknown: false });
      state.angleText = null;
      state.sensor = newSensor('asking');
      state.sensor.before = before;
    },
    senseLive(state) { if (state.sensor.status === 'asking') state.sensor.status = 'live'; },
    senseStop(state) { dropSensor(state, 'off'); },
    senseFail(state, val) { dropSensor(state, val); },
    /** 세 번 모이면 합친다. 값이 흩어지면 두 번까지 다시 재고, 그래도 안 되면 버린다. (PRD 5.2) */
    senseRecord(state, val) {
      const s = state.sensor;
      const value = val === '' ? NaN : Number(val);
      if (s.status !== 'live' || !Number.isFinite(value)) return;
      s.readings.push(value);
      if (s.readings.length < READINGS) return;
      const result = Calc.combineReadings(s.readings);
      if (result.steady) {
        Object.assign(state.draft, { heading: result.heading, headingError: result.error });
        state.sensor = newSensor('done');
        return;
      }
      s.readings = [];
      s.misses += 1;
      if (s.misses > MAX_RETRIES) dropSensor(state, 'giveup');
    },
    cell(state, val) {
      const d = state.draft;
      const cell = val === 'unknown' ? 'unknown' : Number(val);
      if (state.placing === 'cellDoor' && d.cellDoor !== cell) d.doorWall = null;
      d[state.placing] = cell;
      const next = PLACES.find((p) => d[p.key] === null);
      if (next) state.placing = next.key;
    },
    wall(state, val) { state.draft.doorWall = val; },
    irregular(state) { state.draft.irregularShape = !state.draft.irregularShape; },
    year(state, val) {
      state.yearText = val;
      const year = parseYear(val);
      if (year === state.draft.birthYear) return;
      state.draft.birthYear = year;
      settleIpchun(state); // 입춘 시각은 해마다 다르다
    },
    sex(state, val) { state.draft.sex = val; },
    early(state, val) {
      state.draft.bornEarly = val;
      if (val === 'no') { state.draft.ipchun = null; forgetBirthday(state); }
    },
    birthDay(state, val) {
      state.birthDay = val;
      state.birthTime = null;
      settleIpchun(state);
    },
    birthTime(state, val) { state.birthTime = val; settleIpchun(state); },
    /** 입춘 시각표에 없는 해에만 화면에 나온다. */
    ipchun(state, val) { state.draft.ipchun = val; },
    shape(state, val) {
      const [id, answer] = val.split(':');
      state.draft.shape[id] = answer;
    }
  };

  /** 상태를 바꾼다. 다른 화면으로 가야 하면 화면 이름을 돌려준다. */
  function act(state, name, val) {
    state.error = null;
    if (INPUT_ACTIONS[name]) {
      state.touched = true;
      INPUT_ACTIONS[name](state, val);
      return null;
    }
    switch (name) {
      case 'agree': state.agreed = !state.agreed; return null;
      case 'placing': state.placing = val; return null;
      case 'next': {
        const step = STEPS.indexOf(state.screen);
        state.error = missing(state, state.screen);
        if (state.error) return null;
        if (state.screen === 'birth') forgetBirthday(state);
        if (step === 0) state.touched = true; // 첫 단계부터 다시 밟으면 값이 그대로여도 다시 잰 것이다
        if (step < STEPS.length - 1) return STEPS[step + 1];
        countMeasure(state);
        return 'preview';
      }
      case 'example': setExample(state, true); return 'preview';
      case 'leave': setExample(state, false); return state.agreed ? 'heading' : 'start';
      case 'product': state.product = val; return null;
      case 'toPay':
        if (!state.product) { state.error = '상품을 하나 골라 주세요.'; return null; }
        return 'pay';
      case offline?.action: {
        // 결제 화면을 보고 있고, 그 화면에 올 수 있는 상태일 때만 연다.
        const allowed = guard(state, 'pay');
        if (!offline || allowed !== 'pay' || state.screen !== 'pay') return allowed;
        if (state.example) state.examplePaid = true;
        else state.paidFor = fingerprint(state.draft);
        return 'report';
      }
      case 'clear':
        // 잰 횟수는 남긴다. 지우고 다시 재는 것도 되풀이다. 여기에는 생년과 성별이 들어 있지 않다.
        Object.assign(state, createState(null, state.thisYear, state.today), { agreed: state.agreed, canSense: state.canSense, tries: state.tries });
        return 'start';
      case 'go': return val;
      default: return null;
    }
  }

  // ── HTML 조각 ─────────────────────────────────────────────────────────

  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ESC[c]);
  const lines = (sentences) => sentences.map(esc).join('<br>');
  const won = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, ',') + '원';

  const button = (action, val, label, cls) =>
    `<button type="button" class="${cls}" data-act="${action}" data-val="${esc(val)}">${label}</button>`;
  const chip = (action, val, label, on) =>
    `<button type="button" class="chip${on ? ' on' : ''}" aria-pressed="${on ? 'true' : 'false'}" data-act="${action}" data-val="${esc(val)}">${esc(label)}</button>`;
  const chips = (label, items) => `<div class="chips" role="group" aria-label="${esc(label)}">${items.join('')}</div>`;
  const check = (action, on, label) =>
    `<label class="check"><input type="checkbox" data-check="${action}"${on ? ' checked' : ''}><span>${esc(label)}</span></label>`;
  const tag = (t) => `<span class="tag ${t.kind}">${esc(t.text)}</span>`;
  const defs = (rows) => `<dl class="lines">${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v}</dd>`).join('')}</dl>`;
  const card = (title, right, body) => `<section class="card"><h3>${esc(title)}${right || ''}</h3>${body}</section>`;
  const errorBox = (state) => `<p class="error" role="alert" id="error">${state.error ? esc(state.error) : ''}</p>`;
  const foot = () => `<p class="foot">${esc(T.NOTICE_RESULT)}</p>`;
  const heading = (html) => `<h2 tabindex="-1" id="title">${html}</h2>`;

  function stepHead(step, title) {
    const i = STEPS.indexOf(step);
    const label = i < REQUIRED_STEPS ? `입력 ${i + 1} / ${REQUIRED_STEPS}` : '선택 문항';
    const bars = STEPS.slice(0, REQUIRED_STEPS).map((s, n) => `<i class="${n <= i ? 'on' : ''}"></i>`).join('');
    return `<div class="top">${button('go', i ? STEPS[i - 1] : 'start', '이전', 'link')}<span class="step">${label}</span></div>
      <div class="steps" aria-hidden="true">${bars}</div>${heading(title)}`;
  }
  const nextButton = (state, label) => errorBox(state) + button('next', '', label, 'btn');

  // ── 시작과 입력 화면 ───────────────────────────────────────────────────

  function viewStart(state) {
    const resumable = !firstMissing(state);
    const saved = JSON.stringify(state.draft) !== JSON.stringify(newDraft());
    return `<p class="step">풍수 집평가</p>
      ${heading('전통 풍수 규칙으로<br>집의 방위를 살펴봐요')}
      <p class="sub">현관·안방·부엌의 방위를 계산해요.<br>판정마다 근거가 있어요.<br>${esc(T.SAME_RESULT)}</p>
      <ol class="flow">
        <li><b>입력 세 가지</b>현관 방향, 집 안 자리, 태어난 해를 적어요.</li>
        <li><b>무료 미리보기</b>점수와 판정을 모두 보여드려요.</li>
        <li><b>전체 리포트</b>근거와 출처, 비보 처방(배치를 바꾸는 방법)을 열어요.</li>
      </ol>
      ${button('example', '', '예시 집으로 먼저 보기', 'btn ghost')}
      <div class="box"><p><b>${esc(T.NOTICE_START)}</b></p>
        <p>주소는 받지 않아요.<br>생일은 1월 1일~2월 5일에 태어난 분만 묻고 저장하지 않아요.<br>무료 입력은 이 기기에만 저장해요.<br>주문할 때는 본명괘와 집 정보를 서버로 보내요.</p></div>
      ${check('agree', state.agreed, '위 내용을 확인했고 동의해요. 만 14세 이상이에요.')}
      <button type="button" class="btn" data-act="go" data-val="heading"${state.agreed ? '' : ' disabled'}>동의하고 시작하기</button>
      ${resumable ? `<button type="button" class="btn ghost" data-act="go" data-val="preview"${state.agreed ? '' : ' disabled'}>지난 입력으로 결과 보기</button>` : ''}
      ${saved ? button('clear', '', '저장된 입력 지우기', 'link center') : ''}
      ${saved && state.paidFor ? '<p class="note center">입력을 지우면 열어 둔 리포트도 함께 지워져요.</p>' : ''}
      <p class="foot">근거와 비보는 유료 리포트에 담겨요.</p>`;
  }

  /** 각도를 적는 동안 바로 바뀌는 안내. */
  function angleNote(state) {
    const d = state.draft;
    if (d.headingSource === 'manual' || d.headingUnknown || d.heading === null) return '';
    const name = (dir) => Calc.DIRS[dir].name + '쪽';
    if (!Calc.isBoundary(d.heading, toInput(d).errorDeg)) {
      return `<p class="note">문이 ${name(Math.round(d.heading / 45) % 8)}을 바라봐요.</p>`;
    }
    const [a, b] = Calc.boundaryNeighbors(d.heading);
    return `<div class="box warn"><p><b>방위 경계에 가까운 각도예요.</b></p>
      <p>${name(a)}과 ${name(b)} 사이라 한쪽으로 정하기 어려워요.<br>
      자리를 조금 옮겨 두 번까지 다시 재 보세요.<br>그대로 진행하면 길흉만 나오거나 판정 불가가 돼요.</p></div>`;
  }

  /** 폰 나침반으로 재는 칸. 재는 동안의 숫자와 안내는 boot()가 바로 바꿔 넣는다. */
  function sensePanel(state) {
    if (!state.canSense) return '';
    const d = state.draft;
    const s = state.sensor;
    const wrap = (html) => `<div class="sense" id="sense">${html}</div>`;
    if (s.status === 'asking') {
      return wrap(`<p>${lines(T.SENSE.asking)}</p>${button('senseStop', '', '그만두기', 'link center')}`);
    }
    if (s.status === 'live') {
      const again = s.misses > 0 && !s.readings.length;
      return wrap(`<p>${lines(again ? T.SENSE.retry : T.SENSE.how)}</p>
        <p class="now" id="sense-now">재는 중</p>
        <p class="note center" id="sense-tip" role="status"></p>
        <button type="button" class="btn" id="record" data-record>지금 방향 기록하기 (${s.readings.length}/${READINGS})</button>
        ${button('senseStop', '', '그만두기', 'link center')}`);
    }
    const failed = T.SENSE.fail[s.status];
    const measured = d.headingError !== null;
    const text = failed || (measured ? [`세 번 잰 평균은 ${d.heading}도예요.`, `오차는 ±${d.headingError}도로 보고 계산해요.`] : T.SENSE.off);
    const label = failed ? '나침반 다시 켜기' : measured ? '나침반으로 다시 재기' : '폰 나침반으로 재기';
    return wrap(`<p${failed ? ' role="alert"' : ''}>${lines(text)}</p>${button('sense', '', label, 'btn ghost')}`);
  }

  function viewHeading(state) {
    const d = state.draft;
    const manual = d.headingSource === 'manual';
    const method = chips('입력 방법', [
      chip('method', 'manual', '8방위로 고르기', manual),
      chip('method', 'compass', '나침반 각도', d.headingSource === 'compass'),
      chip('method', 'map', '지도 각도', d.headingSource === 'map')
    ]);
    const value = state.angleText !== null ? state.angleText : d.heading === null ? '' : d.heading;
    const body = manual
      ? `<h4>문이 바라보는 방향</h4>${chips('8방위', Calc.DIRS.map((x, i) => chip('dir', i, x.name, !d.headingUnknown && d.heading === i * 45)))}
         <p class="note">직접 고르면 오차를 확인하지 못해요.<br>결과에 그 사실을 표시해요.</p>`
      : `<label class="field" for="angle">각도 <span class="opt">북 0, 동 90, 남 180, 서 270</span></label>
         <input id="angle" type="text" inputmode="decimal" autocomplete="off" maxlength="7" placeholder="예: 352" data-input="angle" value="${esc(value)}">
         ${d.headingSource === 'map' ? '<p class="note">지도의 북쪽과 나침반의 북쪽은 조금 달라요.<br>아직 이 차이를 보정하지 않아요.</p>' : ''}
         <div id="live" aria-live="polite">${angleNote(state)}</div>`;
    return `${stepHead('heading', '현관문은 어느 쪽을<br>바라보나요?')}
      <p class="sub">현관문 밖에서 문을 등지고 서 주세요.<br>그때 앞에 보이는 방향이에요.</p>
      ${sensePanel(state)}
      ${state.canSense ? '<h4>직접 입력하기</h4>' : ''}
      ${method}${body}
      ${chips('모름', [chip('headingUnknown', '', '방향을 모르겠어요', d.headingUnknown)])}
      ${d.headingUnknown ? '<p class="note">방향을 모르면 세 항목 모두 판정할 수 없어요.</p>' : ''}
      ${nextButton(state, '다음')}`;
  }

  function viewPlan(state) {
    const d = state.draft;
    const place = PLACES.find((p) => p.key === state.placing);
    const input = toInput(d);
    // 현관 자리와 방향이 정해지면 칸마다 방위 이름을 보여준다. 경계각이면 확정할 수 없어 비운다.
    const onEdge = Number.isInteger(d.cellDoor) && d.cellDoor !== Calc.CENTER;
    const wall = onEdge ? Calc.resolveDoorWall(d.cellDoor, input.doorWall) : null;
    const sure = input.heading !== null && wall &&
      (d.headingSource === 'manual' || !Calc.isBoundary(input.heading, input.errorDeg));
    const cells = T.CELL_NAME.map((name, cell) => {
      const here = PLACES.filter((p) => d[p.key] === cell);
      const dir = cell === Calc.CENTER ? '중궁' : sure ? Calc.DIRS[Calc.cellDirection(input.heading, cell, wall)].name : '';
      const label = [name + ' 칸', dir, ...here.map((p) => p.name)].filter(Boolean).join(', ');
      return `<button type="button" class="cell${cell === Calc.CENTER ? ' center' : ''}${here.length ? ' mark-' + here[0].mark : ''}" data-act="cell" data-val="${cell}" aria-label="${label}">
        ${here.map((p) => `<b>${p.name}</b>`).join('')}<span>${dir}</span></button>`;
    }).join('');
    const walls = Calc.CORNER_WALLS[d.cellDoor];
    const centered = PLACES.filter((p) => d[p.key] === Calc.CENTER).map((p) => p.name).join('·');
    return `${stepHead('plan', '집 안 자리를<br>찍어 주세요')}
      <p class="sub">평면도를 감싸는 사각형을 9칸으로 나눴어요.<br>보고 있는 평면도와 같은 방향으로 찍어 주세요.</p>
      ${chips('찍을 곳', PLACES.map((p) => chip('placing', p.key, p.name + (d[p.key] === null ? '' : ' ✓'), p.key === state.placing)))}
      <p class="note">${place.hint}</p>
      <div class="grid3">${cells}</div>
      ${centered ? `<div class="box warn"><p><b>${centered} 자리가 중궁이에요.</b></p><p>중궁에는 방위가 없어서 판정할 수 없어요.<br>가장자리에 걸치면 그쪽 칸을 찍어 주세요.</p></div>` : ''}
      ${chips('모름', [chip('cell', 'unknown', `${place.name} 위치를 모르겠어요`, d[place.key] === 'unknown')])}
      ${walls ? `<h4>현관문은 어느 벽에 있나요?</h4>${chips('현관문이 난 벽', walls.map((w) => chip('wall', w, WALL_NAME[w], d.doorWall === w)))}` : ''}
      <p class="note">확장한 발코니는 넣어 주세요.<br>확장하지 않은 발코니와 실외기실은 빼 주세요.<br>중궁은 집 한가운데 칸이고 방위가 없어요.</p>
      ${check('irregular', d.irregularShape, 'ㄱ자처럼 직사각형이 아닌 집이에요')}
      ${nextButton(state, '다음')}`;
  }

  /** 그해 입춘 시각과 계산에 쓸 해. 시각을 적는 동안 바로 바뀐다. */
  function ipchunNote(state) {
    const d = state.draft;
    const found = d.birthYear === null ? null : Ipchun.at(d.birthYear);
    if (!found || !state.birthDay) return '';
    const text = T.IPCHUN.at(d.birthYear, found).concat(d.ipchun ? T.IPCHUN.result(d.birthYear, d.ipchun) : []);
    return `<p class="note">${lines(text)}</p>`;
  }

  /** 날짜를 고른 뒤의 칸. 입춘 당일이면 시각을, 표에 없는 해면 전후를 묻는다. */
  function ipchunPanel(state) {
    const d = state.draft;
    if (!state.birthDay) return d.ipchun ? `<p class="note">${lines(T.IPCHUN.kept(d.ipchun))}</p>` : '';
    if (d.birthYear === null) return '<p class="note">태어난 해를 적으면 입춘 전후를 계산해요.</p>';
    const found = Ipchun.at(d.birthYear);
    let ask = '';
    if (found && found.day === state.birthDay) {
      const unknown = state.birthTime === 'unknown';
      ask = `<label class="field" for="time">태어난 시각 <span class="opt">입춘 당일이라 필요해요</span></label>
        <input id="time" type="time" data-input="birthTime" value="${unknown ? '' : esc(state.birthTime || '')}">
        ${chips('시각 모름', [chip('birthTime', 'unknown', '모름', unknown)])}`;
    } else if (!found && state.birthDay !== Ipchun.EARLY) {
      ask = `<h4>그해 입춘보다 먼저 태어났나요?</h4>
        ${chips('입춘 전후', [chip('ipchun', 'before', '입춘 전', d.ipchun === 'before'), chip('ipchun', 'after', '입춘 후', d.ipchun === 'after'), chip('ipchun', 'unknown', '모름', d.ipchun === 'unknown')])}
        <p class="note">${lines(T.IPCHUN.noTable)}</p>`;
    } else if (!found) {
      ask = `<p class="note">${lines([T.IPCHUN.result(d.birthYear, 'before')])}</p>`;
    }
    return `${ask}<div id="ipchun-note" aria-live="polite">${ipchunNote(state)}</div>`;
  }

  function viewBirth(state) {
    const d = state.draft;
    const value = state.yearText !== null ? state.yearText : d.birthYear === null ? '' : d.birthYear;
    return `${stepHead('birth', '태어난 해와 성별을<br>알려 주세요')}
      <p class="sub">본명괘(태어난 해로 정하는 괘)를 계산해요.<br>전통 공식이 남녀를 나누어서 성별도 물어요.</p>
      <label class="field" for="year">태어난 해 <span class="opt">양력 기준</span></label>
      <input id="year" type="text" inputmode="numeric" autocomplete="off" maxlength="5" placeholder="예: 1990" data-input="year" value="${esc(value)}">
      <h4>성별</h4>
      ${chips('성별', [chip('sex', 'male', '남자', d.sex === 'male'), chip('sex', 'female', '여자', d.sex === 'female'), chip('sex', 'both', '둘 다 보기', d.sex === 'both')])}
      <h4>1월 1일~2월 5일 사이에 태어났나요?</h4>
      ${chips('1월 1일~2월 5일 출생', [chip('early', 'yes', '예', d.bornEarly === 'yes'), chip('early', 'no', '아니오', d.bornEarly === 'no')])}
      ${d.bornEarly === 'yes' ? `<h4>언제 태어났나요? <span class="opt">양력 기준</span></h4>
        ${chips('태어난 날', Ipchun.DAYS.map((day) => chip('birthDay', day, T.IPCHUN.day(day), state.birthDay === day)))}
        <p class="note">${lines(T.IPCHUN.privacy)}</p>
        <div id="ipchun">${ipchunPanel(state)}</div>` : ''}
      ${nextButton(state, '다음')}`;
  }

  function viewShape(state) {
    const d = state.draft;
    const skipped = Calc.SHAPE_IDS.every((id) => d.shape[id] === 'unknown');
    const questions = Calc.SHAPE_IDS.map((id) => `<div class="q"><p>${esc(T.SHAPE[id].question)}</p>
      ${chips(T.SHAPE[id].name, ['yes', 'no', 'unknown'].map((a) => chip('shape', `${id}:${a}`, T.ANSWER[a], d.shape[id] === a)))}</div>`).join('');
    return `${stepHead('shape', '집 주변은<br>어떤가요?')}
      <p class="sub">형세(집 주변의 땅 모양)를 봐요.<br>${esc(T.SHAPE_MANUAL)}<br>모르면 그대로 두고 넘어가도 돼요.</p>
      <div class="box"><p>${lines(T.SHAPE_GUIDE)}</p></div>
      ${questions}
      ${nextButton(state, skipped ? '건너뛰고 결과 보기' : '결과 미리보기')}`;
  }

  // ── 결과 화면 ─────────────────────────────────────────────────────────

  function scoreBox(report, title) {
    const score = report.totalScore;
    const undecided = report.verdicts.filter((v) => v.status === 'undecided').length;
    const caption = title ? [T.headline(report)] : score === null ? [] : ['종합 방위 점수'];
    if (undecided) caption.push(`${undecided}개는 판정 불가예요`);
    return `<div class="scorebox">${title ? `<p class="who">${esc(title)}</p>` : ''}
      ${score === null ? '<div class="score none">종합 점수 없음</div>' : `<div class="score">${score}<small>점</small></div>`}
      ${caption.length ? `<p class="scorecap">${lines(caption)}</p>` : ''}</div>`;
  }

  /** 점수가 나온 과정. 막대 길이는 비중, 채운 만큼은 점수다. 규칙과 출처는 넣지 않는다. */
  function sumTable(report, who) {
    const s = Calc.scoreParts(report.verdicts);
    const widest = Math.max(...s.parts.map((p) => p.weight));
    const rows = s.parts.map((p) => {
      const scored = p.points !== null;
      const fill = `<i class="${p.luck === '길' ? 'good' : 'bad'}" style="width:${scored ? p.score : 0}%"></i>`;
      return `<tr><th scope="row">${T.RULE_NAME[p.rule_id]}</th>
        <td class="gauge" aria-hidden="true"><span style="width:${Math.round(p.weight / widest * 100)}%">${fill}</span></td>
        <td class="calc">${scored ? `${p.score}점 × ${p.weight}` : '점수 없음'}</td><td class="num">${scored ? p.points : ''}</td></tr>`;
    }).join('');
    const total = s.total === null ? ''
      : `<tfoot><tr><th scope="row">합계</th><td colspan="2" class="calc">${s.sum} ÷ ${s.weights}, 반올림</td><td class="num">${s.total}점</td></tr></tfoot>`;
    return `<h4>${s.total === null ? '항목별 점수' : '점수는 이렇게 계산했어요'}${who ? ` <span class="opt">${esc(who)}</span>` : ''}</h4>
      <table class="sum"><tbody>${rows}</tbody>${total}</table>
      <p class="note">${lines(s.total === null ? T.SUM_NONE : T.SUM_GUIDE)}</p>`;
  }

  function verdictCard(v, who, open) {
    const rows = [['입력값', lines(T.inputText(v, who))]];
    if (v.star) rows.push(['별 이름', lines(T.starLine(v.star))]);
    if (v.status !== 'decided') {
      rows.push(['이유', lines(T.reasonText(v.reason))]);
      rows.push(['해결 방법', lines(T.fixText(v.reason))]);
    }
    if (open) {
      rows.push(['이론 규칙', lines(T.ruleText(v))]);
      rows.push(['출처', lines(v.source_ids.map(T.sourceLine))]);
    }
    if (v.rule_id === 'R3') rows.push(['참고', esc(T.KITCHEN_CAVEAT)]);
    return card(T.RULE_NAME[v.rule_id] + (who ? ` (${who})` : ''), tag(T.verdictTag(v)), defs(rows));
  }

  /** 길흉 지도. 색만 보지 않아도 되게 칸마다 길이나 흉을 글자로 적는다. */
  function luckMap(report, result, draft, who) {
    const byCell = {};
    report.luckMap.forEach((m) => { byCell[m.cell] = m; });
    const cells = T.CELL_NAME.map((name, cell) => {
      const rooms = PLACES.filter((p) => draft[p.key] === cell).map((p) => `<em>${p.name}</em>`).join('');
      const mine = rooms ? ' mine' : '';
      if (cell === Calc.CENTER) return `<div class="cell center${mine}"><span>중궁</span>${rooms}</div>`;
      const m = byCell[cell];
      const dir = m.dirs.map((d) => Calc.DIRS[d].name).join('/');
      const kind = m.luck === '길' ? 'good' : m.luck === '흉' ? 'bad' : 'na';
      const wall = result.doorWall && draft.cellDoor === cell ? ` wall-${result.doorWall}` : '';
      return `<div class="cell ${kind}${mine}${wall}"><span>${dir}</span><b>${m.luck || '판정 불가'}</b>${m.star ? `<small>${m.star}</small>` : ''}${rooms}</div>`;
    }).join('');
    return `<h4>길흉 지도 <span class="opt">${who ? who + ' ' : '내 '}본명괘로 본 8칸</span></h4>
      <div class="grid3 map">${cells}</div>
      <p class="legend"><span><i class="dot good"></i>길, 규칙에 맞는 방위</span><span><i class="dot bad"></i>흉, 어긋나는 방위</span>${result.doorWall ? '<span><i class="dot wall"></i>현관문이 난 벽</span>' : ''}</p>
      <p class="note">${lines(T.MAP_GUIDE)}</p>`;
  }

  function shapeCard(shape, open) {
    const kind = shape.checked ? { text: `${shape.checked}개 중 ${shape.met}개`, kind: 'plain' } : { text: '판정 불가', kind: 'na' };
    const summary = card('주변 형세', tag(kind), `<p class="lines">${lines(T.shapeSummary(shape))}</p>`);
    if (!open) return summary;
    const items = shape.items.map((i) => {
      const t = T.SHAPE[i.id];
      return card(t.name, tag(T.SHAPE_STATE[i.state]), defs([
        ['입력값', `${esc(t.question)}<br>답: ${T.ANSWER[i.answer]}`],
        ['이론 규칙', lines(t.rule)],
        ['지금 말로 풀면', lines(t.meaning)],
        ['출처', lines(i.source_ids.map(T.sourceLine))]
      ]));
    }).join('');
    return `${summary}${items}<p class="note">${lines(T.BAESAN)}<br>${esc(T.sourceLine('S2'))}</p>`;
  }

  function remedySection(reports, two) {
    const personal = (r) => r.id === 'B1' || r.id === 'B2';
    const show = (r, who) => {
      const t = T.remedyText(r);
      const rows = t.lines.map(([k, v]) => [k, lines(v)]);
      rows.push(['출처', lines(t.source_ids.map(T.sourceLine))]);
      return card(t.title + (who ? ` (${who})` : ''), '', defs(rows));
    };
    const list = [];
    reports.forEach((rep) => rep.remedies.filter(personal).forEach((r) => list.push([r, two ? T.SEX_NAME[rep.sex] : ''])));
    reports[0].remedies.filter((r) => !personal(r)).forEach((r) => list.push([r, '']));
    const many = list.filter(([r]) => r.kind === 'action').length > 1;
    return `<h4>비보 처방 <span class="opt">배치를 바꿔 보완하는 방법</span></h4>
      ${many ? `<p class="note">${esc(T.FIRST_REMEDY)}</p>` : ''}
      ${list.map(([r, who]) => show(r, who)).join('') || `<p class="note">${esc(T.NO_REMEDY)}</p>`}`;
  }

  /** 잠긴 자리. 막대만 그리고 실제 문장은 넣지 않는다. */
  function lockedBlock(part) {
    const t = T.LOCK[part];
    return `<section class="card lock"><h3>${esc(t.title)}<span class="tag na">잠금</span></h3><p>${esc(t.text)}</p>
      <div class="skel" aria-hidden="true"><i></i><i></i><i></i></div></section>`;
  }

  const details = (title, body) => `<details><summary>${esc(title)}</summary>${body}</details>`;

  function starTable() {
    const rows = Object.keys(Calc.STARS).map((name) => {
      const s = Calc.STARS[name];
      return `<tr><th scope="row">${name}(${T.STAR_INFO[name].hanja})</th><td>${s.luck}</td><td class="num">${s.score}점</td></tr>`;
    }).join('');
    return `<table class="sum stars"><tbody>${rows}</tbody></table>`;
  }

  function limitsList() {
    const items = T.LIMITS.map((l) => `<li>${lines(l.text)}<small>${l.source_ids.length ? '출처: ' + l.source_ids.map((id) => esc(T.SOURCES[id].name)).join(', ') : '서비스가 정한 방식'}</small></li>`).join('');
    return `<ul class="limits">${items}<li>${lines(T.LIMITS_FREE)}</li></ul>`;
  }

  function sourceList(result) {
    const used = [];
    const add = (ids) => ids.forEach((id) => { if (!used.includes(id)) used.push(id); });
    result.reports.forEach((r) => { r.verdicts.forEach((v) => add(v.source_ids)); r.remedies.forEach((x) => add(x.source_ids)); });
    result.shape.items.forEach((i) => add(i.source_ids));
    T.LIMITS.forEach((l) => add(l.source_ids));
    add(['S2']);
    used.sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
    return `<ul class="limits">${used.map((id) => `<li>${esc(T.SOURCES[id].name)} <span class="tag na">${esc(T.SOURCES[id].level)}</span><small>${esc(T.SOURCES[id].via)}<br>${esc(T.SOURCES[id].check)}</small></li>`).join('')}</ul>`;
  }

  const flagBox = (result) => T.flags(result).map((f) => `<p class="flag">${esc(f)}</p>`).join('');
  const exampleBox = (state) => (state.example
    ? `<div class="box demo"><p><b>${esc(T.EXAMPLE.badge)}</b></p><p>${lines(T.EXAMPLE.text)}</p></div>` : '');

  /** 같은 집을 여러 번 쟀을 때의 안내. 팔 것이 남아 있는 화면에서만 유료 안내를 쉰다고 적는다. (PRD 10.2) */
  function repeatBox(state) {
    if (!resting(state)) return '';
    const text = T.REPEAT.text(countToday(state)).concat(PAYWALL.enabled && !isUnlocked(state) ? T.REPEAT.rest : []);
    return `<div class="box" id="repeat"><p><b>${esc(T.REPEAT.title)}</b></p><p>${lines(text)}</p></div>`;
  }

  /** 미리보기와 전체 리포트의 맨 위. */
  function resultHead(state, result, label) {
    return `${flagBox(result)}${exampleBox(state)}<p class="step${state.example ? ' gap' : ''}">${label}</p>
      ${heading(result.reports.length > 1 ? '남자와 여자 기준을<br>나란히 보여드려요' : esc(T.headline(result.reports[0])))}
      <p class="inputs">${esc(T.inputSummary(toInput(draftOf(state))))}</p>${repeatBox(state)}`;
  }

  /** 미리보기와 전체 리포트가 함께 쓰는 본문. 잠긴 부분은 넣지 않는다. */
  function resultBody(state, result, paid = false) {
    const evidence = paid || isOpen(state, 'evidence');
    const remedies = paid || isOpen(state, 'remedies');
    const two = result.reports.length > 1;
    const who = (rep) => (two ? T.SEX_NAME[rep.sex] : '');
    const first = result.reports[0];
    // 출처가 빈 판정은 화면에 내지 않는다. (PRD 5.13)
    const sourced = (v) => v.source_ids.length > 0;
    const shared = first.verdicts.filter((v) => v.rule_id !== 'R1' && sourced(v));

    return `<div class="${two ? 'two' : ''}">${result.reports.map((r) => scoreBox(r, who(r))).join('')}</div>
      <p class="note center">점수는 서비스가 정한 값이에요.<br>${esc(T.DECIDE)}</p>
      ${result.reports.map((r) => sumTable(r, who(r))).join('')}
      <h4>항목별 판정</h4>
      ${result.reports.map((r) => r.verdicts.filter((v) => v.rule_id === 'R1' && sourced(v)).map((v) => verdictCard(v, who(r), evidence)).join('')).join('')}
      ${shared.map((v) => verdictCard(v, '', evidence)).join('')}
      ${result.reports.map((r) => luckMap(r, result, draftOf(state), who(r))).join('')}
      ${result.reports.map((r) => `<div class="box"><p>${two ? `<b>${who(r)}</b><br>` : ''}${lines(T.groupText(r))}</p></div>`).join('')}
      <h4>형세 <span class="opt">집 주변의 땅 모양</span></h4>
      ${shapeCard(result.shape, evidence)}
      ${remedies ? remedySection(result.reports, two) : ''}
      <h4>설명</h4>
      ${details('용어 풀이', `<dl class="lines">${T.TERMS.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`)}
      ${details('점수는 어떻게 정했나요?', `<p class="lines">${lines(T.SCORE_GUIDE)}</p>${starTable()}`)}`;
  }

  // Node 전용. 유료 문장과 판정은 서버의 주문 기록으로만 구성한다.
  function paidBody(draft, result) {
    return flagBox(result) + '<p class="note">' + esc(T.headline(result.reports[0])) + '</p>' +
      resultBody({ draft }, result, true) +
      '<h4>이론의 한계</h4>' + limitsList() + '<h4>출처와 확인 상태</h4>' + sourceList(result);
  }

  function viewPreview(state) {
    const result = Calc.evaluate(toInput(draftOf(state)));
    const blocks = Calc.purchaseBlocks(result);
    const rest = resting(state); // 유료 안내를 쉬는 집이면 잠긴 내용, 구매, 결제 이야기를 모두 뺀다
    const locked = rest ? [] : ['evidence', 'remedies'].filter((p) => !isOpen(state, p));
    const steps = [];
    blocks.forEach((b) => T.fixSteps(b.reason).forEach((s) => { if (!steps.includes(s)) steps.push(s); }));
    const stepName = { heading: '방향 다시 입력하기', plan: '자리 다시 찍기', birth: '입춘 전후 확인하기' };
    let offer = '';
    if (blocks.length) {
      const title = rest ? `<p><b>${esc(T.REPEAT.blockedTitle)}</b></p>` : `<p><b>${esc(T.LOCK.blockedTitle)}</b></p><p>${esc(T.LOCK.blockedText)}</p>`;
      offer = `<div class="box warn" id="blocked">${title}
          ${blocks.map((b) => `<p><b>${b.rules.map((r) => T.RULE_NAME[r]).join('·')}</b><br>${lines(T.reasonText(b.reason))}<br>${lines(T.fixText(b.reason))}</p>`).join('')}</div>
          ${steps.map((s) => button('go', s, stepName[s], 'btn')).join('')}`;
    } else if (state.example && !offline) {
      offer = '<p class="note">예시 집은 미리보기만 제공해요. 내 집을 입력하면 상품을 고를 수 있어요.</p>';
    } else if (!rest) {
      offer = `<p class="note center">${esc(T.LOCK.same)}</p>${button('go', 'products', esc(T.LOCK.cta), 'btn')}`;
    }
    return `${resultHead(state, result, '무료 미리보기')}
      ${resultBody(state, result)}
      ${details('이 결과의 한계', '<p class="lines">' + lines(T.LIMITS_FREE) + '</p>')}
      ${locked.length ? `<h4>전체 리포트에서 열리는 내용</h4>${locked.map(lockedBlock).join('')}` : ''}
      ${offer}
      ${state.example ? button('leave', '', '우리 집으로 해 보기', 'btn ghost') : button('go', 'heading', '입력 고치기', 'btn ghost')}
      ${foot()}`;
  }

  function viewProducts(state) {
    const plans = PAYWALL.products.map((p) => {
      const t = T.PRODUCTS[p.id];
      const on = state.product === p.id;
      return `<button type="button" class="plan${on ? ' pick' : ''}" aria-pressed="${on}" data-act="product" data-val="${p.id}">
        <span class="planhead"><b>${esc(t.name)}</b><span class="price">${won(p.price)}</span></span>
        <span class="opt">${esc(t.scope)}</span>
        ${t.items.map((i) => `<span class="item">${esc(i.text)}${i.ready ? '' : ' <span class="tag na">준비 중</span>'}</span>`).join('')}
        ${t.note ? `<span class="opt">${esc(t.note)}</span>` : ''}</button>`;
    }).join('');
    return `<div class="top">${button('go', 'preview', '이전', 'link')}<span class="step">상품 고르기</span></div>
      ${heading('어떤 리포트가<br>필요한가요?')}
      <p class="sub">점수와 판정은 이미 모두 보여드렸어요.<br>${esc(T.LOCK.same)}</p>
      ${plans}
      <p class="note">두 상품 모두 근거와 출처, 비보 처방을 담아요.<br>다음 화면에서 견본을 확인할 수 있어요.</p>
      ${errorBox(state)}
      ${button('toPay', '', '추가 입력과 견본 보기', 'btn')}
      ${foot()}`;
  }

  function viewPay(state) {
    const p = PAYWALL.products.find(x => x.id === state.product);
    if (offline) return offline.viewPay(p, T);
    return FengshuiCheckout.form(p, toInput(draftOf(state)), state.example);
  }

  function viewReport(state) {
    if (!offline) return viewPreview(state);
    const result = Calc.evaluate(toInput(draftOf(state)));
    return resultHead(state, result, '전체 리포트') + resultBody(state, result) + limitsList() + sourceList(result) + foot();
  }

  const VIEWS = {
    start: viewStart, heading: viewHeading, plan: viewPlan, birth: viewBirth, shape: viewShape,
    preview: viewPreview, products: viewProducts, pay: viewPay, report: viewReport
  };
  const view = (state) => VIEWS[state.screen](state);

  // ── 브라우저 연결 ──────────────────────────────────────────────────────

  const KEY_INPUT = 'fengshui.input';
  const KEY_AGREED = 'fengshui.agreed';
  const KEY_TRIES = 'fengshui.tries';

  /**
   * 웹에서는 입력값과 오늘 집마다 잰 횟수를 기록한다.
   * 동의 여부는 sessionStorage에 둔다. 새로고침해도 이어지고, 탭을 닫으면 다시 묻는다.
   * 저장이 막힌 브라우저에서는 저장 없이 동작한다.
   */
  function createStore(win) {
    const read = (area, key) => { try { return win[area].getItem(key); } catch (err) { return null; } };
    const parse = (text) => { try { return JSON.parse(text); } catch (err) { return null; } }; // 깨진 값은 버린다
    return {
      load() {
        return {
          input: parse(read('localStorage', KEY_INPUT)),
          unlocked: offline && read('localStorage', offline.key),
          tries: parse(read('localStorage', KEY_TRIES)),
          agreed: read('sessionStorage', KEY_AGREED) === 'true'
        };
      },
      /** 잠금과 횟수는 적을 것이 있을 때만 쓴다. 먼저 열어 둔 다른 탭이 결제한 표시를 지우지 않게 한다. */
      save(state) {
        try {
          win.localStorage.setItem(KEY_INPUT, JSON.stringify(draftToSave(state)));
          if (offline && state.paidFor) win.localStorage.setItem(offline.key, state.paidFor);
          if (Object.keys(state.tries.counts).length) win.localStorage.setItem(KEY_TRIES, JSON.stringify(state.tries));
          win.sessionStorage.setItem(KEY_AGREED, String(state.agreed));
        } catch (err) { /* 저장이 막힌 브라우저 */ }
      },
      clear() {
        try {
          win.localStorage.removeItem(KEY_INPUT);
          if (offline) win.localStorage.removeItem(offline.key);
        } catch (err) { /* 위와 같음 */ }
      }
    };
  }

  const dayText = (date) => [date.getFullYear(), date.getMonth() + 1, date.getDate()].join('-');

  function boot() {
    const root = document.getElementById('app');
    const store = createStore(window);
    const state = createState(store.load(), new Date().getFullYear(), dayText(new Date()));
    state.canSense = Compass.supported(window);
    const hashPath = () => location.hash.replace(/^#\/?/, '') || 'start';
    const setText = (id, text) => { const el = document.getElementById(id); if (el && el.textContent !== text) el.textContent = text; };

    const sensor = Compass.create(window, {
      onLive() { dispatch('senseLive', ''); },
      onReading(r) {
        const deg = Math.round(r.heading) % 360;
        setText('sense-now', `${deg}도 ${Calc.DIRS[Math.round(r.heading / 45) % 8].name}쪽`);
        setText('sense-tip', !r.flat ? T.SENSE.tilted
          : r.accuracy !== null && r.accuracy > Calc.MAX_ERROR_DEG ? `기기가 알려 준 오차는 ±${Math.round(r.accuracy)}도예요.` : '');
      },
      onFail(why) { dispatch('senseFail', why); }
    });

    function paint(moved) {
      const active = document.activeElement;
      const focusKey = active && active.dataset && active.dataset.act
        ? `[data-act="${active.dataset.act}"][data-val="${active.dataset.val}"]` : active && active.id ? '#' + active.id : null;
      const focusCheck = active && active.dataset && active.dataset.check ? `[data-check="${active.dataset.check}"]` : null;
      root.innerHTML = view(state);
      if (moved) {
        window.scrollTo(0, 0);
        const title = document.getElementById('title');
        if (title) title.focus({ preventScroll: true });
      } else {
        const target = root.querySelector(focusCheck || focusKey || '#none');
        if (target) target.focus({ preventScroll: true });
      }
    }

    /** 주소의 화면 이름을 따라간다. 갈 수 없는 화면이면 주소도 고친다. */
    function route() {
      state.today = dayText(new Date()); // 켜 둔 채 자정을 넘기면 횟수를 새로 센다
      const path = visit(state, hashPath());
      sensor.stop();
      if (path !== hashPath()) history.replaceState(null, '', '#/' + path);
      paint(true);
    }

    function dispatch(name, val) {
      state.today = dayText(new Date());
      const target = act(state, name, val);
      if (name === 'clear') store.clear();
      else store.save(state);
      if (name === 'sense') sensor.start(); // 클릭 처리 안에서 바로 불러야 iOS가 권한을 묻는다
      else if (!sensing(state)) sensor.stop();
      if (!target) { paint(false); return; }
      const path = pathOf(state, target);
      if (hashPath() === path) route();
      else location.hash = '#/' + path; // hashchange가 route()를 부른다
    }

    root.addEventListener('click', (e) => {
      if (e.target.closest('[data-print]')) { window.print(); return; }
      if (e.target.closest('[data-record]')) {
        const r = sensor.current();
        if (r && r.flat) dispatch('senseRecord', String(r.heading));
        else setText('sense-tip', r ? T.SENSE.tilted : T.SENSE.stale);
        return;
      }
      const el = e.target.closest('button[data-act]');
      if (el && !el.disabled) dispatch(el.dataset.act, el.dataset.val);
    });
    root.addEventListener('change', (e) => {
      if (e.target.dataset.check) dispatch(e.target.dataset.check, '');
    });
    // 글자를 적는 동안에는 화면을 다시 그리지 않는다. 안내 문구와 측정 칸만 바꾼다.
    root.addEventListener('input', (e) => {
      const name = e.target.dataset.input;
      if (!name) return;
      act(state, name, e.target.value);
      store.save(state);
      const live = document.getElementById('live');
      if (live) live.innerHTML = angleNote(state);
      const panel = document.getElementById('sense');
      if (panel && name === 'angle') { sensor.stop(); panel.outerHTML = sensePanel(state); }
      const ipchun = document.getElementById('ipchun');
      if (ipchun && name === 'year') ipchun.innerHTML = ipchunPanel(state);
      const note = document.getElementById('ipchun-note');
      if (note && name === 'birthTime') {
        note.innerHTML = ipchunNote(state);
        const unknown = root.querySelector('[data-act="birthTime"]'); // 시각을 적으면 모름을 끈다
        if (unknown) { unknown.classList.remove('on'); unknown.setAttribute('aria-pressed', 'false'); }
      }
      setText('error', '');
    });
    root.addEventListener('keydown', (e) => {
      // 한글을 조합하는 중의 엔터는 글자를 끝맺는 것이라 넘어가지 않는다
      if (e.key === 'Enter' && !e.isComposing && e.target.dataset.input) { e.preventDefault(); dispatch('next', ''); }
    });
    FengshuiCheckout.listen(root, () => toInput(draftOf(state)));
    window.addEventListener('hashchange', route);
    route();
  }

  return {
    PAYWALL, STEPS, SCREENS, EXAMPLE, READINGS, REPEAT_LIMIT,
    ...(T.ruleText ? { paidBody } : {}),
    createState, createStore, toInput, fingerprint, isUnlocked, countToday, resting, missing, guard, visit, pathOf, act, view, boot
  };
});
