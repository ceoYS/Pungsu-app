'use strict';

const { check, exact } = require('./error');
const { directions, first, last } = require('../app/js/catalog');

// 한국천문연구원 달력자료의 음력 초하루 (양력 월일). 윤5월 포함.
// https://astro.kasi.re.kr/life/post/calendardata?year=2027
// 날짜 자체를 세므로 시각·서머타임과 무관하게 UTC 자정끼리 뺀다.
const DAY = 86400000;
const starts = [
  '2025-12-20', '2026-01-19', '2026-02-17', '2026-03-19', '2026-04-17',
  '2026-05-17', '2026-06-15', '2026-07-14', '2026-08-13', '2026-09-11',
  '2026-10-11', '2026-11-09', '2026-12-09',
  '2027-01-08', '2027-02-07', '2027-03-08', '2027-04-07', '2027-05-06',
  '2027-06-05', '2027-07-04', '2027-08-02', '2027-09-01', '2027-09-30',
  '2027-10-29', '2027-11-28', '2027-12-28',
  '2028-01-27', '2028-02-25', '2028-03-26', '2028-04-25', '2028-05-24',
  '2028-06-23', '2028-07-22', '2028-08-20', '2028-09-19', '2028-10-18',
  '2028-11-16', '2028-12-16'
].map(Date.parse);

function parseDate(s) {
  const ms = Date.parse(typeof s === 'string' ? s : '');
  check(Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === s &&
    first <= s && s <= last, `${first}부터 ${last} 사이의 실제 날짜를 골라 주세요.`);
  return ms;
}

// PRD 7.3 S13, U7. U7은 출처 미확인으로 화면에 별도 표시한다.
function calendar(range) {
  exact(range, ['from', 'to', 'directions']);
  const start = parseDate(range.from);
  const end = parseDate(range.to);
  check(end >= start, '마지막 날이 시작일보다 빨라요. 기간을 다시 확인해 주세요.');
  check(Array.isArray(range.directions) && range.directions.length === 3 &&
    range.directions.every(d => directions.includes(d)), '지금 집에서 각 집으로 가는 방향을 골라 주세요.');
  const days = [];
  for (let t = start; t <= end; t += DAY) {
    const lunarDay = 1 + (t - starts.findLast(x => x <= t)) / DAY;
    const digit = lunarDay % 10;
    const hand = digit === 0 || digit === 9 ? null : ['동', '남', '서', '북'][Math.floor((digit - 1) / 2)];
    days.push({
      date: new Date(t).toISOString().slice(0, 10), lunarDay, hand,
      groups: range.directions.map(d => !hand ? '손 없음' : d === hand ? '겹침' : '안 겹침')
    });
  }
  return days;
}

module.exports = { calendar };
