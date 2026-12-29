/* 폰 나침반 읽기 시험. 가짜 창과 가짜 이벤트를 쓴다. 실제 기기 시험이 아니다. 실행: node app/tests/compass.test.js */
'use strict';
const assert = require('node:assert/strict');
const Compass = require('../js/compass.js');

let passed = 0;
let failed = 0;
async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log('  ok   ' + name);
  } catch (err) {
    failed += 1;
    console.log('  FAIL ' + name + '\n       ' + String(err.message).split('\n').join('\n       '));
  }
}

const FLAT = { beta: 3, gamma: -2 };

/** 이벤트와 시계를 손으로 움직이는 창. */
function fakeWindow(Sensor) {
  const heard = {};
  const timers = [];
  return {
    DeviceOrientationEvent: Sensor,
    addEventListener(name, fn) { (heard[name] = heard[name] || []).push(fn); },
    removeEventListener(name, fn) { heard[name] = (heard[name] || []).filter((x) => x !== fn); },
    setTimeout(fn) { timers.push(fn); return timers.length; },
    clearTimeout(id) { if (id) timers[id - 1] = null; },
    fire(name, e) { (heard[name] || []).slice().forEach((fn) => fn(e)); },
    timeUp() { timers.slice().forEach((fn, i) => { if (fn) { timers[i] = null; fn(); } }); },
    listening() { return Object.keys(heard).some((name) => heard[name].length > 0); }
  };
}
function watch(win) {
  const log = [];
  const compass = Compass.create(win, {
    onLive: () => log.push('live'),
    onReading: (r) => log.push(r.heading),
    onFail: (why) => log.push('fail:' + why)
  });
  return { compass, log };
}

(async () => {
  await test('iOS 값과 북쪽 기준이 있는 alpha를 읽는다', () => {
    assert.deepEqual(Compass.readEvent(Object.assign({ webkitCompassHeading: 352, webkitCompassAccuracy: 12 }, FLAT)),
      { heading: 352, accuracy: 12, flat: true });
    assert.deepEqual(Compass.readEvent(Object.assign({ absolute: true, alpha: 90 }, FLAT)), { heading: 270, accuracy: null, flat: true });
    assert.equal(Compass.readEvent(Object.assign({ absolute: true, alpha: 0 }, FLAT)).heading, 0);
    assert.equal(Compass.readEvent(Object.assign({ absolute: true, alpha: 360 }, FLAT)).heading, 0);
  });

  await test('기준을 모르거나 믿을 수 없는 값은 버린다', () => {
    assert.equal(Compass.readEvent(Object.assign({ absolute: false, alpha: 90 }, FLAT)), null);
    assert.equal(Compass.readEvent(Object.assign({ alpha: 90 }, FLAT)), null);
    assert.equal(Compass.readEvent(Object.assign({ absolute: true, alpha: null }, FLAT)), null);
    assert.equal(Compass.readEvent(Object.assign({ webkitCompassHeading: 10, webkitCompassAccuracy: -1 }, FLAT)), null);
    assert.equal(Compass.readEvent({}), null);
  });

  await test('기울었거나 기울기를 모르면 flat이 아니다', () => {
    assert.equal(Compass.readEvent({ absolute: true, alpha: 10, beta: 60, gamma: 0 }).flat, false);
    assert.equal(Compass.readEvent({ absolute: true, alpha: 10 }).flat, false);
  });

  await test('지원하지 않는 기기에서는 측정 버튼을 내지 않는다', () => {
    const touch = { matchMedia: () => ({ matches: true }) };
    const mouse = { matchMedia: () => ({ matches: false }) };
    assert.equal(Compass.supported({}), false);
    assert.equal(Compass.supported(Object.assign({ DeviceOrientationEvent: function () {} }, touch)), true);
    assert.equal(Compass.supported(Object.assign({ DeviceOrientationEvent: function () {} }, mouse)), false);
    assert.equal(Compass.supported(Object.assign({ DeviceOrientationEvent: function () {}, isSecureContext: false }, touch)), false);
  });

  await test('값이 오면 live, 끄면 더 듣지 않는다', () => {
    const win = fakeWindow(function () {});
    const { compass, log } = watch(win);
    compass.start();
    win.fire('deviceorientation', Object.assign({ absolute: false, alpha: 5 }, FLAT)); // 버리는 값
    assert.deepEqual(log, []);
    win.fire('deviceorientationabsolute', Object.assign({ absolute: true, alpha: 8 }, FLAT));
    assert.deepEqual(log, ['live', 352]);
    assert.equal(compass.current().heading, 352);
    win.timeUp();
    assert.deepEqual(log, ['live', 352]); // 값이 왔으면 시간 초과가 없다
    compass.stop();
    assert.equal(win.listening(), false);
    assert.equal(compass.current(), null);
  });

  await test('쓸 수 있는 값이 끝까지 없으면 실패를 알리고 듣기를 멈춘다', () => {
    const win = fakeWindow(function () {});
    const { compass, log } = watch(win);
    compass.start();
    win.fire('deviceorientation', Object.assign({ absolute: false, alpha: 5 }, FLAT));
    win.timeUp();
    assert.deepEqual(log, ['fail:silent']);
    assert.equal(win.listening(), false);
  });

  await test('iOS 권한: 허용하면 듣고, 거절하거나 오류면 실패를 알린다', async () => {
    const ask = async (answer) => {
      function Sensor() {}
      Sensor.requestPermission = answer;
      const win = fakeWindow(Sensor);
      const { compass, log } = watch(win);
      compass.start();
      await new Promise((resolve) => setImmediate(resolve));
      return { log, on: win.listening() };
    };
    assert.deepEqual(await ask(() => Promise.resolve('granted')), { log: [], on: true });
    assert.deepEqual(await ask(() => Promise.resolve('denied')), { log: ['fail:denied'], on: false });
    assert.deepEqual(await ask(() => Promise.reject(new Error('x'))), { log: ['fail:denied'], on: false });
  });

  await test('권한 창이 떠 있을 때 그만두면 나중에 허용해도 켜지지 않는다', async () => {
    function Sensor() {}
    let allow;
    Sensor.requestPermission = () => new Promise((resolve) => { allow = resolve; });
    const win = fakeWindow(Sensor);
    const { compass, log } = watch(win);
    compass.start();
    compass.stop();
    allow('granted');
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(win.listening(), false);
    assert.deepEqual(log, []);
  });

  await test('권한을 묻자마자 오류를 내거나 약속(Promise)이 아닌 값을 돌려줘도 멈추지 않는다', async () => {
    const ask = async (answer) => {
      function Sensor() {}
      Sensor.requestPermission = answer;
      const win = fakeWindow(Sensor);
      const { compass, log } = watch(win);
      compass.start();
      await new Promise((resolve) => setImmediate(resolve));
      return { log, on: win.listening() };
    };
    assert.deepEqual(await ask(() => { throw new Error('x'); }), { log: ['fail:denied'], on: false });
    assert.deepEqual(await ask(() => 'granted'), { log: [], on: true });
  });

  console.log(`\n${passed}개 통과, ${failed}개 실패`);
  process.exitCode = failed ? 1 : 0;
})();
