/*
 * 풍수 집평가 문장 템플릿
 *
 * - 결과 화면의 문장은 모두 여기서 나온다. calc.js의 판정 기록을 정해진 문장에 끼워 넣기만 한다.
 * - 문체: 해요체, 한 문장에 한 정보. 겁주는 말, 효능 보장, 사라/사지 마라를 쓰지 않는다. (PRD 6.3)
 * - 문장 함수는 문장 배열을 돌려준다. 화면에 넣을 때의 HTML 처리는 app.js가 맡는다.
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./calc.js'));
  else root.FengshuiTemplates = factory(root.FengshuiCalc);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Calc) {
  'use strict';

  const { DIRS } = Calc;

  /**
   * [LLM 다듬기 자리표시] 지금은 원문을 그대로 돌려준다. 외부 호출은 없다.
   * 나중에 붙인다면 이 함수만 바꾼다. 조건은 두 가지다.
   *   1. 판정, 숫자, 방위, 별 이름, 출처를 바꾸거나 새로 만들지 않는다.
   *   2. 같은 입력이면 같은 문장이 나오도록 다듬은 문장을 고정해 둔다.
   */
  function polish(text) {
    return text;
  }
  const say = (...sentences) => sentences.filter(Boolean).map(polish);

  // ── 조사 ──────────────────────────────────────────────────────────────

  function hasBatchim(word) {
    const code = word.charCodeAt(word.length - 1) - 0xac00;
    return code >= 0 && code < 11172 && code % 28 !== 0;
  }
  const josa = (word, withBatchim, without) => word + (hasBatchim(word) ? withBatchim : without);
  const topic = (word) => josa(word, '은', '는');
  const and = (word) => josa(word, '과', '와');
  const be = (word) => josa(word, '이에요', '예요');

  const unique = (list) => list.filter((x, i) => list.indexOf(x) === i);
  const dirNames = (dirs) => dirs.map((d) => DIRS[d].name).join('·');

  // ── 고지 (지시문과 PRD의 문구를 그대로 쓴다) ─────────────────────────────

  const NOTICE_START = '전통 이론 기반 참고 자료이며, 계약과 이사는 본인이 결정합니다';
  const NOTICE_RESULT = '전통 이론 기반 참고 자료입니다. 계약과 이사의 최종 판단은 본인에게 있습니다.';

  // ── 판정 문장 ─────────────────────────────────────────────────────────

  const RULE_NAME = { R1: '현관', R2: '안방', R3: '부엌' };
  const SEX_NAME = { male: '남자 기준', female: '여자 기준' };
  const KITCHEN_CAVEAT = '다른 기준에서는 반대로 볼 수 있어요.';

  /** 결과 맨 위 한 줄. 모두 판정 불가일 때 "0개가 길방"이라고 쓰면 흉으로 읽히므로 따로 쓴다. */
  function headline(report) {
    if (report.verdicts.every((v) => v.status === 'undecided')) return polish('지금 입력으로는 판정할 수 없어요');
    return polish(`${report.verdicts.length}개 항목 중 ${report.goodCount}개가 길방이에요`);
  }

  /** 카드 오른쪽 표시. */
  function verdictTag(v) {
    if (v.status === 'undecided') return { text: '판정 불가', kind: 'na' };
    const kind = v.luck === '길' ? 'good' : 'bad';
    if (v.status === 'luck_only') return { text: `${v.luck} · 점수 없음`, kind };
    return { text: `${v.luck} · ${v.star} ${v.score}점`, kind };
  }

  // 별 이름은 카드에서 한 번 한자를 함께 적고 바로 쉬운 말로 푼다.
  // 뜻풀이는 점수표에서 몇 번째인지만 말한다. 좋은 일이나 나쁜 일을 뜻하는 것처럼 쓰지 않는다.
  const STAR_INFO = {
    생기: { hanja: '生氣', note: '여덟 별 가운데 점수가 가장 높아요.' },
    천의: { hanja: '天醫', note: '생기 다음으로 점수가 높아요.' },
    연년: { hanja: '延年', note: '생기 다음으로 점수가 높아요.' },
    복위: { hanja: '伏位', note: '길한 별 가운데 점수가 가장 낮아요.' },
    화해: { hanja: '禍害', note: '흉한 별 가운데 점수가 가장 높아요.' },
    육살: { hanja: '六殺', note: '흉한 별 가운데 점수가 두 번째로 높아요.' },
    오귀: { hanja: '五鬼', note: '절명 다음으로 점수가 낮아요.' },
    절명: { hanja: '絶命', note: '여덟 별 가운데 점수가 가장 낮아요.' }
  };
  const starLine = (star) => say(`${star}(${STAR_INFO[star].hanja})${hasBatchim(star) ? '은' : '는'} ${STAR_INFO[star].note}`);

  /** 무엇을 넣고 나온 결과인지 한 줄로 적는다. */
  function inputSummary(input) {
    const dir = (deg) => DIRS[Math.round(deg / 45) % 8].name;
    const door = input.heading === null ? '현관 방향 모름'
      : input.headingSource === 'manual' ? `현관 ${dir(input.heading)}쪽(직접 선택)` : `현관 ${input.heading}도`;
    const sex = { male: '남자', female: '여자', both: '남녀 모두' }[input.sex];
    const early = { before: '입춘 전 출생', after: '입춘 후 출생', unknown: '입춘 전후 모름' }[input.ipchun];
    return polish([door, `${input.birthYear}년생`, early, sex].filter(Boolean).join(' · '));
  }

  const PLACE_NAME = { door: '현관', main: '안방', kitchen: '부엌' };
  function placeSentence(slot, place) {
    const name = PLACE_NAME[slot];
    if (place.state === 'ok') {
      const where = unique(place.dirs).map((d) => `${DIRS[d].name}쪽(${DIRS[d].gua})`).join(' 또는 ');
      return `${topic(name)} ${where}이에요.`;
    }
    if (place.state === 'center') return `${topic(name)} 중궁(집 한가운데 칸)에 있어요.`;
    if (place.state === 'unknown') return `${name} 위치를 모른다고 답했어요.`;
    if (place.state === 'no_heading') return slot === 'door' ? '현관 방향을 모른다고 답했어요.' : null;
    return `현관 자리를 알아야 ${name} 방위를 계산할 수 있어요.`;
  }

  /** 근거 1줄: 입력값. who는 성별을 둘 다 볼 때만 넣는다. */
  function inputText(v, who) {
    const d = v.detail;
    if (v.rule_id === 'R1') {
      const guas = unique(d.guas.map((g) => DIRS[g].gua));
      const owner = who ? who + ' 본명괘는' : '내 본명괘는';
      return say(placeSentence('door', d.door), `${owner} ${be(guas.join(' 또는 '))}.`);
    }
    const slot = v.rule_id === 'R2' ? 'main' : 'kitchen';
    return say(placeSentence('door', d.door), placeSentence(slot, d[slot]));
  }

  // 판정 불가와 "길흉만"의 이유, 해결 방법, 고치러 갈 입력 단계(이유가 둘이면 단계도 둘). (PRD 5.9)
  const REASONS = {
    boundary: {
      why: ['현관 방향이 두 방위의 경계에 있어요.', '어느 쪽인지 확정할 수 없어요.'],
      fix: ['방향을 다시 재 주세요.', '지도에서 각도를 재서 적는 방법도 있어요.'], steps: ['heading']
    },
    ipchun: {
      why: ['입춘 전후를 몰라서 본명괘가 두 가지예요.'],
      fix: ['태어난 날과 시각을 확인해 주세요.'], steps: ['birth']
    },
    boundary_and_ipchun: {
      why: ['현관 방향이 두 방위의 경계에 있어요.', '입춘 전후도 몰라서 본명괘가 두 가지예요.'],
      fix: ['방향을 다시 재 주세요.', '태어난 날과 시각도 확인해 주세요.'], steps: ['heading', 'birth']
    },
    heading_missing: {
      why: ['현관 방향을 모른다고 답했어요.', '방향을 모르면 방위를 계산할 수 없어요.'],
      fix: ['현관 앞에서 방향을 재 주세요.'], steps: ['heading']
    },
    door_center: {
      why: ['현관이 중궁(집 한가운데 칸)에 있어요.', '중궁에는 방위가 없어요.'],
      fix: ['집을 감싸는 사각형을 다시 잡아 주세요.', '현관은 보통 가장자리 칸에 들어와요.'], steps: ['plan']
    },
    main_center: {
      why: ['안방이 중궁(집 한가운데 칸)에 있어요.', '중궁에는 방위가 없어요.'],
      fix: ['침대가 놓인 자리를 기준으로 다시 찍어 주세요.'], steps: ['plan']
    },
    kitchen_center: {
      why: ['부엌이 중궁(집 한가운데 칸)에 있어요.', '중궁에는 방위가 없어요.'],
      fix: ['가스레인지나 인덕션 자리를 기준으로 다시 찍어 주세요.'], steps: ['plan']
    },
    door_unknown: { why: ['현관 위치를 모른다고 답했어요.'], fix: ['평면도에서 현관 자리를 확인해 주세요.'], steps: ['plan'] },
    main_unknown: { why: ['안방 위치를 모른다고 답했어요.'], fix: ['평면도에서 안방 자리를 확인해 주세요.'], steps: ['plan'] },
    kitchen_unknown: { why: ['부엌 위치를 모른다고 답했어요.'], fix: ['평면도에서 부엌 자리를 확인해 주세요.'], steps: ['plan'] }
  };
  const reasonText = (code) => say(...REASONS[code].why);
  const fixText = (code) => say(...REASONS[code].fix);
  const fixSteps = (code) => REASONS[code].steps;

  /** 본명괘와 집의 무리. 점수와 같은 사실이라 따로 채점하지 않는다. (PRD 5.6) */
  function groupText(report) {
    const p = report.personGua;
    const guas = unique(p.guas.map((g) => DIRS[g].gua)).join(' 또는 ');
    const year = !p.years.length ? null : p.years.length > 1
      ? `${p.years.join('년과 ')}년을 모두 계산했어요.`
      : `태어난 해는 ${p.years[0]}년으로 계산했어요.`;
    const person = [`본명괘는 ${be(guas)}.`].concat(p.group
      ? [`${p.group} 무리에 들어가요.`, `이런 사람을 ${p.group}사명이라고 불러요.`]
      : ['어느 무리인지는 정할 수 없어요.']);
    const h = report.houseGroup;
    const house = h.group
      ? [`집은 ${h.group}사택이에요.`, `${h.basis} 방위가 ${h.group} 무리라서 그렇게 불러요.`]
      : [`${h.basis} 방위를 정하지 못해서 집의 무리도 정할 수 없어요.`];
    return say(year, ...person, ...house);
  }

  // ── 결과 위쪽 표시 ─────────────────────────────────────────────────────

  function flags(result) {
    const out = [];
    const h = result.heading;
    if (h.unverified) out.push('방향 직접 선택, 오차 확인 안 됨');
    if (h.boundary) out.push('방위 경계에 가까운 각도라 종합 점수를 내지 않아요');
    if (h.source === 'map') out.push('지도의 북쪽과 나침반의 북쪽은 조금 달라요. 아직 이 차이를 보정하지 않았어요');
    if (result.irregularShape) out.push('집 모양 때문에 중심이 다를 수 있어요');
    return out.map(polish);
  }

  // ── 형세 (PRD 5.10) ───────────────────────────────────────────────────

  const CELL_NAME = ['왼쪽 위', '위', '오른쪽 위', '왼쪽', '한가운데', '오른쪽', '왼쪽 아래', '아래', '오른쪽 아래'];
  const SHAPE_GUIDE = say('앞은 거실 큰 창이 난 쪽이에요.', '뒤는 그 반대쪽이에요.', '왼쪽과 오른쪽은 집 안에서 앞을 볼 때 기준이에요.');
  const SHAPE_MANUAL = polish('앱이 자동으로 분석하지 않아요. 직접 보고 답해 주세요.');
  const SHAPE = {
    f1: {
      name: '뒤의 언덕', question: '집 뒤에 산이나 언덕, 더 높은 건물이 있나요?'
    },
    f2: {
      name: '앞의 트임', question: '집 앞이 트여 있나요? 앞에 물이나 공원, 넓은 공터가 있으면 예를 골라 주세요.'
    },
    f3: {
      name: '땅의 높낮이', question: '땅이 앞은 낮고 뒤는 높은가요?'
    },
    f4: {
      name: '왼쪽 물길, 오른쪽 길', question: '왼쪽에 물길이 있거나 오른쪽에 긴 길이 있나요?'
    },
    f5: {
      name: '정면으로 오는 길', question: '도로가 집을 향해 똑바로 뻗어 있나요? T자나 Y자 길 끝에 있는 집이 그래요.'
    }
  };
  const SHAPE_STATE = {
    met: { text: '충족', kind: 'good' },
    unmet: { text: '어긋남', kind: 'bad' },
    na: { text: '해당 없음', kind: 'na' },
    undecided: { text: '판정 불가', kind: 'na' }
  };
  const ANSWER = { yes: '예', no: '아니오', unknown: '모름' };

  /** 충족, 해당 없음, 모름을 더하면 늘 5문항이 된다. 센 문항이 없어도 답한 문항이 있으면 "없다"고 하지 않는다. */
  function shapeSummary(shape) {
    if (shape.undecided === shape.items.length) return say('주변 형세는 판정하지 않았어요.', '다섯 문항 모두 모름으로 남아 있어요.', '방위 점수와는 상관없어요.');
    return say(
      shape.checked ? `확인한 ${shape.checked}개 중 ${shape.met}개를 충족해요.` : null,
      shape.na ? `${shape.na}개는 해당하지 않아서 세지 않았어요.` : null,
      shape.undecided ? `${shape.undecided}개는 답을 몰라서 판정하지 않았어요.` : null,
      '방위 점수에는 넣지 않아요.'
    );
  }

  // ── 설명, 한계 ────────────────────────────────────────────────────────

  const TERMS = [
    ['본명괘(本命卦)', '태어난 해와 성별로 정하는 괘예요.'],
    ['입춘(立春)', '2월 3~5일에 드는 절기예요. 본명괘의 한 해는 입춘에 시작한다고 봐요. 2000년부터는 한국천문연구원, 그 전은 일본 국립천문대가 발표한 시각을 써요.'],
    ['길(吉)과 흉(凶)', '전통 규칙에 맞으면 길, 어긋나면 흉이라고 해요.'],
    ['길방(吉方)', '전통 규칙에서 맞는다고 보는 방위예요.'],
    ['동 무리, 서 무리', '북·동·동남·남은 동 무리예요. 서북·서남·동북·서는 서 무리예요.'],
    ['복위, 절명 같은 별 이름', '방위에 붙인 전통 이름이에요. 앞으로 일어날 일을 뜻하지 않아요.'],
    ['중궁(中宮)', '집 한가운데 칸이에요. 방위가 없어서 판정하지 않아요.'],
    ['비보(裨補)', '배치를 바꿔 어긋난 점을 보완하는 방법이에요.']
  ];

  const SCORE_GUIDE = say(
    '점수 숫자는 원전에 없어요.', '서비스가 정한 값이에요.',
    '현관은 3, 안방은 2, 부엌은 1의 비중으로 평균을 내요.',
    '여덟 별이 고르게 나온다고 보면 평균은 52.5점이에요.', '50점대면 중간쯤이에요.'
  );
  const SUM_GUIDE = say('막대 길이는 비중이에요.', '색을 채운 만큼이 점수예요.');
  const SUM_NONE = say('세 항목을 모두 확정해야 종합 점수를 내요.', '나머지 항목만으로 평균을 내면 점수가 부풀 수 있어요.');
  const MAP_GUIDE = say('이 지도는 본명괘만 봐요.', '안방과 부엌 판정은 현관과 짝지어 봐요.', '그래서 지도와 판정이 다를 수 있어요.');

  const LIMITS_FREE = say('효능을 보장하지 않아요.', '현대 과학으로 확인된 평가가 아니에요.', '불안이 크고 일상이 힘들면 전문 상담을 받아 보세요.');

  const DECIDE = polish('결정은 가격·교통·집 상태와 함께 직접 해 주세요.');
  const SAME_RESULT = polish('같은 입력이면 항상 같은 결과가 나와요.');

  // ── 입춘 (시각표는 ipchun.js) ──────────────────────────────────────────

  const dayText = (day) => day.split('-').map(Number).join('월 ') + '일';
  const clockText = (time) => time.split(':').map(Number).join('시 ') + '분';
  const IPCHUN_SOURCE = {
    kasi: '출처: 한국천문연구원 달력자료',
    kasiDays: '출처: 한국천문연구원 특일 정보',
    naoj: '출처: 일본 국립천문대. 2000년 전은 한국천문연구원 공개 자료를 찾지 못했어요.'
  };
  const IPCHUN = {
    day: (day) => (day === '01-01' ? '1월 1일~2월 2일' : dayText(day)),
    /** 그해 입춘 시각과 출처. found는 ipchun.js의 at()이 돌려준 값이다. */
    at: (year, found) => say(
      `${year}년 입춘은 ${dayText(found.day)} ${clockText(found.time)}이에요.`,
      found.shifted ? '그때 한국 표준시에 맞춘 시각이에요.' : null,
      IPCHUN_SOURCE[found.source]
    ),
    result: (year, ipchun) => ({
      before: `입춘 전에 태어나서 ${year - 1}년으로 계산해요.`,
      after: `입춘 뒤에 태어나서 ${year}년으로 계산해요.`,
      unknown: `시각을 모르면 ${year}년과 ${year - 1}년을 모두 계산해요.`
    }[ipchun]),
    kept: (ipchun) => say(
      { before: '입춘 전 출생으로 계산하고 있어요.', after: '입춘 뒤 출생으로 계산하고 있어요.', unknown: '입춘 전후를 모르는 것으로 계산하고 있어요.' }[ipchun],
      '바꾸려면 날짜를 다시 골라 주세요.'
    ),
    noTable: say('이 해는 입춘 시각 자료를 찾지 못했어요.', '입춘 전에 태어났으면 전년도로 계산해요.', '모름을 고르면 두 해를 모두 계산해요.'),
    privacy: say('날짜와 시각은 입춘 전후를 정할 때만 쓰고 저장하지 않아요.')
  };

  // ── 나침반 측정 ───────────────────────────────────────────────────────

  const SENSE = {
    off: say('세 번 재서 평균을 내요.', '값이 오지 않으면 아래에서 직접 골라 주세요.'),
    asking: say('나침반 값을 기다리고 있어요.', '권한을 물으면 허용을 눌러 주세요.'),
    how: say('문을 등지고 서서 폰을 눕혀 주세요.', '폰 윗부분이 앞을 향하게 해 주세요.', '철문 바로 앞에서는 값이 흔들릴 수 있어요.'),
    retry: say('세 값의 차이가 너무 커요.', '자리를 조금 옮겨 처음부터 다시 재 주세요.'),
    tilted: polish('폰을 조금 더 눕혀 주세요.'),
    stale: polish('새 값이 아직 오지 않았어요. 잠시 뒤에 다시 눌러 주세요.'),
    fail: {
      denied: say('방향 센서를 쓸 권한이 없어요.', '아래에서 방향을 직접 골라 주세요.'),
      silent: say('이 기기에서는 나침반 값을 받지 못했어요.', '아래에서 방향을 직접 골라 주세요.'),
      unsupported: say('이 브라우저는 방향 센서를 지원하지 않아요.', '아래에서 방향을 직접 골라 주세요.'),
      giveup: say('여러 번 재도 값이 흔들려요.', '이 값은 쓰지 않을게요.', '지도에서 각도를 재거나 8방위로 골라 주세요.')
    }
  };

  // ── 예시 집 ───────────────────────────────────────────────────────────

  const EXAMPLE = {
    badge: '예시 집',
    text: say('실제 집이 아니라 보여드리려고 만든 집이에요.', '점수와 판정은 실제 계산 결과예요.')
  };

  // ── 잠금과 상품 ───────────────────────────────────────────────────────
  // 유료 안내 문구는 결과와 상관없이 같다. 가격과 잠금 범위는 app.js의 PAYWALL에 있다.

  const LOCK = {
    evidence: { title: '판정 근거와 출처', text: '항목마다 적용한 규칙과 출처를 적어 두었어요.' },
    remedies: { title: '비보 처방', text: '돈이 들지 않는 방법만 모았어요.' },
    cta: '전체 리포트 알아보기',
    same: '결제해도 점수와 판정은 바뀌지 않아요.',
    blockedTitle: '지금은 구매할 수 없어요',
    blockedText: '확정하지 못한 항목이 있어요. 불확실한 결과는 팔지 않아요.'
  };

  // ── 같은 집을 되풀이해 잴 때 (PRD 10.2) ─────────────────────────────────
  // PRD의 "같은 입력이면 결과는 바뀌지 않습니다"를 화면 문체에 맞춰 해요체로 적었다.
  const REPEAT = {
    title: '같은 입력이면 결과는 바뀌지 않아요',
    text: (count) => say(`오늘 이 집을 ${count}번 쟀어요.`, '다시 재지 않아도 이 결과를 그대로 볼 수 있어요.'),
    rest: polish('오늘은 이 집에 유료 안내를 띄우지 않아요.'),
    blockedTitle: '아직 확정하지 못한 항목이 있어요'
  };

  const PRODUCTS = typeof module === 'object' && module.exports
    ? require('../../server/offline-demo').products : catalog.products;
  const paid = typeof module === 'object' && module.exports
    ? require('../../server/evidence')({ DIRS, polish, say, topic, and, be, dirNames, CELL_NAME, SHAPE }) : {};
  return {
    ...paid, polish, josa, NOTICE_START, NOTICE_RESULT,
    RULE_NAME, SEX_NAME, KITCHEN_CAVEAT,
    headline, verdictTag, inputText, reasonText, fixText, fixSteps, groupText, flags,
    SHAPE, SHAPE_GUIDE, SHAPE_MANUAL, SHAPE_STATE, ANSWER, shapeSummary,
    CELL_NAME, STAR_INFO, starLine, inputSummary,
    TERMS, SCORE_GUIDE, SUM_GUIDE, SUM_NONE, MAP_GUIDE, LIMITS_FREE, DECIDE, SAME_RESULT,
    IPCHUN, SENSE, EXAMPLE, LOCK, REPEAT, PRODUCTS
  };
});
