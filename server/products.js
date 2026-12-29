'use strict';

const { check, exact } = require('./error');
const { calendar } = require('./calendar');
const Calc = require('../app/js/calc');
const catalog = require('../app/js/catalog');
const T = require('../app/js/templates');
const App = require('../app/js/app');

const fields = ['heading', 'headingSource', 'errorDeg', 'doorWall', 'cellDoor', 'cellMain', 'cellKitchen', 'shape', 'irregularShape'];

function evaluate(house, gua, index) {
  exact(house, fields);
  exact(house.shape, Calc.SHAPE_IDS);
  check(typeof house.irregularShape === 'boolean' && Number.isFinite(house.errorDeg) && house.errorDeg >= Calc.DEFAULT_ERROR_DEG &&
    (house.headingSource === 'compass' || house.errorDeg === Calc.DEFAULT_ERROR_DEG) &&
    (house.doorWall === null || ['top', 'right', 'bottom', 'left'].includes(house.doorWall)));
  let result;
  try {
    result = Calc.evaluateGua(house, gua);
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    check(false, catalog.houses[index] + '의 각도와 현관 벽, 격자 위치를 확인해 주세요.');
  }
  const blocks = Calc.purchaseBlocks(result);
  if (blocks.length) check(false, catalog.houses[index] + ' · ' + T.reasonText(blocks[0].reason).join(' '));
  return result;
}

function layout(house, gua, extra) {
  check(Array.isArray(extra) && extra.length >= 1 && extra.length <= 8, '추가로 살펴볼 자리를 1~8칸 골라 주세요.');
  const cells = new Map();
  for (const item of extra) {
    exact(item, ['cell', 'room']);
    const { cell, room } = item;
    check(Number.isInteger(cell) && cell >= 0 && cell <= 8 && cell !== Calc.CENTER && !cells.has(cell) &&
      typeof room === 'string' && Object.hasOwn(catalog.rooms, room), '가운데를 빼고 한 칸에 한 자리만 골라 주세요.');
    cells.set(cell, room);
  }
  // 이미 쓰고 있는 안방도 잠자리 후보에 넣는다.
  if (!cells.has(house.cellMain)) cells.set(house.cellMain, 'main');
  const wall = Calc.resolveDoorWall(house.cellDoor, house.doorWall);
  const rooms = Array.from(cells, ([cell, room]) => {
    const dir = Calc.cellDirection(house.heading, cell, wall);
    const star = Calc.star(gua, dir);
    const fixed = [house.cellDoor, house.cellKitchen].includes(cell) || room === 'bath';
    return { cell, room, dir, star, ...Calc.STARS[star], fixed,
      use: fixed ? '그대로' : room === 'main' ? '현재 안방' : '수납 후보',
      source_ids: ['S9', 'S8'] };
  }).sort((a, b) => a.cell - b.cell);
  const good = rooms.filter(r => !r.fixed && r.room !== 'storage' && r.luck === '길')
    .sort((a, b) => b.score - a.score || a.dir - b.dir);
  const bed = good.find(r => r.cell === house.cellMain && r.room !== 'desk') ||
    good.find(r => r.room !== 'desk');
  const desk = good.find(r => r !== bed);
  const steps = [];
  const at = r => T.CELL_NAME[r.cell] + ' 칸(' + Calc.DIRS[r.dir].name + '쪽)';
  if (bed) {
    bed.use = '잠자리';
    steps.push(bed.cell === house.cellMain ? '현재 안방의 잠자리를 그대로 두세요.' : at(bed) + '에 공간이 있으면 침대를 옮겨 보세요.');
  } else steps.push('잠자리에 맞는 길방이 비어 있지 않아요. 지금 자리를 그대로 두셔도 돼요.');
  if (desk) {
    desk.use = '책상';
    steps.push(at(desk) + '에 책상을 놓아 보세요.');
  } else {
    rooms.filter(r => !r.fixed && r.room === 'desk').forEach(r => { r.use = '현재 책상'; });
    steps.push('책상에 따로 쓸 길방이 없어요. 지금 자리를 그대로 두셔도 돼요.');
  }
  const storage = rooms.filter(r => r.use === '수납 후보');
  if (storage.length) steps.push(storage.map(at).join(', ') + '에 남은 짐을 나눠 두세요.');
  return { rooms, steps };
}

function prepare(input) {
  const isLayout = input?.product === 'layout';
  exact(input, ['product', 'gua', 'houses', isLayout ? 'rooms' : 'period']);
  check(App.PAYWALL.enabled && App.PAYWALL.products.some(p => p.id === input.product));
  check(Number.isInteger(input.gua) && !!Calc.DIRS[input.gua], '본명괘 하나를 정해 주세요.');
  check(Array.isArray(input.houses) && input.houses.length === (isLayout ? 1 : 3), '집 수를 확인해 주세요.');
  const results = input.houses.map((h, i) => evaluate(h, input.gua, i));
  const base = { results };
  if (isLayout) return { ...base, layout: layout(input.houses[0], input.gua, input.rooms) };
  return { ...base, days: calendar(input.period) };
}

module.exports = { prepare };
