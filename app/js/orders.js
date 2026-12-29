'use strict';

(async () => {
  const order = document.getElementById('order');
  const report = document.getElementById('report');
  const error = document.getElementById('error');
  const query = new URLSearchParams(location.search);
  const id = query.get('orderId') || query.get('id');
  const valid = s => typeof s === 'string' && /^[0-9a-f]{40}$/.test(s);
  const status = { pending: '승인 전', paid: '승인 완료', refunded: '환불 완료', refunding: '환불 확인 중', confirming: '승인 확인 중', expired: '주문 만료' };
  const won = n => n.toLocaleString('ko-KR') + '원';
  const time = t => new Date(t).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' });
  const link = s => 'orders.html?id=' + s;
  // 돈이 오가지 않는 모드의 안내. 운영 모드에는 없다.
  const pgTest = '테스트 결제예요. 결제창은 열리지만 실제 돈은 빠져나가지 않아요. 카드 정보를 넣어도 가상으로만 승인해요.';
  const practice = { mock: '모의 결제예요. 결제창이 열리지 않고 돈도 오가지 않아요.', 'toss-docs': pgTest, 'toss-test': pgTest };
  // 청약철회 제한 안내. 결제 버튼과 리포트 열기 버튼 앞에 같은 문장을 쓴다. (YSun 결정 2026-12-26: 연 뒤에는 환불 불가)
  const once = '리포트를 열기 전에는 전액 환불할 수 있어요. 한 번 열면 단순 변심으로는 환불할 수 없어요.';
  let widgets; // 공용 테스트 키로 그린 결제위젯
  const storageKey = 'fengshui.orders';
  const ids = () => {
    try { return JSON.parse(localStorage.getItem(storageKey) || '[]').filter(valid); }
    catch { return []; }
  };
  // 브라우저가 뒤로 가기용으로 보관한 본문도 재조회 전에는 다시 표시하지 않는다.
  window.addEventListener('pagehide', () => { report.replaceChildren(); });
  window.addEventListener('pageshow', e => { if (e.persisted) location.reload(); });

  async function api(path, body) {
    const res = await fetch('/api/orders/' + path, body ? {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    } : {});
    const data = await res.json();
    if (!res.ok) throw Error(data.error);
    return data;
  }

  async function list() {
    order.innerHTML = '<h2>이 브라우저의 주문 내역</h2><p class="note">주문한 브라우저의 쿠키로 확인해요. 주문 시각은 한국 기준이에요.</p>';
    if (!ids().length) order.insertAdjacentHTML('beforeend', '<p class="box">저장된 주문번호가 없어요.</p>');
    for (const key of ids()) {
      const a = document.createElement('a');
      a.className = 'plan';
      a.href = link(key);
      order.appendChild(a);
      a.textContent = key + ' · 확인 중';
      try {
        const o = await api(key);
        a.textContent = o.name + ' · ' + status[o.status] + ' · ' + won(o.amount) + ' · ' + time(o.createdAt);
      } catch { a.textContent = key + ' · 주문 상태 확인하기'; }
    }
  }

  async function pay(o) {
    if (o.mode === 'mock') {
      return show(await api(id + '/confirm', { paymentKey: o.mockKey, amount: o.amount }));
    }
    // 토스페이먼츠 스크립트는 PG 모드에서 결제를 누른 경우에만 불러온다.
    if (!window.TossPayments) await new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://js.tosspayments.com/v2/standard';
      script.onload = resolve;
      script.onerror = () => reject(Error('결제창을 불러오지 못했어요.'));
      document.head.appendChild(script);
    });
    const customerKey = window.TossPayments.ANONYMOUS;
    const amount = { currency: 'KRW', value: o.amount };
    // 공용 테스트 키는 결제위젯용이라 결제수단을 화면에 먼저 그려야 한다. 두 번째 클릭에 결제창을 연다.
    if (o.mode === 'toss-docs' && !widgets) {
      const ready = window.TossPayments(o.clientKey).widgets({ customerKey });
      document.getElementById('methods').replaceChildren();
      document.getElementById('agreement').replaceChildren();
      await ready.setAmount(amount);
      await Promise.all([
        ready.renderPaymentMethods({ selector: '#methods', variantKey: 'DEFAULT' }),
        ready.renderAgreement({ selector: '#agreement', variantKey: 'AGREEMENT' })
      ]);
      widgets = ready;
      order.querySelector('[data-action=pay]').textContent = won(o.amount) + ' 테스트 결제하기';
      return;
    }
    const callback = location.origin + '/orders.html';
    const nonce = crypto.randomUUID();
    sessionStorage.setItem('checkout.' + id, nonce);
    const request = {
      orderId: id, orderName: o.name,
      successUrl: callback + '?result=success&state=' + nonce,
      failUrl: callback + '?result=fail&id=' + id
    };
    if (widgets) return widgets.requestPayment(request);
    await window.TossPayments(o.clientKey).payment({ customerKey }).requestPayment({ method: 'CARD', amount, ...request });
  }

  function show(o, open) {
    const button = (action, title, style = '') => `<button type="button" class="btn ${style}" data-action="${action}">${title}</button>`;
    const paid = o.status === 'paid';
    const pending = o.status === 'pending';
    const refundable = (paid && !o.deliveredAt) || o.status === 'refunding';
    const label = { mock: '모의 결제하기', 'toss-docs': '테스트 결제수단 고르기', 'toss-test': '시험 결제하기', toss: '카드로 결제하기' }[o.mode];
    const refundLabel = { mock: '모의 전액 환불', 'toss-docs': '테스트 결제 전액 환불', 'toss-test': '시험 결제 전액 환불' }[o.mode] || '전액 환불 요청';
    order.innerHTML = `<p class="step">${status[o.status]}</p><h2>${o.name}</h2>
      ${practice[o.mode] ? `<p class="flag" id="practice">${practice[o.mode]}</p>` : ''}
      <div class="box receipt"><b>${won(o.amount)}</b>
        <p>주문 시각 · ${time(o.createdAt)}<br>주문번호 · ${o.id}</p>
        ${o.paidAt ? '<p>결제 시각 · ' + time(o.paidAt) + '</p>' : ''}
        ${o.refundedAt ? '<p>환불 시각 · ' + time(o.refundedAt) + '</p>' : ''}
      </div>
      <div class="no-print">
      ${pending ? `<h4>이 입력으로 주문할까요?</h4>
        <p id="entries" class="lines"></p><p class="lines">주문 후 30분 안에 결제할 수 있어요.<br>승인이 끝나면 리포트 열기 버튼이 나와요.</p>
        <p class="flag" id="terms">${once}</p>
        <p class="note">전통 이론 기반 참고 자료입니다. 계약과 이사의 최종 판단은 본인에게 있습니다.</p>
        ${o.mode === 'toss-docs' ? '<div id="methods"></div><div id="agreement"></div>' : ''}
        ${button('pay', won(o.amount) + ' ' + label)}<a class="btn ghost" href="index.html#/preview">결제하지 않고 돌아가기</a>` : ''}
      ${paid && !o.deliveredAt ? `<p class="flag" id="terms">${once}</p>` : ''}
      ${paid ? button('open', '리포트 열기') : ''}
      ${refundable ? button('refund', refundLabel, 'ghost') : ''}
      ${['confirming', 'refunding'].includes(o.status) ? '<p class="note">결제를 다시 하지 말고 상태를 확인해 주세요.</p>' + button('refresh', '상태 다시 확인하기') : ''}
      ${o.status === 'refunded' ? '<p class="note">환불한 주문은 다시 열 수 없어요.</p>' : ''}
      </div>`;
    if (pending) document.getElementById('entries').textContent = o.entries.join('\n');
    order.onclick = async event => {
      const action = event.target.dataset.action;
      if (!action) return;
      error.textContent = '';
      if (action === 'refund' && !confirm('전액 환불하면 이 리포트를 열 수 없어요. 계속할까요?')) return;
      if (action === 'open' && !o.deliveredAt && !confirm(once + ' 지금 열까요?')) return;
      const buttons = order.querySelectorAll('button');
      buttons.forEach(b => { b.disabled = true; });
      try {
        if (action === 'pay') await pay(o);
        if (action === 'open') await openReport();
        if (action === 'print') window.print();
        if (action === 'refresh') location.reload();
        if (action === 'refund') {
          report.replaceChildren();
          show(await api(id + '/refund', { full: true }));
        }
      } catch (err) { error.textContent = err.message; }
      finally { buttons.forEach(b => { b.disabled = false; }); }
    };
    if (paid && open) return openReport();
  }

  async function openReport() {
    report.replaceChildren();
    const data = await api(id + '/report');
    report.innerHTML = data.html;
    // 연 뒤에는 환불할 수 없다. 눌러도 거절되는 버튼과 열기 전 안내를 남기지 않는다.
    order.querySelectorAll('[data-action=refund], #terms').forEach(el => el.remove());
    const control = order.querySelector('[data-action=open]');
    control.dataset.action = 'print';
    control.textContent = '인쇄하거나 PDF로 저장하기';
    report.scrollIntoView();
  }

  try {
    if (query.has('result') || query.has('paymentKey')) history.replaceState(null, '', valid(id) ? link(id) : 'orders.html');
    if (!valid(id)) return await list();
    let o = await api(id);
    try { localStorage.setItem(storageKey, JSON.stringify([id, ...ids().filter(x => x !== id)])); }
    catch { /* 주문번호가 있는 현재 주소로 다시 열 수 있다. */ }
    if (query.get('result') === 'fail') error.textContent = '인증을 마치지 못했어요. 주문 상태를 확인해 주세요.';
    if (query.get('result') === 'success' && o.status === 'pending') {
      const saved = sessionStorage.getItem('checkout.' + id);
      if (o.mode === 'mock' || !saved || query.get('state') !== saved || String(o.amount) !== query.get('amount')) {
        throw Error('주문과 인증 정보가 맞지 않아요.');
      }
      o = await api(id + '/confirm', { paymentKey: query.get('paymentKey'), amount: o.amount });
      sessionStorage.removeItem('checkout.' + id);
    }
    // 처음 여는 것은 구매자가 직접 누른다. 이미 연 리포트만 바로 다시 보여준다.
    await show(o, o.status === 'paid' && !!o.deliveredAt);
  } catch (err) {
    if (!order.querySelector('h2')) order.innerHTML = '<h2>주문 확인</h2><a class="link" href="orders.html">주문 내역 다시 보기</a>';
    error.textContent = err.message;
  }
})();
