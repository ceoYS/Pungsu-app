'use strict';

const App = require('../app/js/app');
const Calc = require('../app/js/calc');
const T = require('../app/js/templates');
const { rooms, houses } = require('../app/js/catalog');
const { prepare } = require('./products');

// prepare를 거친 숫자, 달력 날짜, 열거형과 서버 문장만 사용한다.
function layoutView(input, plan) {
  const h = input.houses[0];
  const name = r => r.room === 'main' ? '안방' : rooms[r.room];
  const grid = T.CELL_NAME.map((label, i) => {
    const room = plan.rooms.find(r => r.cell === i);
    const original = [h.cellDoor === i && '현관', h.cellMain === i && '안방', h.cellKitchen === i && '부엌']
      .filter(Boolean);
    if (room && room.room !== 'main') original.push(name(room));
    return `<div class="cell ${room && room.luck === '길' ? 'good' : ''}"><span>${original.join(' · ') || label}</span>
      ${room ? `<b>${room.use}</b><small>${Calc.DIRS[room.dir].name} · ${room.star} · ${room.luck}</small>` : ''}</div>`;
  }).join('');
  const cards = plan.rooms.map(r => {
    const dir = Calc.DIRS[r.dir];
    const basis = r.fixed ? '화장실이나 현관·화구가 있는 칸은 그대로 둬요.'
      : r.use === '잠자리' ? '길방 중에서 잠자리를 먼저 정해요. 현재 안방이 길방이면 그대로 둬요.'
      : r.use === '책상' ? '잠자리를 정한 뒤에 남은 길방 중 한 곳이에요.'
      : r.use === '현재 책상' ? '따로 쓸 길방이 없어 책상은 현재 자리에 둬요.'
      : r.use === '현재 안방' ? '현재 안방이에요. 옮기기 어렵다면 지금 자리를 유지해도 돼요.'
      : '길방을 먼저 쓰고 남은 칸이라 수납 후보로 뒀어요.';
    return `<section class="card"><h3>${T.CELL_NAME[r.cell]} · ${name(r)}<span class="tag plain">${r.use}</span></h3>
      <dl class="lines"><dt>입력값</dt><dd>본명괘 ${Calc.DIRS[input.gua].gua} · 현관 방향 ${h.heading}도 · ${dir.name}쪽(${dir.gua})</dd>
      <dt>규칙</dt><dd>본명괘 행과 ${dir.name}쪽 열이 만나는 칸을 봐요. 결과는 ${T.josa(r.star, '이에요', '예요')}.<br>${basis}</dd>
      <dt>출처</dt><dd>${r.source_ids.map(T.sourceLine).join('<br>')}<br>책상과 수납 배정은 서비스가 정했어요.</dd></dl></section>`;
  }).join('');
  return `<h2>어느 자리를 먼저 쓸까요?</h2>
    <p class="sub">본명괘로 본 배치안이에요. 현관을 기준으로 본 안방 판정과 다를 수 있어요.</p>
    <div class="grid3 arrangement">${grid}</div>
    <p class="note">기존 잠자리가 길방이면 우선해요. 그 외에는 별 점수가 높은 길방부터 봐요. 점수가 같으면 북쪽부터 시계 방향으로 봐요.</p>
    <h4>어떤 순서로 옮길까요?</h4><ol class="flow">${plan.steps.map(x => '<li>' + x + '</li>').join('')}</ol>
    <p class="flag">창문과 현관, 대피 공간, 완강기 앞은 비워 두세요. 가스·전기 설비는 옮기지 마세요.</p>
    <h4>각 칸은 어떻게 정했나요?</h4>${cards}`;
}

function comparison(input, results, days) {
  const row = (label, get) => `<tr><th scope="row">${label}</th>${results.map((res, i) => '<td>' + get(res, i) + '</td>').join('')}</tr>`;
  const heads = houses.map(n => '<th scope="col">' + n + '</th>').join('');
  const rules = ['R1', 'R2', 'R3'].map((key, i) => row(key + '<br>' + T.RULE_NAME[key], res => {
    const v = res.reports[0].verdicts[i];
    return `${v.luck} · ${v.star}<br>${v.score}점`;
  })).join('');
  const shape = Calc.SHAPE_IDS.map((key, i) => row(T.SHAPE[key].name, res => T.SHAPE_STATE[res.shape.items[i].state].text)).join('');
  const dateRows = days.map(day => `<tr><th scope="row">${day.date.slice(0, 4)}<br>${day.date.slice(5)}</th>
    <td>${day.lunarDay}일<br>${day.hand ? day.hand + '쪽' : '없음'}</td>
    ${day.groups.map(g => '<td>' + g + '</td>').join('')}</tr>`).join('');
  return `<h2>세 집은 어디가 다를까요?</h2>
    <p class="sub">본명괘 ${Calc.DIRS[input.gua].gua} 기준이에요. 입력하신 순서로 놓았어요.</p>
    <table class="compare"><thead><tr><th>항목</th>${heads}</tr></thead><tbody>
    ${row('현관 방향', r => r.heading.value + '도')}${rules}
    ${row('주변 형세', r => r.shape.checked ? r.shape.checked + '개 중<br>' + r.shape.met + '개 충족' : '판정 불가')}${shape}</tbody></table>
    <p class="note">부엌은 ${T.KITCHEN_CAVEAT}<br>형세는 직접 보고 답한 내용이에요. 방위 점수에는 넣지 않아요.</p>
    <h4>이사 날짜는 언제가 좋을까요?</h4>
    <p class="lines">${input.period.from} ~ ${input.period.to}<br>지금 집에서 본 방향 · ${input.period.directions.map((d, i) => houses[i] + ' ' + d + '쪽').join(' / ')}</p>
    <div class="box"><p>손 없는 날은 팔택법과 별개의 민속이에요. 음력 날짜의 끝자리가 9나 0이면 손이 없다고 봐요.</p>
    <p><b>방향별 풀이 · 출처 미확인</b><br>끝자리가 1·2면 동쪽, 3·4면 남쪽, 5·6이면 서쪽, 7·8이면 북쪽으로 봤어요. 이사 방향과 같은지 표시했어요.</p></div>
    <p class="note">출처 · 달력 사이트 dallyeok.com의 손 없는 날 자료(2차 자료). 음력 날짜는 한국천문연구원 달력자료로 계산했어요. 공식 발표 전 자료가 포함돼 있어요.</p>
    <table class="compare dates"><thead><tr><th>양력</th><th>음력<br>손 방향</th>${heads}</tr></thead><tbody>${dateRows}</tbody></table>`;
}

function render(input) {
  const { results, layout, days } = prepare(input);
  const special = layout ? layoutView(input, layout) : comparison(input, results, days);
  const details = results.map((result, i) => {
    const h = input.houses[i];
    const text = App.paidBody(h, result);
    return `<section class="house-detail"><h2>${layout ? '우리 집' : houses[i]} · 판정 근거와 비보</h2>
      <p class="inputs">현관 방향 ${h.heading}도 · 현관 ${T.CELL_NAME[h.cellDoor]} · 안방 ${T.CELL_NAME[h.cellMain]} · 부엌 ${T.CELL_NAME[h.cellKitchen]}</p>
      ${text}</section>`;
  }).join('');
  return special + details + '<p class="foot">' + T.NOTICE_RESULT + '</p>';
}

module.exports = { render };
