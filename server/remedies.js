'use strict';

module.exports = function remedies({ DIRS, STARS, star }) {
  const unique = (list) => [...new Set(list)];
  /**
   * 비보 처방 B1~B5. 돈이 들지 않는 것만 낸다. (5.11)
   *
   * B1은 세 경우로 갈린다. 길성이 나오는 것과 같은 무리인 것이 같은 말이라서 생기는 결과다.
   *   R1 길, R2 흉 → 옮기면 안방 항목도 길이 된다            (effect: r2_good)
   *   R1 흉, R2 길 → 옮기면 안방 항목은 오히려 흉이 된다      (effect: r2_bad)
   *   R1 흉, R2 흉 → 안방이 이미 본명괘 길방이라 옮길 것이 없다 (kind: keep)
   */
  function buildRemedies(r1, r2, r3, guas, luckMap, cellMain, shape) {
    const list = [];
    if (r1.luck === '흉' || r2.luck === '흉') {
      const base = { id: 'B1', source_ids: ['S8'], source_level: '2차' };
      const groups = unique(guas.map((g) => DIRS[g].group));
      const mainOnMap = luckMap.find((m) => m.cell === cellMain);
      if (groups.length > 1) {
        list.push(Object.assign(base, { kind: 'undecided' }));
      } else if (mainOnMap && mainOnMap.luck === '길') {
        list.push(Object.assign(base, { kind: 'keep' }));
      } else {
        const single = guas.length === 1;
        const targets = DIRS.map((d, dir) => dir).filter((dir) => DIRS[dir].group === groups[0])
          .map((dir) => ({ dir, star: single ? star(guas[0], dir) : null }));
        // 생기, 천의·연년, 복위 순서. 같은 점수면 방위 번호 순서를 지킨다.
        if (single) targets.sort((a, b) => STARS[b.star].score - STARS[a.star].score || a.dir - b.dir);
        list.push(Object.assign(base, {
          kind: 'action',
          targets,
          cells: luckMap.filter((m) => m.luck === '길').map((m) => m.cell),
          effect: r1.luck === '길' ? 'r2_good' : r1.luck === '흉' ? 'r2_bad' : 'unknown'
        }));
        list.push({ id: 'B2', kind: 'action', targets, source_ids: ['S8'], source_level: '설계' });
      }
    }
    const answer = (id) => shape.items.find((i) => i.id === id).answer;
    if (answer('f5') === 'yes') list.push({ id: 'B3', kind: 'action', source_ids: ['S5'], source_level: '설계' });
    if (answer('f1') === 'no') list.push({ id: 'B4', kind: 'action', source_ids: ['S1'], source_level: '설계' });
    if (answer('f2') === 'no') list.push({ id: 'B5', kind: 'action', source_ids: ['S1', 'S4'], source_level: '설계' });
    if (r3.luck === '흉') list.push({ id: 'R3', kind: 'none', source_ids: ['S6', 'S9'], source_level: '2차' });
    return list;
  }

  return buildRemedies;
};
