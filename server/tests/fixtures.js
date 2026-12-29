'use strict';

const App = require('../../app/js/app');
const { birthYear, sex, ipchun, ...first } = App.toInput(App.EXAMPLE);
const layout = () => ({
  product: 'layout', gua: 0, houses: [structuredClone(first)],
  rooms: [{ cell: 5, room: 'bedroom' }, { cell: 7, room: 'desk' }, { cell: 0, room: 'living' }]
});
const compare = () => ({
  product: 'compare', gua: 0,
  houses: [first, { ...first, heading: 225, cellDoor: 7, cellMain: 0, cellKitchen: 5, shape: { ...first.shape, f5: 'yes' } },
    { ...first, heading: 135, cellDoor: 7, cellMain: 2, cellKitchen: 6 }].map(x => structuredClone(x)),
  period: { from: '2026-12-09', to: '2026-12-19', directions: ['동', '서', '남'] }
});

module.exports = { layout, compare };
