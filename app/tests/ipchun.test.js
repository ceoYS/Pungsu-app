/* 입춘 시각표와 생년 단계 시험. 실행: node app/tests/ipchun.test.js */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Calc = require('../js/calc.js');
const Ipchun = require('../js/ipchun.js');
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

console.log('입춘 시각표');

test('1950~2028년이 빠짐없이 있고 날짜는 2월 3~5일이다', () => {
  for (let year = 1950; year <= 2028; year += 1) assert.ok(Ipchun.at(year), String(year));
  Object.entries(Ipchun.TABLE).forEach(([year, text]) => assert.match(text, /^02-0[345] ([01]\d|2[0-3]):[0-5]\d$/, year));
});

test('이웃한 두 해의 간격이 1태양년(365일 5시간 49분 안팎)이다', () => {
  // 옮겨 적다 틀리면 여기서 걸린다. 행성의 영향으로 해마다 십몇 분씩은 달라진다.
  const instant = (year) => {
    const [, month, day, hour, minute] = /^(\d\d)-(\d\d) (\d\d):(\d\d)$/.exec(Ipchun.TABLE[year]).map(Number);
    return Date.UTC(year, month - 1, day, hour, minute) / 60000;
  };
  for (let year = 1951; year <= 2028; year += 1) {
    const extra = instant(year) - instant(year - 1) - 365 * 1440;
    assert.ok(extra >= 335 && extra <= 362, `${year}: 365일 ${extra}분`);
  }
  const two = instant(1950) - instant(1948) - 2 * 365 * 1440;
  assert.ok(two >= 2 * 335 && two <= 2 * 362, `1948~1950: ${two}분`);
});

test('한국천문연구원 달력자료의 값과 같다', () => {
  // https://astro.kasi.re.kr/life/post/calendarData?search_year=YYYY 에서 직접 읽은 값
  const kasi = { 2021: '02-03 23:59', 2022: '02-04 05:51', 2023: '02-04 11:43', 2024: '02-04 17:27',
    2025: '02-03 23:10', 2026: '02-04 05:02', 2027: '02-04 10:46', 2028: '02-04 16:31' };
  Object.entries(kasi).forEach(([year, want]) => {
    const found = Ipchun.at(Number(year));
    assert.equal(`${found.day} ${found.time}`, want);
    assert.equal(found.source, 'kasi');
  });
});

test('두 기관의 값이 모두 있는 해는 일본 국립천문대 역요항과도 같다', () => {
  const naoj = { 2005: '02-04 02:43', 2012: '02-04 19:22', 2017: '02-04 00:34', 2021: '02-03 23:59',
    2024: '02-04 17:27', 2025: '02-03 23:10', 2027: '02-04 10:46' };
  Object.entries(naoj).forEach(([year, want]) => assert.equal(Ipchun.TABLE[year], want, year));
});

test('1955~1961년은 그때 한국 표준시(UTC+8:30)에 맞춰 30분을 뺀다', () => {
  assert.deepEqual([1954, 1955, 1961, 1962].map((y) => Ipchun.at(y).time), ['17:31', '22:48', '09:53', '16:18']);
  assert.deepEqual([1954, 1955, 1961, 1962].map((y) => Ipchun.at(y).shifted), [false, true, true, false]);
  for (let year = 1955; year <= 1961; year += 1) assert.equal(Ipchun.at(year).day, Ipchun.TABLE[year].slice(0, 5));
});

test('출처는 해마다 정해져 있고 화면 문장에 나온다', () => {
  [[1999, 'naoj', '일본 국립천문대'], [2000, 'kasiDays', '한국천문연구원 특일 정보'], [2021, 'kasi', '한국천문연구원 달력자료']]
    .forEach(([year, key, name]) => {
      const found = Ipchun.at(year);
      assert.equal(found.source, key);
      assert.ok(T.IPCHUN.at(year, found).join(' ').includes(name));
    });
});

console.log('전후 판정');

test('입춘 전날, 당일, 다음 날: 2000년생 (PRD 12)', () => {
  assert.equal(Ipchun.judge(2000, '02-03', null), 'before');
  assert.equal(Ipchun.judge(2000, '02-04', '21:39'), 'before');
  assert.equal(Ipchun.judge(2000, '02-04', '21:40'), 'after');
  assert.equal(Ipchun.judge(2000, '02-05', null), 'after');
  // effectiveYear()는 그대로다. 받은 값으로 계산할 해를 정한다
  assert.deepEqual(['before', 'after', 'unknown'].map((x) => Calc.effectiveYear(2000, x)), [[1999], [2000], [2000, 1999]]);
});

test('2월 2일까지는 어느 해든 입춘 전이다', () => {
  for (let year = Calc.YEAR_MIN; year <= 2028; year += 1) assert.equal(Ipchun.judge(year, Ipchun.EARLY, null), 'before');
});

test('당일인데 시각이 없거나 읽을 수 없으면 정하지 않는다', () => {
  [null, undefined, '', '11', '24:00', '11:60', 'x'].forEach((time) => assert.equal(Ipchun.judge(1990, '02-04', time), null, String(time)));
  assert.equal(Ipchun.judge(1990, '02-04', 'unknown'), 'unknown');
  assert.equal(Ipchun.judge(1990, '02-04', '00:00'), 'before');
  assert.equal(Ipchun.judge(1990, '02-04', '23:59'), 'after');
});

test('표에 없는 해나 모르는 날은 지어내지 않는다', () => {
  [1900, 1947, 1949, 2029].forEach((year) => {
    assert.equal(Ipchun.at(year), null);
    assert.equal(Ipchun.judge(year, '02-04', '12:00'), null);
  });
  assert.equal(Ipchun.at(null), null);
  assert.equal(Ipchun.at('constructor'), null);
  ['02-06', '01-20', '', null].forEach((day) => assert.equal(Ipchun.judge(1990, day, '12:00'), null, String(day)));
});

console.log('생년 단계');

const YEAR = 2026;
function drive(state, ...steps) {
  steps.forEach(([name, val]) => {
    const target = App.act(state, name, val === undefined ? '' : String(val));
    if (target) state.screen = App.guard(state, target);
  });
  return App.view(state);
}
/** 생년 단계 앞까지 간 상태. PRD 5.12 예 1의 집이다. */
function atBirth(year) {
  const s = App.createState(null, YEAR);
  drive(s, ['agree'], ['go', 'heading'], ['method', 'compass'], ['angle', '352'], ['next'],
    ['cell', 1], ['cell', 6], ['cell', 2], ['next'], ['year', year], ['sex', 'male'], ['early', 'yes']);
  assert.equal(s.screen, 'birth');
  return s;
}
const ASK = '그해 입춘보다 먼저 태어났나요?';

test('1990년 1월 20일생은 전후를 묻지 않고 2점이 나온다 (PRD 5.12 예 4)', () => {
  const s = atBirth(1990);
  const html = drive(s, ['birthDay', '01-01']);
  assert.equal(s.draft.ipchun, 'before');
  assert.ok(!html.includes(ASK));
  assert.ok(html.includes('입춘 전에 태어나서 1989년으로 계산해요.'));
  assert.ok(html.includes('1990년 입춘은 2월 4일 11시 14분이에요.') && html.includes('출처: 일본 국립천문대'));
  const result = drive(s, ['next'], ['shape', 'f1:no'], ['shape', 'f2:no'], ['shape', 'f5:yes'], ['next']);
  assert.equal(s.screen, 'preview');
  assert.match(result, /<div class="score">2<small>점/);
});

test('날을 고르지 않으면 넘어가지 못한다', () => {
  const s = atBirth(1990);
  drive(s, ['next']);
  assert.equal(s.screen, 'birth');
  assert.equal(s.error, '태어난 날을 골라 주세요.');
});

test('입춘 당일에만 시각을 묻고, 분 단위로 가른다', () => {
  const s = atBirth(1990);
  assert.ok(!drive(s, ['birthDay', '02-03']).includes('id="time"'));
  assert.ok(!drive(s, ['birthDay', '02-05']).includes('id="time"'));
  assert.equal(s.draft.ipchun, 'after');
  assert.ok(drive(s, ['birthDay', '02-04']).includes('id="time"'));
  assert.equal(s.draft.ipchun, null);
  drive(s, ['next']);
  assert.match(s.error, /태어난 시각/);
  [['11:13', 'before'], ['11:14', 'after'], ['', null], ['unknown', 'unknown']].forEach(([time, want]) => {
    drive(s, ['birthTime', time]);
    assert.equal(s.draft.ipchun, want, time);
  });
  assert.ok(App.view(s).includes('시각을 모르면 1990년과 1989년을 모두 계산해요.'));
  drive(s, ['next']);
  assert.equal(s.screen, 'shape');
});

test('태어난 해를 고치면 그해 입춘으로 다시 정한다', () => {
  const s = atBirth(1984); // 1984년 입춘은 2월 5일 0시 19분
  drive(s, ['birthDay', '02-04']);
  assert.equal(s.draft.ipchun, 'before');
  drive(s, ['year', '1985']); // 1985년 입춘은 2월 4일이라 시각이 필요하다
  assert.equal(s.draft.ipchun, null);
  drive(s, ['birthTime', '07:00']);
  assert.equal(s.draft.ipchun, 'after');
});

test('아니오로 바꾸면 고른 날과 시각을 버린다', () => {
  const s = atBirth(1990);
  drive(s, ['birthDay', '02-04'], ['birthTime', '09:00'], ['early', 'no']);
  assert.deepEqual([s.birthDay, s.birthTime, s.draft.ipchun], [null, null, null]);
  drive(s, ['next']);
  assert.equal(s.screen, 'shape');
});

test('표에 없는 해의 2월 3~5일만 전후를 묻는다', () => {
  const s = atBirth(1949);
  assert.ok(!drive(s, ['birthDay', '01-01']).includes(ASK));
  assert.equal(s.draft.ipchun, 'before');
  const html = drive(s, ['birthDay', '02-04']);
  assert.ok(html.includes(ASK) && html.includes(T.IPCHUN.noTable[0]));
  drive(s, ['next']);
  assert.match(s.error, /입춘 전인지 후인지/);
  drive(s, ['ipchun', 'after'], ['next']);
  assert.equal(s.screen, 'shape');
});

test('생일과 시각은 저장하지 않고, 단계를 넘기거나 화면을 떠나면 버린다', () => {
  const kept = new Map();
  const area = { getItem: (k) => (kept.has(k) ? kept.get(k) : null), setItem: (k, v) => { kept.set(k, String(v)); }, removeItem: (k) => { kept.delete(k); } };
  const store = App.createStore({ localStorage: area, sessionStorage: area });
  const s = atBirth(1990);
  drive(s, ['birthDay', '02-04'], ['birthTime', '09:07']);
  store.save(s);
  const written = [...kept.values()].join(' ');
  assert.ok(written.includes('"ipchun":"before"'));
  assert.ok(!/02-04|09:07|birthDay|birthTime/.test(written));
  assert.ok(!/02-04|09:07/.test(JSON.stringify(App.toInput(s.draft))));
  drive(s, ['next']);
  assert.deepEqual([s.birthDay, s.birthTime, s.draft.ipchun], [null, null, 'before']);
  // 돌아오면 전에 정한 전후만 남아 있고, 다시 고르지 않아도 넘어갈 수 있다
  assert.equal(App.visit(s, 'birth'), 'birth');
  assert.ok(App.view(s).includes('입춘 전 출생으로 계산하고 있어요.'));
  drive(s, ['birthDay', '02-05']);
  assert.equal(App.visit(s, 'plan'), 'plan');
  assert.equal(s.birthDay, null);
});

test('여러 해와 날의 화면 문장이 문체 기준을 지킨다', () => {
  let views = 0;
  [1900, 1949, 1955, 1984, 1990, 2005, 2012, ''].forEach((year) => Ipchun.DAYS.forEach((day) => ['', '09:00', 'unknown'].forEach((time) => {
    const s = atBirth(year);
    const html = drive(s, ['birthDay', day], ['birthTime', time]);
    const text = html.replace(/<[^>]+>/g, ' ');
    assert.ok(!/undefined|NaN|\[object|null/.test(html), `${year} ${day} ${time}`);
    assert.ok(!/니다|다양한|활용|만약|바랍니다|로부터|에 의해/.test(text), `${year} ${day} ${time}`);
    assert.ok(!/[\u3040-\u30ff\u3400-\u9fff]/.test(text), `${year} ${day} ${time}`);
    views += 1;
  })));
  assert.equal(views, 96);
});

test('브라우저가 app.js보다 먼저 시각표를 불러온다', () => {
  const page = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const at = (file) => page.indexOf(`src="js/${file}.js"`);
  assert.ok(at('ipchun') > 0 && at('ipchun') < at('app'));
});

console.log(`\n${passed}개 통과, ${failed}개 실패`);
process.exitCode = failed ? 1 : 0;
