'use strict';

const FengshuiCheckout = (() => {
  const T = FengshuiTemplates;
  const C = FengshuiCalc;
  const options = (values, selected) => Object.entries(values).map(([v, label]) =>
    `<option value="${v}"${v === selected ? ' selected' : ''}>${label}</option>`).join('');
  const select = (name, label, values, selected) =>
    `<label class="entry">${label}<select required name="${name}">${options(values, selected)}</select></label>`;
  const places = Object.fromEntries(T.CELL_NAME.map((label, cell) => [cell, label]).filter(([i]) => i !== C.CENTER));
  const directions = Object.fromEntries(catalog.directions.map(d => [d, d + '쪽']));

  function roomFields(h) {
    const cells = T.CELL_NAME.map((label, i) => {
      if (i === C.CENTER) return '<div class="cell center">가운데<br>방위 없음</div>';
      const original = [h.cellDoor === i && '현관', h.cellMain === i && '안방', h.cellKitchen === i && '부엌'].filter(Boolean);
      return `<label class="cell"><b>${label}</b><span>${original.join(' · ') || '추가 자리'}</span>
        <select name="cell${i}"><option value="">선택 안 함</option>${options(catalog.rooms)}</select></label>`;
    }).join('');
    return `<h4>어떤 방을 더 볼까요?</h4><p class="lines">가운데를 뺀 여덟 칸에서 골라 주세요. 같은 칸에 자리가 둘이면 한 곳만 추가할 수 있어요.</p>
      <div class="grid3 extras">${cells}</div>
      <p class="note">현관·화구와 겹치는 칸과 화장실은 그대로 둬요. 옮길 수 있는 방이 없으면 새 자리를 제안하지 않아요.</p>`;
  }

  function houseFields(i) {
    return `<fieldset class="card candidate"><legend>${catalog.houses[i]}</legend>
      <div class="pair"><label class="entry">현관 방향<select required name="heading">
        <option value="">골라 주세요</option>${C.DIRS.map((d, n) => `<option value="${45 * n}">${d.name} · ${45 * n}도</option>`).join('')}
        <option value="compass">나침반 각도</option><option value="map">지도 각도</option></select></label>
      <label class="entry" hidden>각도<input name="degree" type="number" min="0" max="359.9" step="0.1" inputmode="decimal"></label></div>
      <p class="note">직접 고른 방위는 오차를 확인하지 못해요. 각도로 적으면 오차를 ±5도로 봐요. 지도는 자북 보정을 하지 않아요.</p>
      ${['현관', '안방', '부엌'].map((name, k) => `<label class="entry">${name} 위치<select required name="${['cellDoor', 'cellMain', 'cellKitchen'][k]}"><option value="">칸 선택</option>${options(places)}</select></label>`).join('')}
      <label class="entry" hidden>현관문이 난 벽<select name="wall"></select></label>
      <label class="check"><input type="checkbox" name="irregular">집 모양이 직사각형과 달라요.</label>
      <details><summary>주변 형세 5문항 · 선택</summary><p class="note">${T.SHAPE_MANUAL} ${T.SHAPE_GUIDE.join(' ')}</p>
      ${C.SHAPE_IDS.map(id => select(id, T.SHAPE[id].question, T.ANSWER, 'unknown')).join('')}</details></fieldset>`;
  }

  function compareFields() {
    return `<h4>두 곳을 더 입력해 주세요</h4>
      <p class="lines">첫 집과 같은 기준으로 평면도를 아홉 칸으로 나눠요. 가운데 칸이거나 모르는 자리가 있으면 비교할 수 없어요.</p>
      <p class="note">문은 문짝의 가운데, 안방은 방 한가운데, 부엌은 불을 쓰는 자리예요.</p>
      ${houseFields(1)}${houseFields(2)}
      <h4>언제 어느 쪽으로 이사하시나요?</h4>
      <p class="lines">지금 집에서 각 후보 집을 본 방향을 골라 주세요. 주소는 받지 않아요.</p>
      <div class="direction-list">${catalog.houses.map((n, i) => select('dir' + i, n, { '': '방향', ...directions })).join('')}</div>
      <p class="note">달력에서 확인한 기간 · ${catalog.first} ~ ${catalog.last}</p>
      ${['from', 'to'].map((key, i) => `<label class="entry">${i ? '마지막 날' : '시작일'}<input type="date" name="${key}" min="${catalog.first}" max="${catalog.last}" required></label>`).join('')}
      <p class="flag">손 없는 날은 팔택법과 다른 민속이에요. 날짜별 손의 방향은 출처를 확인하지 못했어요. 달력에는 공식 발표 전 자료가 포함돼 있어요.</p>`;
  }

  function form(product, h) {
    const item = catalog.products[product.id];
    const results = C.evaluate(h).reports;
    const compare = product.id === 'compare';
    const guas = results.map(r => `<option value="${r.personGua.guas[0]}">${T.SEX_NAME[r.sex]} · ${C.DIRS[r.personGua.guas[0]].gua}괘</option>`).join('');
    return `<div class="top"><button class="link" data-act="go" data-val="products">이전</button><span class="step">추가 입력</span></div>
      <h2 id="title" tabindex="-1">${item.name}</h2><p class="sub">${item.scope} · ${product.price.toLocaleString('ko-KR')}원</p>
      <details><summary>결과지 견본 보기</summary>
        <p class="note">예시 집으로 형식만 보여 드려요. 결제한 뒤에 각 칸의 내용과 설명이 채워져요.</p>
        ${compare ? '<table class="compare"><tr><th>항목</th><th>집 가</th><th>집 나</th><th>집 다</th></tr><tr><th>현관</th><td>길 · 복위<br>80점</td><td>—</td><td>—</td></tr><tr><th>주변 형세</th><td>—</td><td>—</td><td>—</td></tr></table><p class="note">아래에 날짜별로 양력과 음력, 집마다 이사 방향이 손과 겹치는지 표시해요.</p>'
          : '<div class="grid3">' + ['—', '현관', '부엌', '—', '가운데', '작은방', '안방', '거실', '—'].map(n => '<div class="cell">' + n + '</div>').join('') + '</div><p class="note">격자 아래에 옮길 순서와 방별 입력값, 규칙, 출처를 담아요.</p>'}
      </details>
      <form id="configure" data-product="${product.id}">
        <div class="box"><b>${compare ? '집 가' : '우리 집'} · 현관 방향 ${h.heading}도</b>
        <p>현관 ${T.CELL_NAME[h.cellDoor]} · 안방 ${T.CELL_NAME[h.cellMain]} · 부엌 ${T.CELL_NAME[h.cellKitchen]}</p></div>
        <label class="entry">기준 한 사람<select name="gua" required>${results.length > 1 ? '<option value="">하나만 골라 주세요</option>' : ''}${guas}</select></label>
        ${compare ? compareFields() : roomFields(h)}
        <h4>주문 전에 확인해 주세요</h4>
        <p class="lines">주문하면 본명괘와 집 정보, 추가로 고른 항목을 서버에 암호화해 저장해요. 생년과 성별은 보내지 않아요.</p>
        <p class="note">승인 뒤에 바로 열 수 있는 디지털 리포트예요. 주문한 브라우저에서만 다시 볼 수 있어요. 쿠키를 지우기 전에 저장해 주세요.</p>
        <div class="policies"><a href="terms.html" target="_blank" rel="noopener">이용약관</a><a href="refund.html" target="_blank" rel="noopener">환불 안내</a><a href="privacy.html" target="_blank" rel="noopener">개인정보 처리방침</a></div>
        <label class="check"><input type="checkbox" required name="consent"><span>약관과 환불 안내, 개인정보 처리방침을 확인했어요. 주문 정보를 보내는 데 동의해요. 결제한 뒤 리포트를 한 번 열면 단순 변심으로는 환불할 수 없다는 점도 확인했어요.</span></label>
        <p class="error" role="alert"></p>
        <button class="btn" type="submit">주문 만들고 금액 확인하기</button>
      </form><p class="foot">${T.NOTICE_RESULT}</p>`;
  }

  function house(field) {
    const el = field.elements;
    const byAngle = ['map', 'compass'].includes(el.heading.value);
    return {
      heading: Number(byAngle ? el.degree.value : el.heading.value),
      headingSource: byAngle ? el.heading.value : 'manual', errorDeg: C.DEFAULT_ERROR_DEG,
      cellDoor: Number(el.cellDoor.value), cellMain: Number(el.cellMain.value), cellKitchen: Number(el.cellKitchen.value),
      doorWall: el.wall.value || null, irregularShape: el.irregular.checked,
      shape: Object.fromEntries(C.SHAPE_IDS.map(id => [id, el[id].value]))
    };
  }

  function inputOf(form, base) {
    const { birthYear, sex, ipchun, ...first } = base;
    const fields = form.elements;
    const input = { product: form.dataset.product, gua: Number(fields.gua.value), houses: [first] };
    if (input.product === 'layout') {
      input.rooms = Object.keys(places).filter(i => fields['cell' + i].value)
        .map(i => ({ cell: Number(i), room: fields['cell' + i].value }));
      if (!input.rooms.length) throw Error('더 살펴볼 자리를 한 칸 이상 골라 주세요.');
    } else {
      input.houses.push(...Array.from(form.querySelectorAll('.candidate'), house));
      input.period = { from: fields.from.value, to: fields.to.value, directions: catalog.houses.map((_, i) => fields['dir' + i].value) };
    }
    return input;
  }

  function listen(root, getInput) {
    root.addEventListener('change', e => {
      const field = e.target.closest('.candidate');
      if (!field) return;
      const { name, value } = e.target;
      if (name === 'heading') {
        const degree = field.elements.degree;
        degree.required = ['compass', 'map'].includes(value);
        degree.parentElement.hidden = !degree.required;
        if (!degree.required) degree.value = '';
      }
      if (name === 'cellDoor') {
        const select = field.elements.wall;
        const walls = C.CORNER_WALLS[value] || [];
        select.required = !!walls.length;
        select.parentElement.hidden = !select.required;
        select.innerHTML = '<option value="">벽 선택</option>' + walls.map(w =>
          `<option value="${w}">${({ top: '위', left: '왼쪽', bottom: '아래', right: '오른쪽' })[w]}</option>`).join('');
      }
    });

    root.addEventListener('submit', async e => {
      e.preventDefault();
      const form = e.target;
      const submit = form.querySelector('[type=submit]');
      if (submit.disabled) return;
      submit.disabled = true;
      try {
        const input = inputOf(form, getInput());
        const snapshot = JSON.stringify(input);
        if (snapshot !== form.dataset.last) {
          form.dataset.last = snapshot;
          form.dataset.requestId = crypto.randomUUID().replaceAll('-', '');
        }
        const config = await fetch('/api/config');
        if (!config.ok) throw Error('주문 서버를 확인하지 못했어요.');
        const res = await fetch('/api/orders', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ input, requestId: form.dataset.requestId, consent: form.elements.consent.checked })
        });
        const data = await res.json();
        if (!res.ok) throw Error(data.error);
        if (form.isConnected) location.href = 'orders.html?id=' + data.id;
      } catch (err) {
        form.querySelector('.error').textContent = err.message;
        submit.disabled = false;
      }
    });
  }
  return { form, listen };
})();
