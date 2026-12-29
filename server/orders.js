'use strict';

const crypto = require('node:crypto');
const { isDeepStrictEqual } = require('node:util');
const { check, exact } = require('./error');
const { prepare } = require('./products');
const { render } = require('./report');
const { PAYWALL } = require('../app/js/app');
const T = require('../app/js/templates');
const Calc = require('../app/js/calc');
const catalog = require('../app/js/catalog');

// 승인 전에는 구매자가 입력한 항목만 다시 보여준다.
function describe(input) {
  const parts = ['본명괘 · ' + Calc.DIRS[input.gua].gua];
  input.houses.forEach((house, i) => {
    const title = input.product === 'layout' ? '우리 집' : catalog.houses[i];
    const wall = Calc.resolveDoorWall(house.cellDoor, house.doorWall);
    const edge = { top: '위', left: '왼쪽', bottom: '아래', right: '오른쪽' }[wall];
    parts.push(title + ' · 현관 방향 ' + house.heading + '도 · ' + edge + ' 벽',
      '현관 ' + T.CELL_NAME[house.cellDoor] + ' · 안방 ' + T.CELL_NAME[house.cellMain] + ' · 부엌 ' + T.CELL_NAME[house.cellKitchen]);
  });
  if (input.rooms) parts.push(input.rooms.map(r => T.CELL_NAME[r.cell] + ' 칸 ' + catalog.rooms[r.room]).join(' / '));
  if (input.period) parts.push(input.period.from + ' ~ ' + input.period.to,
    input.period.directions.map((d,i) => catalog.houses[i] + ' ' + d + '쪽').join(' / '));
  return parts;
}

const TTL = 30 * 60 * 1000;
const hash = s => crypto.createHash('sha256').update(s).digest('hex');
const now = () => new Date().toISOString();
const expired = o => o.status === 'pending' && Date.now() - Date.parse(o.createdAt) > TTL;

class Orders {
  constructor(store, pg) {
    this.store = store;
    this.pg = pg;
  }

  summary(o) {
    const { id, product, amount, createdAt, paidAt, deliveredAt, refundedAt, status, mode } = o;
    return {
      id, product, amount, createdAt, paidAt, deliveredAt, refundedAt, mode,
      status: expired(o) ? 'expired' : status, name: catalog.products[product].name,
      ...(status === 'pending' && !expired(o) ? { entries: describe(o.input), mockKey: o.mockKey, clientKey: this.pg.clientKey } : {})
    };
  }

  create(owner, body) {
    exact(body, ['requestId', 'consent', 'input']);
    const { requestId, input } = body;
    check(body.consent === true && typeof requestId === 'string' && /^[0-9a-f]{32}$/.test(requestId));
    prepare(input);
    const id = hash(owner + ':' + requestId).slice(0, 40);
    return this.store.locked(id, () => {
      const previous = this.store.read(id);
      if (previous) {
        check(previous.owner === owner && isDeepStrictEqual(previous.input, input) && !expired(previous),
          '이미 다른 주문에 쓴 요청이에요.', 409);
        return this.summary(previous);
      }
      const { price } = PAYWALL.products.find(p => p.id === input.product);
      const order = {
        id, owner, createdAt: now(), product: input.product, mode: this.pg.mode,
        amount: price, status: 'pending', input, consent: true
      };
      if (this.pg.mode === 'mock') order.mockKey = crypto.randomBytes(32).toString('hex');
      this.store.write(order);
      return this.summary(order);
    });
  }

  // 외부 취소와 응답 유실을 처리한다. 승인/취소가 불확실하면 조회 성공 전까지 지급하지 않는다.
  async sync(o) {
    if (!['confirming', 'paid', 'refunding'].includes(o.status)) return;
    const status = await this.pg.lookup(o);
    if (o.status === 'refunding' && status === 'paid') return;
    this.record(o, status);
  }

  record(o, status) {
    if (status === o.status) return;
    check(status === 'paid' || status === 'refunded', '승인 상태를 확인해 주세요.', 502);
    o.status = status;
    if (status === 'paid') o.paidAt = now();
    if (status === 'refunded') {
      o.refundedAt = now();
      delete o.html;
      delete o.input;
    }
    this.store.write(o);
  }

  async confirm(o, body) {
    exact(body, ['amount', 'paymentKey']);
    check(body.amount === o.amount, '주문 금액과 맞지 않아요.', 409);
    check(typeof body.paymentKey === 'string' && /^[a-zA-Z0-9_-]{1,200}$/.test(body.paymentKey));
    check(!expired(o) && ['pending', 'confirming', 'paid'].includes(o.status), '승인할 수 없는 주문이에요.', 409);
    if (o.paymentKey) check(o.paymentKey === body.paymentKey, '다른 승인값이에요.', 409);
    if (o.status === 'paid') return this.sync(o);
    if (o.mode === 'mock') {
      const status = await this.pg.confirm({ ...o, paymentKey: body.paymentKey });
      o.paymentKey = body.paymentKey;
      this.record(o, status);
      return;
    }
    o.paymentKey = body.paymentKey;
    o.status = 'confirming';
    this.store.write(o);
    try {
      this.record(o, await this.pg.confirm(o));
    } catch {
      await this.sync(o);
    }
  }

  async refund(o) {
    if (o.status === 'refunded') return;
    if (o.status === 'confirming') await this.sync(o);
    check(['paid', 'refunding'].includes(o.status), '환불할 수 있는 결제 내역이 없어요.', 409);
    check(!o.deliveredAt, '리포트를 연 뒤에는 환불할 수 없어요.', 409);
    o.status = 'refunding';
    o.refundRequestedAt ||= now();
    this.store.write(o);
    try {
      const status = await this.pg.cancel(o);
      check(status === 'refunded', '취소를 확인하지 못했어요.', 502);
      this.record(o, status);
    } catch {
      await this.sync(o);
    }
  }

  access(owner, id, action, body) {
    return this.store.locked(id, async () => {
      const o = this.store.read(id);
      check(o && o.owner === owner && o.mode === this.pg.mode, '주문을 찾을 수 없어요.', 404);
      if (action === 'confirm') await this.confirm(o, body);
      else if (action === 'refund') {
        exact(body, ['full']);
        check(body.full === true);
        await this.refund(o);
      } else await this.sync(o);

      if (action !== 'report') return this.summary(o);
      check(o.status === 'paid', '결제 승인을 확인한 뒤에 볼 수 있어요.', 403);
      if (!o.deliveredAt) {
        // 주문 당시 확정한 입력으로만 생성하고 재조회에는 같은 리포트를 쓴다.
        o.html = render(o.input);
        o.deliveredAt = now();
        this.store.write(o);
      }
      return { order: this.summary(o), html: o.html };
    });
  }

  async clean() {
    for (const id of this.store.ids()) {
      await this.store.locked(id, () => {
        const order = this.store.read(id);
        if (order && expired(order)) this.store.remove(id);
      });
    }
  }
}

module.exports = { Orders, hash };
