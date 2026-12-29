'use strict';

// 전체 리포트에서만 쓰는 문장과 출처. 서버의 정적 파일 목록에 넣지 않는다.
module.exports = function evidence({ DIRS, polish, say, topic, and, be, dirNames, CELL_NAME, SHAPE }) {
  const PAPER = '천인호, 「양택풍수의 택지론과 현대적 의미」, 『한국민족문화』 77, 2020';
  const FROM_PAPER = '논문에 실린 한문 원문을 확인했어요. 원전 책은 직접 보지 못했어요.';
  const SOURCES = {
    S1: { name: '『유설』·『양택십서』·『산림경제』의 네 방향 땅 모양', via: PAPER + ', 440~443쪽', level: '원문', check: FROM_PAPER },
    S2: { name: '『산림경제』 「복거」의 배산임수', via: PAPER + ', 450쪽', level: '원문', check: FROM_PAPER },
    S3: { name: '『유설』·『산림경제』 등의 전저후고', via: PAPER + ', 456쪽', level: '원문', check: FROM_PAPER },
    S4: { name: '산과 물, 앞의 트임에 대한 현대적 해석', via: PAPER + ', 459~460쪽', level: '논문 해석', check: '원전이 아니라 논문 저자의 해석이에요.' },
    S5: { name: '『산림경제』의 충파(정면으로 오는 길)', via: PAPER + ', 452~453쪽', level: '원문', check: FROM_PAPER },
    S6: { name: '양택삼요의 문·주·조 배합', via: '한국민족문화대백과사전 「양택」', level: '2차 자료', check: '백과사전으로 확인했어요. 원전과 대조하지 못했어요.' },
    S7: { name: '『양택삼요』의 한계에 대한 연구', via: '박정해, 「『양택삼요』의 논리구성과 한계」, 『역사와 융합』, 2024', level: '초록', check: '논문 초록만 확인했어요.' },
    S8: { name: '『팔택명경』의 대문 규칙과 옮기는 순서', via: '『팔택명경』을 인용한 블로그 글', level: '2차 자료', check: '검색 결과로만 확인했어요. 원전과 대조하지 못했어요.' },
    S9: { name: '팔택 8방위 표', via: '대기원(大紀元)에 실린 8방위 표', level: '2차 자료', check: '표를 직접 읽었어요. 원전과 대조하지 못했어요.' },
    S10: { name: '본명괘 남녀 공식', via: '봉황망(鳳凰網)에 실린 글', level: '2차 자료', check: '원전과 대조하지 못했어요.' },
    S11: { name: '여덟 별의 순서', via: '중국어권 팔택 해설 글', level: '2차 자료', check: '검색 요약으로만 확인했어요. 원래 글은 찾지 못했어요.' },
    S12: { name: '순위합 가중 방식', via: 'Decision Analysis, 2022', level: '2차 자료', check: '검색 결과로만 확인했어요.' }
  };
  const sourceLine = (id) => `${SOURCES[id].name}: ${SOURCES[id].via} (${SOURCES[id].level})`;

  const RULE_QUESTION = {
    R1: '현관이 본명괘의 길방에 있는지 봐요.',
    R2: '안방이 현관과 같은 무리인지 봐요.',
    R3: '부엌이 현관과 같은 무리인지 봐요.'
  };

  /** 근거 2줄: 이론 규칙. */
  function ruleText(v) {
    const question = RULE_QUESTION[v.rule_id];
    if (v.status === 'undecided') return say(question, '지금 입력으로는 이 규칙을 적용할 수 없어요.');
    if (v.status === 'luck_only') {
      return say(question, '가능한 경우를 모두 계산했어요.',
        `어느 경우든 전통 규칙에 ${v.luck === '길' ? '맞는' : '어긋나는'} 배치예요.`, '별 이름과 점수는 정할 수 없어요.');
    }
    const d = v.detail;
    const base = v.rule_id === 'R1' ? d.guas[0] : d.door.dirs[0];
    const target = v.rule_id === 'R1' ? d.door.dirs[0] : d[v.rule_id === 'R2' ? 'main' : 'kitchen'].dirs[0];
    const a = DIRS[base];
    const b = DIRS[target];
    let compare;
    if (base === target) compare = [`두 괘가 모두 ${be(a.gua)}.`, `${topic(a.gua)} ${a.group} 무리예요.`];
    else if (a.group === b.group) compare = [`${and(a.gua)} ${topic(b.gua)} 모두 ${a.group} 무리예요.`];
    else compare = [`${topic(a.gua)} ${a.group} 무리예요.`, `${topic(b.gua)} ${b.group} 무리예요.`, '두 무리가 서로 달라요.'];
    return say(question, ...compare,
      `8방위 표에서 ${v.star}에 해당해요.`,
      `${topic(v.star)} ${v.luck === '길' ? '길한' : '흉한'} 쪽 별이에요.`,
      `종합 점수에는 ${v.weight}배로 들어가요.`);
  }

  const details = {
    f1: {
      rule: ['뒤에 언덕이 있으면 현무(뒤쪽 땅)를 갖췄다고 봐요.'], meaning: ['뒤가 북쪽이면 겨울 찬바람을 막아 준다고 풀이해요.']
    },
    f2: {
      rule: ['앞에 못이 있으면 주작(앞쪽 땅)을 갖췄다고 봐요.'], meaning: ['앞이 트이면 햇빛이 잘 들고 전망이 좋다고 풀이해요.']
    },
    f3: {
      rule: ['앞이 낮고 뒤가 높은 땅을 전저후고라고 해요.'], meaning: ['빗물이 집 앞으로 빠지는 땅으로 풀이해요.', '이 풀이는 서비스가 정했어요.']
    },
    f4: {
      rule: ['왼쪽에 흐르는 물을 청룡(왼쪽 땅)이라고 해요.', '오른쪽에 긴 길을 백호(오른쪽 땅)라고 해요.'], meaning: ['물과 길이 가까운 자리로 풀이해요.']
    },
    f5: {
      rule: ['정면으로 곧장 오는 길을 충파라고 해요.', '전통 규칙에서는 피하는 자리예요.'], meaning: ['전조등 빛과 소음이 들어오기 쉬운 자리로 풀이해요.']
    }
  };
  const BAESAN = say('뒤의 언덕과 앞의 물을 함께 갖춘 배치를 배산임수라고 해요.', '『산림경제』가 뛰어난 곳으로 꼽은 배치예요.');

  // ── 비보 처방 (PRD 5.11) ──────────────────────────────────────────────


  const FREE = '돈이 들지 않아요. 지금 있는 것으로 할 수 있어요.';

  const B1_EFFECT = {
    r2_good: ['옮기면 안방 항목이 길로 바뀌어요.', '길방이 현관과 같은 무리이기 때문이에요.'],
    r2_bad: ['이 처방은 본명괘만 기준으로 삼아요.', '옮기면 안방 항목은 흉으로 계산돼요.',
      '길방이 현관과 다른 무리이기 때문이에요.', '두 기준이 엇갈리니 참고만 해 주세요.'],
    unknown: ['현관 판정을 확정하지 못했어요.', '그래서 안방 항목이 어떻게 바뀔지 알 수 없어요.']
  };

  /** 처방 하나를 { title, lines: [이름, 문장 배열][] }로 바꾼다. */
  function remedyText(r) {
    const wrap = (title, ...lines) => ({ title: polish(title), lines, source_ids: r.source_ids });
    if (r.id === 'B1' && r.kind === 'undecided') {
      return wrap('잠자리 처방은 아직 정할 수 없어요',
        ['이유', say('본명괘가 두 가지라 길방을 정할 수 없어요.')],
        ['해결 방법', say('입춘 전후를 확인하면 볼 수 있어요.')]);
    }
    if (r.id === 'B1' && r.kind === 'keep') {
      return wrap('잠자리는 그대로 두기',
        ['처방', say('안방이 이미 본명괘의 길방에 있어요.', '방을 옮기지 않아도 돼요.')],
        ['참고', say('안방 항목이 흉인 까닭은 현관과 무리가 다르기 때문이에요.')],
        ['근거', say('대문을 고치기 어려우면 방을 본다는 순서를 따랐어요.')]);
    }
    if (r.id === 'B1') {
      const starred = r.targets[0].star !== null;
      const list = starred
        ? r.targets.map((t) => `${DIRS[t.dir].name}쪽(${t.star})`).join(', ')
        : dirNames(r.targets.map((t) => t.dir)) + '쪽';
      return wrap('잠자리를 길방으로 옮기기',
        ['처방', say('본명괘의 길방에 있는 방으로 잠자리를 옮겨 보세요.', `길방은 ${list}이에요.`,
          starred ? '앞에 적은 방위부터 살펴보세요.' : null,
          r.cells.length ? `격자에서는 ${r.cells.map((c) => CELL_NAME[c]).join(', ')} 칸이에요.` : null)],
        ['바뀌는 점', say(...B1_EFFECT[r.effect])],
        ['비용', say(FREE)],
        ['근거', say('대문을 고치기 어려우면 방을 본다는 순서를 따랐어요.')]);
    }
    if (r.id === 'B2') {
      return wrap('방을 옮기기 어려울 때',
        ['처방', say('지금 방 안에서 침대를 길방 쪽 벽으로 옮겨 보세요.',
          `길방은 방 한가운데에서 볼 때 ${dirNames(r.targets.map((t) => t.dir))}쪽이에요.`,
          '창문과 대피 공간, 완강기 앞은 막지 말아 주세요.')],
        ['비용', say(FREE)],
        ['근거', say('방도 어려우면 잠자리를 본다는 순서를 따랐어요.','집 전체 규칙을 방 하나에 적용한 것은 서비스가 정한 방식이에요.')]);
    }
    if (r.id === 'B3') {
      return wrap('정면으로 길이 올 때',
        ['처방', say('길 쪽 창에 있는 커튼을 쳐 보세요.', '침대와 책상은 그 창에서 떼어 놓아 보세요.')],
        ['비용', say(FREE)],
        ['근거', say('『산림경제』는 정면으로 오는 길을 피하는 자리로 봐요.', '빛과 소음을 줄이는 방법은 서비스가 정했어요.')]);
    }
    if (r.id === 'B4') {
      return wrap('뒤가 비어 있을 때',
        // 창문, 대피 공간, 완강기를 막는 처방은 금지다. (PRD 5.11)
        ['처방', say('집에 있는 화분을 뒤쪽 창가로 옮겨 보세요.', '창문을 여닫는 데 걸리지 않게 놓아 주세요.',
          '대피 공간과 완강기 앞은 비워 주세요.', '화분이 없으면 하지 않아도 돼요.')],
        ['비용', say(FREE)],
        ['근거', say('『산림경제』는 갖추지 못한 쪽을 나무로 대신한다고 적었어요.', '원문에는 마당에 심는 나무로 나와요.', '화분으로 바꾼 것은 서비스가 정한 방식이에요.')]);
    }
    if (r.id === 'B5') {
      return wrap('앞이 막혀 있을 때',
        ['처방', say('큰 창 앞에 둔 짐과 가구를 치워 보세요.')],
        ['비용', say(FREE)],
        ['근거', say('앞이 트인 자리를 좋게 보는 규칙을 따랐어요.', '집 안에 적용한 것은 서비스가 정한 방식이에요.')]);
    }
    return wrap('부엌은 처방 없음',
      ['이유', say('부엌은 옮기기 어려워요.', '원전끼리 기준도 달라요.', '근거가 부족한 처방은 내지 않아요.')]);
  }
  const NO_REMEDY = polish('지금 입력에서는 바꿔 볼 항목이 없어요.');
  const FIRST_REMEDY = polish('하나만 고른다면 맨 위 처방부터 해 보세요.');

  const LIMITS = [
    { text: say('점수와 가중치는 서비스가 정한 값이에요.', '원전에는 길흉과 순서만 있어요.'), source_ids: ['S11', 'S12'] },
    { text: say('동사택과 서사택은 현관을 기준으로 정했어요.', '집의 좌(집이 등진 방향)로 정하는 설명도 있어요.', '기준을 바꾸면 결과가 달라질 수 있어요.'), source_ids: ['S6', 'S8'] },
    { text: say('부엌은 현관과의 배합으로 봤어요.', '부엌을 흉방에 두라는 설명도 있어요.', '그 기준에서는 부엌 결과가 반대로 나와요.'), source_ids: ['S6', 'S9'] },
    { text: say('『양택삼요』를 비판한 연구도 있어요.', '재는 위치와 안방·부엌의 기준이 일정하지 않다는 지적이에요.'), source_ids: ['S7'] },
    { text: say('본명괘의 한 해는 입춘에 시작한다고 봤어요.', '이 기준은 원전에서 아직 확인하지 못했어요.'), source_ids: ['S10'] },
    { text: say('집은 똑같은 크기의 9칸으로 나눴어요.', '가로와 세로가 많이 다른 집은 결과가 다를 수 있어요.', '이 방식은 서비스가 정했어요.'), source_ids: [] }
  ];

  for (const id of Object.keys(SHAPE)) Object.assign(SHAPE[id], details[id]);
  return { SOURCES, sourceLine, ruleText, BAESAN, remedyText, NO_REMEDY, FIRST_REMEDY, LIMITS };
};
