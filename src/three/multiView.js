// RigView – indeling van de 3D-vakken (1, 2 naast elkaar, 2 boven elkaar, 3 of 4 aanzichten).
import { on } from '../core/store.js';
import { getPrefs, setPref } from '../core/prefs.js';
import { ViewCell } from './viewCell.js';

export const VIEW_LAYOUTS = {
  1: 'Eén aanzicht',
  '2h': 'Twee naast elkaar',
  '2v': 'Twee boven elkaar',
  3: 'Groot + twee kleine',
  4: 'Vier aanzichten',
};
const COUNT = { 1: 1, '2h': 2, '2v': 2, 3: 3, 4: 4 };

export function initMultiView(viewport) {
  const box = document.getElementById('views');
  const cells = [];

  const apply = () => {
    const p = getPrefs().views;
    const layout = VIEW_LAYOUTS[p.layout] ? String(p.layout) : '1';
    box.dataset.layout = layout;
    const need = COUNT[layout] - 1;
    while (cells.length > need) cells.pop().dispose();
    while (cells.length < need) {
      const i = cells.length + 1;
      const el = document.createElement('div');
      el.className = 'cell';
      box.append(el);
      const mode = p.cells[i] || ['persp', 'top', 'front', 'side'][i];
      cells.push(new ViewCell(viewport, el, mode, (m) => {
        const arr = [...getPrefs().views.cells];
        arr[i] = m;
        setPref('views.cells', arr);
      }));
    }
    cells.forEach((c, k) => { const m = p.cells[k + 1]; if (m && m !== c.mode) c.setMode(m); });
    setTimeout(() => viewport.resize(), 0);
  };

  viewport.extraCells = cells;
  apply();
  on('prefs', ({ path }) => { if (path === '*' || path === 'views.layout') apply(); });
}
