/*
 * 풍수 집평가 폰 나침반 읽기
 *
 * - 값을 지어내지 않는다. 북쪽을 기준으로 했다고 기기가 알려 준 값만 쓴다.
 *   기준을 모르는 값, 정확도가 음수인 값, 오래된 값은 버린다. 그때는 직접 입력으로 넘어간다.
 * - 읽은 각도는 폰 윗부분이 향한 쪽이다. 세 번 잰 값을 합치는 일은 calc.js의 combineReadings()가 맡는다.
 * - 기기마다 자북인지 진북인지는 아직 확인하지 못했다. (PRD U5)
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.FengshuiCompass = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const MAX_TILT = 25; // 이보다 기울면 기록하지 않는다. 서비스가 정한 값이다
  const WAIT_MS = 4000; // 이 시간 안에 쓸 수 있는 값이 없으면 직접 입력으로 넘긴다
  const FRESH_MS = 1000; // 이보다 오래된 값은 기록하지 않는다
  const EVENTS = ['deviceorientationabsolute', 'deviceorientation'];

  /** 센서 이벤트 하나를 { heading, accuracy, flat }로 바꾼다. 쓸 수 없는 값이면 null이다. */
  function readEvent(e) {
    let heading = null;
    let accuracy = null;
    if (Number.isFinite(e.webkitCompassHeading)) {
      // iOS. 정확도가 음수면 값을 믿을 수 없다는 뜻이다.
      if (e.webkitCompassHeading < 0 || e.webkitCompassAccuracy < 0) return null;
      heading = e.webkitCompassHeading % 360;
      if (Number.isFinite(e.webkitCompassAccuracy)) accuracy = e.webkitCompassAccuracy;
    } else if (e.absolute === true && Number.isFinite(e.alpha)) {
      heading = (360 - (e.alpha % 360)) % 360; // alpha는 시계 반대 방향으로 커진다
    }
    if (heading === null) return null;
    const flat = Number.isFinite(e.beta) && Number.isFinite(e.gamma) &&
      Math.abs(e.beta) <= MAX_TILT && Math.abs(e.gamma) <= MAX_TILT;
    return { heading, accuracy, flat };
  }

  /** 측정 버튼을 보여줄 기기인가. 실제로 값이 오는지는 재 봐야 안다. */
  function supported(win) {
    if (!('DeviceOrientationEvent' in win) || win.isSecureContext === false) return false;
    return !win.matchMedia || win.matchMedia('(any-pointer: coarse)').matches;
  }

  /**
   * 센서를 켜고 끈다.
   * onLive: 쓸 수 있는 값이 처음 왔을 때, onReading: 값이 올 때마다, onFail: 'unsupported' | 'denied' | 'silent'
   */
  function create(win, on) {
    let turn = 0; // 권한 창이 떠 있는 동안 껐다 켠 경우를 가려낸다
    let timer = null;
    let latest = null;

    function handle(e) {
      const r = readEvent(e);
      if (!r) return;
      const first = latest === null;
      latest = Object.assign({ at: Date.now() }, r);
      if (first) { win.clearTimeout(timer); on.onLive(); }
      on.onReading(latest);
    }
    function stop() {
      turn += 1;
      win.clearTimeout(timer);
      EVENTS.forEach((name) => win.removeEventListener(name, handle));
      latest = null;
    }
    function fail(why) {
      stop();
      on.onFail(why);
    }
    function listen() {
      EVENTS.forEach((name) => win.addEventListener(name, handle));
      timer = win.setTimeout(() => fail('silent'), WAIT_MS);
    }
    /** iOS는 버튼을 누른 순간에만 권한을 물을 수 있다. 클릭 처리 안에서 바로 불러야 한다. */
    function start() {
      stop();
      const mine = turn;
      const Sensor = win.DeviceOrientationEvent;
      if (!Sensor) { fail('unsupported'); return; }
      if (typeof Sensor.requestPermission !== 'function') { listen(); return; }
      let asked;
      // 권한을 묻다가 바로 오류를 내는 브라우저에서도 "기다리는 중"에 멈추지 않고 직접 입력으로 넘어간다
      try { asked = Promise.resolve(Sensor.requestPermission()); } catch (err) { fail('denied'); return; }
      asked.then(
        (answer) => { if (mine === turn) { if (answer === 'granted') listen(); else fail('denied'); } },
        () => { if (mine === turn) fail('denied'); }
      );
    }
    /** 방금 들어온 값. 오래됐으면 null이다. */
    const current = () => (latest && Date.now() - latest.at <= FRESH_MS ? latest : null);

    return { start, stop, current };
  }

  return { MAX_TILT, WAIT_MS, FRESH_MS, readEvent, supported, create };
});
