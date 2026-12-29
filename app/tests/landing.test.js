/* 랜딩 최종본과 시안 시험. 샘플 값이 실제 계산과 같은지, 디자인·문구 기준을 어기지 않는지 본다. 실행: node app/tests/landing.test.js */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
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

const PAGES = { A: 'landing-a.html', B: 'landing-b.html', C: 'landing-c.html', 최종: 'landing.html' };
const html = {};
Object.keys(PAGES).forEach((k) => { html[k] = fs.readFileSync(path.join(__dirname, '..', PAGES[k]), 'utf8'); });
const each = (fn) => Object.keys(html).forEach((k) => fn(html[k], k));
const textOf = (page) => page.replace(/<style>[\s\S]*?<\/style>/, '').replace(/<[^>]+>/g, ' ');

/** 시안에 적힌 샘플의 정답. 앱의 예시 집을 실제로 계산한다. */
function answers() {
  const evaluate = (patch) => Calc.evaluate(App.toInput(Object.assign({}, App.EXAMPLE, patch))).reports[0];
  const out = {};
  const put = (key, list) => list.forEach((s, n) => { out[`${key}.${n}`] = s; });
  const rep = evaluate({});
  const s = Calc.scoreParts(rep.verdicts);
  out.total = String(rep.totalScore);
  out.headline = T.headline(rep);
  out.sum = `${s.sum} ÷ ${s.weights}`;
  rep.verdicts.forEach((v, i) => {
    out[v.rule_id + '.tag'] = T.verdictTag(v).text;
    out[v.rule_id + '.points'] = String(s.parts[i].points);
    put(v.rule_id + '.input', T.inputText(v, ''));
    put(v.rule_id + '.rule', T.ruleText(v));
    put(v.rule_id + '.source', v.source_ids.map(T.sourceLine));
  });
  rep.luckMap.forEach((m) => {
    out[`cell${m.cell}.dir`] = Calc.DIRS[m.dirs[0]].name;
    out[`cell${m.cell}.luck`] = m.luck;
    out[`cell${m.cell}.star`] = m.star;
  });
  put('B1', T.remedyText(rep.remedies.find((r) => r.id === 'B1')).lines[0][1]);
  [[1989, 'female'], [1990, 'male'], [1990, 'female']].forEach(([birthYear, sex]) => {
    const r = evaluate({ birthYear, sex });
    out[`who.${birthYear}.${sex}.total`] = String(r.totalScore);
    out[`who.${birthYear}.${sex}.R1`] = T.verdictTag(r.verdicts[0]).text;
  });
  const center = evaluate({ cellMain: Calc.CENTER });
  assert.equal(center.totalScore, null);
  put('center', T.reasonText(center.verdicts[1].reason));
  put('centerfix', T.fixText(center.verdicts[1].reason));
  App.PAYWALL.products.forEach((p) => {
    const n = String(p.price).replace(/\B(?=(\d{3})+$)/g, ',');
    out[`price.${p.id}`] = n + '원';
    out[`price.${p.id}.n`] = n;
  });
  return out;
}

test('샘플 값이 모두 실제 계산 결과와 같다', () => {
  const right = answers();
  const least = { A: 45, B: 7, C: 18, 최종: 50 };
  each((page, k) => {
    const found = [...page.matchAll(/data-calc="([^"]+)"[^>]*>([^<]*)</g)];
    assert.ok(found.length >= least[k], `${k}: 표시한 값이 ${found.length}개뿐이다`);
    found.forEach(([, key, text]) => {
      assert.ok(key in right, `${k}: 모르는 값 ${key}`);
      assert.equal(text.replace(/\s+/g, ' ').trim(), right[key], `${k} ${key}`);
    });
  });
});

test('예시 표시, 고지, 데모 안내, 방향 이름이 있다', () => {
  each((page, k) => {
    assert.ok(page.includes('예시'), k);
    assert.ok(page.includes(T.NOTICE_RESULT), k);
    assert.ok(page.includes('실제 결제가 없어요'), k);
    // 시안에는 이름표가 있고, 최종본에는 "시안"이라는 말이 보이지 않는다.
    if (k === '최종') assert.ok(!textOf(page).includes('시안'), k);
    else assert.ok(page.includes(`시안 ${k} · `), k);
    assert.ok(page.includes('준비 중'), k); // 아직 만들지 않은 상품 내용을 감추지 않는다
  });
});

test('첫 화면의 버튼은 하나이고 모든 링크는 앱으로 간다', () => {
  each((page, k) => {
    const first = page.slice(0, page.indexOf('</section>'));
    assert.equal((first.match(/class="cta"/g) || []).length, 1, k);
    const links = [...page.matchAll(/<a\s[^>]*href="([^"]+)"/g)].map((m) => m[1]);
    assert.ok(links.length >= 2, k);
    // 최종본에는 예시 집을 앱에서 여는 글자 링크가 하나 더 있다. 버튼은 모두 앱 시작 화면으로 간다.
    const allowed = k === '최종' ? ['index.html', 'index.html#/example'] : ['index.html'];
    links.forEach((href) => assert.ok(allowed.includes(href), `${k}: ${href}`));
    const buttons = [...page.matchAll(/<a\s+class="cta"\s+href="([^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(buttons, ['index.html', 'index.html'], k);
  });
});

test('외부 요청, 그라디언트, 그림 파일, 이모지가 없다', () => {
  each((page, k) => {
    assert.ok(!/https?:\/\/|@import|url\(|<img|<script/i.test(page), k);
    assert.ok(!/gradient/i.test(page), k);
    assert.ok(!/\p{Extended_Pictographic}/u.test(page), k);
  });
});

test('굵기 3단계 이하, 줄간격, 어절 줄바꿈, 버튼 높이 기준을 지킨다', () => {
  each((page, k) => {
    const weights = new Set([...page.matchAll(/font-weight:\s*(\d+)/g)].map((m) => m[1]));
    assert.ok(weights.size <= 3, `${k}: ${[...weights].join(', ')}`);
    assert.ok(page.includes('word-break: keep-all'), k);
    const body = Number(/body \{[^}]*?line-height:\s*([\d.]+)/.exec(page)[1]);
    assert.ok(body >= 1.55 && body <= 1.75, `${k} 본문 ${body}`);
    const titles = [...page.matchAll(/\n\s*h[12][^{\n]*\{[^}]*?line-height:\s*([\d.]+)/g)].map((m) => Number(m[1]));
    assert.ok(titles.length > 0, k);
    titles.forEach((n) => assert.ok(n >= 1.05 && n <= 1.2, `${k} 제목 ${n}`));
    assert.ok(Number(/\.cta \{[^}]*?min-height:\s*(\d+)px/.exec(page)[1]) >= 44, k);
  });
});

test('금지 문구와 어색한 문체가 없다', () => {
  const banned = /재앙|흉가|사세요|사지 마|계약하세요|입증|죽음|이혼|돈이 모|부자|위험|서두르|지금 안|후기|만 명|누적|1위|보장합니다|펼쳐|선사하|만끽|자리매김|다양한|활용|극대화|여정|시너지|에 의해|로부터|만약|바랍니다|것입니다/;
  each((page, k) => {
    const text = textOf(page).split(T.NOTICE_RESULT).join('');
    const hit = text.match(banned);
    assert.ok(!hit, hit && `${k}: ${hit[0]}`);
    assert.ok(!/니다/.test(text), `${k}: 해요체가 아닌 문장`);
    assert.ok(!/[\u3040-\u30ff\u3400-\u9fff]/.test(text.replace(/[가-힣]\([\u4e00-\u9fff]+\)/g, '')), `${k}: 한자`);
  });
});

console.log('랜딩 최종본');

const css = fs.readFileSync(path.join(__dirname, '..', 'css', 'app.css'), 'utf8');

test('첫 화면은 결과지, 그다음은 입력 1·2·3, 무료, 유료 순서다', () => {
  const page = html['최종'];
  const order = ['class="sheet"', 'class="path"', 'data-n="1"', 'data-n="2"', 'data-n="3"', 'data-n="4"', '여기부터 유료예요', 'data-n="5"',
    'class="stop in"', 'class="price in"', 'class="never"', 'class="end in"'].map((mark) => page.indexOf(mark));
  assert.ok(order.every((at) => at > 0), order.join(', '));
  assert.deepEqual(order, order.slice().sort((a, b) => a - b));
  assert.ok(order[0] < page.indexOf('</section>'));
});

test('정책 네 가지를 적는다: 근거, 판정 불가면 판매 중단, 물건 안 팖, 준비 중', () => {
  const text = textOf(html['최종']);
  ['출처가 없는 판정은 화면에 내지 않아요.', '구매 버튼도 열리지 않아요.', '부적도 소품도 팔지 않아요.',
    '준비 중인 항목은 아직 만들지 않았어요.', '두 상품이 여는 내용이 같아요.', '결제해도 점수와 판정은 바뀌지 않아요.'
  ].forEach((line) => assert.ok(text.includes(line), line));
  // 앱에서 "준비 중"인 항목이 하나라도 있는 동안에만 맞는 말이다. 다 만들면 이 문장도 고쳐야 한다.
  App.PAYWALL.products.forEach((p) => assert.ok(T.PRODUCTS[p.id].items.some((i) => !i.ready), p.id));
});

test('과정에 적은 입력과 방위 원 그림이 예시 집과 같다', () => {
  const page = html['최종'];
  const { heading, birthYear, sex, cellDoor, cellMain, cellKitchen } = App.EXAMPLE;
  assert.deepEqual([heading, birthYear, sex], [352, 1990, 'male']);
  assert.ok(page.includes(`>${heading}도<`) && page.includes(`>${birthYear}<small>남자<`));
  const plan = [...page.split('class="plan"')[1].split('</div>')[0].matchAll(/<span[^>]*>(?:<b>)?([^<]*)/g)].map((m) => m[1]);
  assert.equal(plan.length, 9);
  assert.deepEqual([plan[cellDoor], plan[cellMain], plan[cellKitchen], plan[Calc.CENTER]], ['현관', '안방', '부엌', '중궁']);
  // 바늘의 두 끝은 중심(140, 146)에서 88과 112만큼 떨어져 있다
  const [, ...ends] = /class="needle" d="M([\d.]+) ([\d.]+) L([\d.]+) ([\d.]+)"/.exec(page).map(Number);
  const rad = heading * Math.PI / 180;
  [140 + 88 * Math.sin(rad), 146 - 88 * Math.cos(rad), 140 + 112 * Math.sin(rad), 146 - 112 * Math.cos(rad)]
    .forEach((want, i) => assert.ok(Math.abs(want - ends[i]) < 0.02, `${ends[i]} ≠ ${want}`));
  // 굵은 테두리의 폭은 경계 양쪽으로 오차 기본값만큼이다. 반지름은 100이다
  const dash = Number(/stroke-dasharray:\s*([\d.]+)/.exec(page)[1]);
  assert.ok(Math.abs(dash - 2 * Calc.DEFAULT_ERROR_DEG * Math.PI / 180 * 100) < 0.02, String(dash));
});

test('.in에는 좌우 여백만 있어서 섹션의 위아래 여백을 덮어쓰지 않는다', () => {
  // 시안 A와 C는 넓은 화면에서 padding: 0 40px가 섹션 여백을 0으로 만든다. 최종본에 옮기지 않는다.
  const rules = [...html['최종'].matchAll(/\.in \{([^}]*)\}/g)].map((m) => m[1]);
  assert.equal(rules.length, 2);
  rules.forEach((rule) => assert.ok(!/padding:|padding-top|padding-bottom/.test(rule), rule));
});

test('글꼴: 외부 파일이 없고, 앱과 랜딩이 같은 글꼴을 400과 600으로만 쓴다', () => {
  assert.ok(!/url\(|https?:|@import/.test(css));
  const face = (text) => /@font-face\s*\{([^}]*)\}/.exec(text)[1].replace(/\s+/g, ' ').trim();
  assert.equal(face(html['최종']), face(css));
  const stack = (text, name) => new RegExp(`--${name}:\\s*(Pretendard[^;]*);`).exec(text)[1];
  assert.equal(stack(html['최종'], 'font'), stack(css, 'body'));
  [css, html['최종']].forEach((text) => {
    const weights = new Set([...text.matchAll(/font-weight:\s*(\d+)/g)].map((m) => m[1]));
    assert.deepEqual([...weights].sort(), ['400', '600']);
  });
});

test('누를 수 있는 것은 모두 44px 이상이다', () => {
  ['cta', 'more'].forEach((name) => {
    const rule = new RegExp(`\\.${name} \\{[^}]*?min-height:\\s*(\\d+)px`).exec(html['최종']);
    assert.ok(rule && Number(rule[1]) >= 44, name);
  });
});

console.log(`\n${passed}개 통과, ${failed}개 실패`);
process.exitCode = failed ? 1 : 0;
