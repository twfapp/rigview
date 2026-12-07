// RigView – Kopiëren, knippen en plakken van objecten (⌘C / ⌘X / ⌘V), ook via het rechtsklikmenu.
import { state, getObj, children, newId, nextFid, select, commit, emit, removeObjects } from '../core/store.js';
import { toast } from '../ui/dom.js';

let clip = null; // { objs: [...], roots: [ids] }

function collect(ids) {
  const out = new Map();
  const add = (o) => { if (!o || out.has(o.id)) return; out.set(o.id, JSON.parse(JSON.stringify(o))); children(o.id).forEach(add); };
  ids.map(getObj).forEach(add);
  return [...out.values()];
}

export const hasClip = () => !!clip?.objs.length;

export function copySel() {
  if (!state.selection.length) return false;
  const objs = collect(state.selection);
  clip = { objs, roots: objs.filter((o) => !o.parent || !objs.some((p) => p.id === o.parent)).map((o) => o.id) };
  toast(`${clip.roots.length} gekopieerd`);
  return true;
}

export function cutSel() {
  if (!copySel()) return;
  removeObjects([...state.selection]);
}

// point: [x,y,z] in de wereld (rechtsklik-positie) – anders 0,5 m verschoven
export function paste(point = null) {
  if (!hasClip()) return;
  const map = new Map();
  const objs = clip.objs.map((o) => { const n = JSON.parse(JSON.stringify(o)); n.id = newId(o.type === 'fixture' ? 'f' : 'o'); map.set(o.id, n.id); return n; });
  const roots = new Set(clip.roots.map((id) => map.get(id)));
  // middelpunt van de wortels voor plakken op een punt
  const rs = objs.filter((n) => roots.has(n.id));
  const c = [0, 1, 2].map((i) => rs.reduce((a, o) => a + o.position[i], 0) / rs.length);
  objs.forEach((n) => {
    if (n.parent && map.has(n.parent)) n.parent = map.get(n.parent);
    else if (roots.has(n.id)) {
      if (n.parent && !getObj(n.parent)) n.parent = null;
      if (point && !n.parent) n.position = [n.position[0] - c[0] + point[0], n.position[1], n.position[2] - c[2] + point[2]].map((v) => +v.toFixed(3));
      else n.position = [n.position[0] + 0.5, n.position[1], n.position[2] + (n.parent ? 0 : 0.5)].map((v) => +v.toFixed(3));
    }
  });
  let fid = nextFid();
  objs.filter((n) => n.type === 'fixture').forEach((n) => { n.fid = fid++; n.address = null; });
  state.doc.objects.push(...objs);
  emit('doc', { reason: 'add', ids: objs.map((o) => o.id) });
  select([...roots]);
  commit('Geplakt');
}
