import { h, icon, clear, numInput, row, toast } from './dom.js';
import { state, on, getObj, getType, updateObject, updateMany, selectedObjs, footprint, findFreeAddress, autoPatch, patchConflicts, select, children } from '../core/store.js';
import { KINDS, isMoving, aimsTiltOnly } from '../core/library.js';
import { registerPanel, isPanelShown } from './docks.js';
import { universes, isUniverseLive, fixtureOutput, stageToDesk } from '../core/dmx.js';
import { wheelColor, wheelGobo } from '../core/wheels.js';
import { canFix, fixGobo, fixColor } from './wheelFix.js';
import { realModelStatus, fetchRealModel } from '../app/actions/realModels.js';

// Echte naam van de lamp (merk + model + mode) in plaats van alleen de soort ("LED par")
function lampName(t) {
  const name = t.name || '';
  const man = (t.manufacturer || '').trim();
  return man && !name.toLowerCase().startsWith(man.toLowerCase()) ? `${man} ${name}` : name;
}

const GELS = [
  ['#ffffff', 'Open wit'], ['#ffd9a8', 'L205 ½ CTO'], ['#ffc27a', 'L204 CTO'], ['#cfe3ff', 'L202 ½ CTB'], ['#9cc2ff', 'L201 CTB'],
  ['#ff2a1a', 'L106 Rood'], ['#ff8a00', 'L105 Oranje'], ['#ffe600', 'L101 Geel'], ['#28e02c', 'L139 Groen'], ['#00d7ff', 'L118 Lichtblauw'],
  ['#1a3cff', 'L119 Donkerblauw'], ['#7a2bff', 'L181 Congo'], ['#ff2ac8', 'L128 Roze'], ['#ff7fb0', 'L035 Lichtroze'],
];

const DIMS = {
  truss: [['length', 'Lengte', 'm', 0.5, 40], ['size', 'Doorsnede', 'm', 0.15, 1]],
  pipe: [['length', 'Lengte', 'm', 0.5, 40], ['diameter', 'Diameter', 'm', 0.02, 0.2]],
  stage: [['width', 'Breedte', 'm', 0.5, 60], ['depth', 'Diepte', 'm', 0.5, 60], ['height', 'Hoogte', 'm', 0.05, 5]],
  box: [['width', 'Breedte', 'm', 0.05, 60], ['height', 'Hoogte', 'm', 0.05, 30], ['depth', 'Diepte', 'm', 0.05, 60]],
  wall: [['width', 'Breedte', 'm', 0.2, 80], ['height', 'Hoogte', 'm', 0.2, 30], ['thickness', 'Dikte', 'm', 0.01, 2]],
  screen: [['width', 'Breedte', 'm', 0.2, 40], ['height', 'Hoogte', 'm', 0.2, 20], ['brightness', 'Helderheid', '', 0, 1]],
  person: [['height', 'Lengte', 'm', 0.5, 2.5]],
  prop: [],
  model: [['scale', 'Schaal', '×', 0.01, 100]],
  seating: [['width', 'Breedte', 'm', 2, 80], ['rows', 'Rijen', '', 1, 60], ['rowDepth', 'Rijdiepte', 'm', 0.6, 1.5], ['rise', 'Stijging per rij', 'm', 0, 0.6], ['seatWidth', 'Stoelbreedte', 'm', 0.4, 0.8], ['aisle', 'Gangpad midden', 'm', 0, 4]],
  floor: [['width', 'Breedte', 'm', 1, 200], ['depth', 'Diepte', 'm', 1, 200]],
};
const TYPE_NAMES = { truss: 'Truss', pipe: 'Trekstang', stage: 'Toneel', box: 'Blok', wall: 'Wand', screen: 'LED-scherm', person: 'Persoon', prop: 'Instrument / podium', seating: 'Tribune', model: '3D-model (zaal/decor)', floor: 'Vloer', fixture: 'Fixture' };

// 3D-model: nagebouwd of echt (van de fabrikant, via GDTF Share)
function modelRow(t) {
  const st = realModelStatus(t);
  const line = (txt, btn) => h('div', { class: 'model-row' }, h('span', { class: 'hint' }, txt), btn || null);
  if (st === 'ok') return line(t.gdtf ? '3D-model: echt (uit het GDTF-bestand)' : `3D-model: echt (${t.realModel?.name || 'GDTF Share'})`);
  if (st === 'busy') return line('3D-model: ophalen uit GDTF Share…');
  if (st === 'available') return line('3D-model: nagebouwd. Het echte model staat in GDTF Share.', h('button', { class: 'btn sm primary', onclick: () => fetchRealModel(t.id) }, 'Echt model ophalen'));
  if (st === 'login') return line('3D-model: nagebouwd. Log in bij GDTF Share voor het echte model.', h('button', { class: 'btn sm', onclick: () => window.__rvActions?.fixtureBrowser('gdtf') }, 'Inloggen'));
  if (st === 'none') return line('3D-model: nagebouwd (niet gevonden in GDTF Share).');
  return line('3D-model: nagebouwd op de echte afmetingen.');
}

// Live DMX van deze lamp: per kanaal de waarde en wat RigView ervan maakt (kleur, gobo)
function shutterKind(t, v) {
  for (const [a, b, k] of t.shutterMap || [[0, 255, 'open']]) if (v >= a && v <= b) return k;
  return 'open';
}

function liveBox(o, t) {
  const body = h('div', { class: 'live-ch' });
  const box = h('div', { class: 'sec' }, h('h4', {}, 'Live DMX'), body);
  const LBL = { colorWheel: 'Kleurwiel', gobo: 'Gobo', goboRot: 'Gobo draaien', intensity: 'Dimmer', shutter: 'Shutter', pan: 'Pan', tilt: 'Tilt', zoom: 'Zoom', prism: 'Prisma', red: 'Rood', green: 'Groen', blue: 'Blauw', white: 'Wit', cyan: 'Cyaan', magenta: 'Magenta', yellow: 'Geel', ctc: 'CTO', focus: 'Focus', iris: 'Iris', frost: 'Frost' };
  let last = '';
  const draw = () => {
    if (!document.body.contains(box)) { clearInterval(timer); return; }
    const uni = universes.get(o.universe);
    if (!uni || !isUniverseLive(o.universe)) { if (last !== 'off') { clear(body).append(h('div', { class: 'hint' }, `Geen live data op universe ${o.universe}. De waarden verschijnen hier zodra je tafel stuurt.`)); last = 'off'; } return; }
    const rows = [];
    let gIdx = 0, cIdx = 0;
    const fixable = canFix(t);
    t.channels.forEach((c, i) => {
      const val = uni.data[o.address - 1 + i] || 0;
      let extra = null;
      if (c.attr === 'shutter') { const sh = shutterKind(t, val); extra = h('span', { class: `hint sh-${sh}` }, sh === 'open' ? 'open' : sh === 'closed' ? 'dicht' : 'strobe'); }
      const fixBtn = (fn) => (fixable ? h('button', { class: 'fix-btn', title: 'Klopt niet? Kies wat de lamp echt laat zien', onclick: fn }, '✎') : null);
      if (c.attr === 'colorWheel') { const second = cIdx++ > 0; const col = !second ? wheelColor(t, val) : (t.wheel2 ? wheelColor(t, val, t.wheel2) : null); extra = h('span', { class: 'live-x' }, col ? h('span', { class: 'sw', style: { background: col } }) : h('span', { class: 'hint' }, 'open'), fixBtn(() => fixColor(t, second, val))); }
      if (c.attr === 'gobo') { const second = gIdx++ > 0; const list = !second ? t.gobo : t.gobo2; const g = wheelGobo(t, val, list); extra = h('span', { class: 'live-x' }, g ? h('img', { class: 'gb', src: g.startsWith('data:') ? g : `./gobos/${g}` }) : h('span', { class: 'hint' }, 'open'), fixBtn(() => fixGobo(t, second, val))); }
      const name = LBL[c.attr] || c.label || (/Fine$/.test(c.attr) ? 'fijn' : '—');
      rows.push([`${i + 1}. ${name}${LBL[c.attr] && c.label ? ` · ${c.label}` : ''}`, val, extra, `${c.attr}:${val}`]);
    });
    const ign = fixtureOutput(o, performance.now() / 1000).shutterIgnored;
    const key = rows.map((r) => r[3]).join('|') + ign;
    if (key === last) return;
    last = key;
    clear(body).append(
      ...(ign ? [h('div', { class: 'live-warn' }, 'Shutter staat volgens het profiel dicht terwijl de dimmer open is. RigView geeft toch licht. Klopt het profiel/de mode met je tafel?')] : []),
      h('div', { class: 'hint' }, 'Beweeg op je tafel één functie: het kanaal dat verandert hoort bij die functie. Klopt het niet, dan is de mode anders dan op je tafel.'),
      ...rows.map(([l, v, x]) => h('div', { class: 'live-row' }, h('span', { class: 'l' }, l), h('b', {}, String(v)), x || h('span', {}))));
  };
  const timer = setInterval(draw, 300);
  setTimeout(draw, 0);
  return box;
}

export function initRight(actions) {
  let el = null;
  const render = () => {
    if (!el) return;
    clear(el);
    const sel = selectedObjs();
    if (!sel.length) return el.append(emptyState());
    if (sel.length === 1) return el.append(...single(sel[0]));
    el.append(...multi(sel));
  };

  function emptyState() {
    return h('div', {},
      h('div', { class: 'ph' }, h('div', { class: 'kind' }, 'Eigenschappen'), h('div', { class: 'title' }, 'Niets geselecteerd')),
      h('div', { class: 'sec' },
        h('h4', {}, 'Sneltoetsen'),
        ...[
          ['Klik', 'Selecteren (ook op het nummer)'], ['Rechtsklik', 'Menu (ook ctrl+klik / 2 vingers)'], ['⌫', 'Verwijderen'],
          ['⌘C / ⌘V', 'Kopiëren / plakken'], ['⌘D', 'Dupliceren'], ['⇧ / ⌘ + klik', 'Meerdere selecteren'], ['⌘ + slepen', 'Rechthoek-selectie'],
          ['W / E / Q', 'Verplaatsen / draaien / selecteren'], ['F', 'Inzoomen op selectie'], ['A', 'Richten op klik'], ['M', 'Meten'],
          ['1 2 3 4', 'Perspectief / boven / voor / zij'], ['Tab', 'Stage ↔ Bouwen'], ['B / O / I / P / U', 'Bibliotheek / ontwerp / eigenschappen / patch / universes'],
          ['Pijltjes', 'Verschuiven (⌥ = hoogte)'], ['Rechts slepen', 'Schuiven'], ['Scroll', 'Zoomen'],
        ].map(([k, v]) => h('div', { class: 'row', style: { gridTemplateColumns: '110px 1fr' } }, h('span', { class: 'kbd' }, k), h('span', { class: 'hint' }, v)))),
      h('div', { class: 'sec' }, h('h4', {}, 'Ontwerp'),
        row('Naam', textInput(state.doc.name, (v) => { state.doc.name = v; actions.touch(); })),
        h('div', { class: 'hint', style: { marginTop: '8px' } }, `${state.doc.objects.filter((o) => o.type === 'fixture').length} fixtures · ${state.doc.objects.filter((o) => o.type !== 'fixture').length} objecten`)));
  }

  function textInput(value, onChange) {
    const i = h('input', { class: 'inp', value: value || '' });
    i.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') i.blur(); });
    i.addEventListener('change', () => onChange(i.value));
    return i;
  }

  function vec3(values, onChange, { step = 0.01, unit = 'm', decimals = 2 } = {}) {
    const box = h('div', { class: 'vec' });
    ['X', 'Y', 'Z'].forEach((a, i) => box.append(numInput({ value: values[i], axis: a, step, decimals,
      onChange: (v) => { const n = [...values]; n[i] = v; onChange(n); } })));
    return box;
  }

  function colorInput(value, onChange) {
    const c = h('input', { type: 'color', value: value || '#ffffff' });
    c.addEventListener('change', () => onChange(c.value));
    return c;
  }

  function single(o) {
    const out = [];
    const t = o.type === 'fixture' ? getType(o.typeId) : null;
    out.push(h('div', { class: 'ph' },
      h('div', { class: 'kind', title: t ? KINDS[t.kind] : '' }, t ? `${lampName(t)} · ${t.channels.length} kanalen` : TYPE_NAMES[o.type] || o.type),
      h('div', { class: 'title' }, o.type === 'fixture' ? `${o.fid ?? ''}  ${o.name || t.name}` : (o.name || TYPE_NAMES[o.type]))));

    // Algemeen
    const gen = h('div', { class: 'sec' }, h('h4', {}, 'Algemeen'),
      row('Naam', textInput(o.name, (v) => updateObject(o.id, { name: v }, { label: 'Naam' }))));
    if (o.type === 'fixture') {
      gen.append(row('Fixturenr.', numInput({ value: o.fid, decimals: 0, step: 1, min: 0, onChange: (v) => updateObject(o.id, { fid: Math.round(v) }, { label: 'Fixturenummer' }) })));
      const typeSel = h('select', { class: 'inp', onchange: (e) => updateObject(o.id, { typeId: e.target.value }, { label: 'Type' }) },
        ...[...state.types.values()].map((tt) => h('option', { value: tt.id, selected: tt.id === o.typeId }, `${tt.builtin ? '' : '★ '}${tt.name}`)));
      gen.append(row('Type', typeSel));
    }
    out.push(gen);

    // Patch
    if (o.type === 'fixture') {
      const conflicts = patchConflicts();
      const n = footprint(o);
      const p = h('div', { class: 'sec' }, h('h4', {}, 'Patch', conflicts.has(o.id) ? h('span', { style: { color: 'var(--bad)' } }, 'ADRES-CONFLICT') : null),
        row('Universe', numInput({ value: o.universe, decimals: 0, step: 1, min: 1, max: 63999, onChange: (v) => updateObject(o.id, { universe: Math.round(v) }, { label: 'Universe' }) })),
        row('Adres', h('div', { style: { display: 'grid', gridTemplateColumns: '1fr auto', gap: '6px' } },
          numInput({ value: o.address, decimals: 0, step: 1, min: 1, max: 512, onChange: (v) => updateObject(o.id, { address: Math.round(v) }, { label: 'Adres' }) }),
          h('button', { class: 'btn sm', title: 'Eerste vrije adres in deze universe', onclick: () => {
            const u = o.universe || 1;
            const a = findFreeAddress(u, n, 1);
            if (a == null) return toast(`Universe ${u} is vol`);
            updateObject(o.id, { universe: u, address: a }, { label: 'Vrij adres' });
          } }, 'Vrij'))),
        h('div', { class: 'hint', style: { marginTop: '6px' } }, o.address ? `Bezet ${o.universe}.${o.address} t/m ${o.universe}.${o.address + n - 1}` : 'Nog niet gepatcht'));
      out.push(p);
      if (isMoving(t)) out.push(motionBox([o]));
      if (o.address) out.push(liveBox(o, t));
    }

    // Positie
    const parent = o.parent && getObj(o.parent);
    const pos = h('div', { class: 'sec' }, h('h4', {}, parent ? `Positie op ${parent.name || TYPE_NAMES[parent.type]}` : 'Positie'),
      row('Positie', vec3(o.position, (v) => updateObject(o.id, { position: v }, { label: 'Positie' }))),
      row('Rotatie', vec3(o.rotation, (v) => updateObject(o.id, { rotation: v }, { label: 'Rotatie' }), { step: 1, unit: '°', decimals: 1 })));
    const wp = actions.worldPosition(o.id);
    if (parent && (parent.type === 'truss' || parent.type === 'pipe')) {
      // plek op de truss zoals je hem op locatie meet: vanaf het linker- of rechteruiteinde
      const L = parent.length || 3;
      const setX = (x) => updateObject(o.id, { position: [+Math.max(-L / 2, Math.min(L / 2, x)).toFixed(3), o.position[1], o.position[2]] }, { label: 'Positie op truss' });
      pos.append(row('Vanaf links', numInput({ value: +(o.position[0] + L / 2).toFixed(3), unit: 'm', min: 0, max: L, step: 0.05, onChange: (v) => setX(v - L / 2) })),
        row('Vanaf rechts', numInput({ value: +(L / 2 - o.position[0]).toFixed(3), unit: 'm', min: 0, max: L, step: 0.05, onChange: (v) => setX(L / 2 - v) })));
    }
    if (parent && wp) pos.append(h('div', { class: 'hint', style: { marginTop: '6px' } }, `In de zaal: X ${wp.x.toFixed(2)} · hoogte ${wp.y.toFixed(2)} · Z ${wp.z.toFixed(2)} m`));
    if (o.type === 'fixture') {
      pos.append(row('Montage', h('div', { class: 'seg' },
        h('button', { class: `tb ${o.hang !== false ? 'on' : ''}`, onclick: () => updateObject(o.id, { hang: true }, { label: 'Hangend' }) }, 'Hangend'),
        h('button', { class: `tb ${o.hang === false ? 'on' : ''}`, onclick: () => updateObject(o.id, { hang: false }, { label: 'Staand' }) }, 'Staand'))));
      const rigs = state.doc.objects.filter((x) => x.type === 'truss' || x.type === 'pipe');
      if (rigs.length) {
        pos.append(row('Hangt aan', h('select', { class: 'inp', onchange: (e) => actions.reparent([o.id], e.target.value || null) },
          h('option', { value: '' }, '— los in de ruimte —'),
          ...rigs.map((r) => h('option', { value: r.id, selected: r.id === o.parent }, r.name || TYPE_NAMES[r.type])))));
      }
    }
    out.push(pos);

    // Afmetingen
    if (DIMS[o.type]) {
      const d = h('div', { class: 'sec' }, h('h4', {}, 'Afmetingen'));
      DIMS[o.type].forEach(([k, label, unit, min, max]) => d.append(row(label, numInput({ value: o[k], unit, min, max, step: 0.01, decimals: 3, onChange: (v) => updateObject(o.id, { [k]: v }, { label }) }))));
      if (o.type === 'truss') d.append(row('Vorm', h('div', { class: 'seg' },
        h('button', { class: `tb ${o.style !== 'tri' ? 'on' : ''}`, onclick: () => updateObject(o.id, { style: 'box' }) }, 'Vierkant'),
        h('button', { class: `tb ${o.style === 'tri' ? 'on' : ''}`, onclick: () => updateObject(o.id, { style: 'tri' }) }, 'Driehoek'))));
      if (o.type === 'model') {
        const UN = { auto: 'Automatisch', m: 'meter', cm: 'centimeter', mm: 'millimeter', in: 'inch', ft: 'feet' };
        d.append(row('Eenheid', h('select', { class: 'inp', onchange: (e) => updateObject(o.id, { unit: e.target.value }, { label: 'Eenheid' }) }, ...Object.entries(UN).map(([k, v]) => h('option', { value: k, selected: (o.unit || 'auto') === k }, v)))));
        d.append(row('Z is boven', h('input', { type: 'checkbox', checked: !!o.zUp, onchange: (e) => updateObject(o.id, { zUp: e.target.checked }, { label: 'Oriëntatie' }) })));
      } else d.append(row('Kleur', h('div', { class: 'color' }, colorInput(o.color, (v) => updateObject(o.id, { color: v }, { label: 'Kleur' })))));
      out.push(d);
    }

    // Specificaties van de fixture (uit de bibliotheek)
    if (o.type === 'fixture') {
      const ph = t.physical || {};
      const sp = (l, v) => (v ? h('div', { class: 'fb-spec' }, h('span', {}, l), h('b', {}, v)) : null);
      out.push(h('div', { class: 'sec' }, h('h4', {}, 'Specificaties'),
        h('div', { class: 'fb-specs', style: { gridTemplateColumns: '1fr' } },
          sp('Fabrikant', t.manufacturer),
          sp('Afmetingen', ph.width ? `${ph.width} × ${ph.height} × ${ph.depth} mm` : null),
          sp('Gewicht', ph.weight ? `${ph.weight} kg` : null),
          sp('Vermogen', ph.power ? `${ph.power} W` : null),
          sp('Lichtbron', ph.lamp || null),
          sp('Lichtstroom', `${ph.lumens ? '' : '± '}${(t.lumens || 0).toLocaleString('nl-NL')} lm`),
          sp('Bundel', `${t.beam.min}${t.beam.max !== t.beam.min ? '–' + t.beam.max : ''}°`),
          sp('Pan / tilt', isMoving(t) ? `${t.pan}° / ${t.tilt}°` : null),
          sp("Gobo's", t.gobo ? String(t.gobo.filter((g) => g.img).length) : null),
          sp('Kleuren', t.wheel ? `${t.wheel.length} op het wiel` : (t.channels.some((c) => c.attr === 'red') ? 'RGB-menging' : t.channels.some((c) => c.attr === 'cyan') ? 'CMY-menging' : null))),
        modelRow(t)));
    }

    // Truss-acties
    if (o.type === 'truss' || o.type === 'pipe') {
      const kids = children(o.id).filter((c) => c.type === 'fixture');
      // belasting: gewicht en vermogen van alles wat eraan hangt
      let kg = 0, watt = 0, unknown = 0;
      kids.forEach((c) => { const ph = getType(c.typeId).physical || {}; if (ph.weight) kg += ph.weight; else unknown++; if (ph.power) watt += ph.power; });
      const selfKg = o.type === 'truss' ? (o.length || 0) * (o.style === 'tri' ? 4.5 : 6) : (o.length || 0) * 2.5;
      out.push(h('div', { class: 'sec' }, h('h4', {}, 'Belasting'),
        h('div', { class: 'fb-specs', style: { gridTemplateColumns: '1fr' } },
          h('div', { class: 'fb-spec' }, h('span', {}, 'Fixtures'), h('b', {}, `${kg.toFixed(1)} kg${unknown ? ` (+${unknown} onbekend)` : ''}`)),
          h('div', { class: 'fb-spec' }, h('span', {}, `${o.type === 'truss' ? 'Truss' : 'Stang'} zelf (schatting)`), h('b', {}, `${selfKg.toFixed(0)} kg`)),
          h('div', { class: 'fb-spec' }, h('span', {}, 'Totaal'), h('b', {}, `${(kg + selfKg).toFixed(0)} kg`)),
          h('div', { class: 'fb-spec' }, h('span', {}, 'Vermogen'), h('b', {}, `${(watt / 1000).toFixed(2)} kW · ${(watt / 230).toFixed(1)} A bij 230 V`)))));
      out.push(h('div', { class: 'sec' }, h('h4', {}, `Fixtures (${kids.length})`),
        h('div', { class: 'btns' },
          h('button', { class: 'btn primary sm', onclick: () => actions.fillTruss(o.id) }, icon('plus'), 'Vul met fixtures'),
          kids.length ? h('button', { class: 'btn sm', onclick: () => select(kids.map((k) => k.id)) }, 'Selecteer fixtures') : null)));
    }

    // Richten & kleur voor fixtures
    if (o.type === 'fixture') {
      if (!isMoving(t)) {
        // balken kantelen alleen: tilt in graden (0 = recht uit de beugel), of een richtpunt (dan alleen de tilt ernaartoe)
        const tiltOnly = aimsTiltOnly(t);
        const curTilt = () => (o.focus ? (actions.viewport().aimAngles(o.id, o.focus, { tiltOnly: true })?.tilt ?? 0) : (o.aimTilt ?? 0));
        const tiltRow = tiltOnly && t.shape !== 'bar4' ? row('Tilt', numInput({ value: +curTilt().toFixed(1), unit: '°', step: 5, decimals: 1, min: -180, max: 180,
          onChange: (v) => updateObject(o.id, { focus: null, aimPan: 0, aimTilt: v }, { label: 'Tilt' }) })) : null;
        const aim = t.shape === 'bar4' ? null : h('div', { class: 'sec' }, h('h4', {}, tiltOnly ? 'Richten (alleen kantelen)' : 'Richten'),
          tiltRow,
          o.focus ? row('Richtpunt', vec3(o.focus, (v) => updateObject(o.id, { focus: v }, { label: 'Richtpunt' })))
            : h('div', { class: 'hint', style: { marginBottom: '6px' } }, tiltOnly ? 'Geen richtpunt; de balk kantelt met de tilt hierboven.' : 'Geen richtpunt; de lamp wijst recht uit de beugel.'),
          h('div', { class: 'btns', style: { marginTop: '8px' } },
            h('button', { class: 'btn primary sm', onclick: () => actions.aimSelected() }, icon('target'), 'Klik om te richten'),
            o.focus ? h('button', { class: 'btn sm', onclick: () => updateObject(o.id, { focus: null }, { label: 'Richtpunt gewist' }) }, 'Wissen') : null));
        if (aim) out.push(aim);
        // LED-strip: lengte per strip (de lichtstrook loopt over de hele lengte)
        if (t.shape === 'strip') {
          const L = +o.length || (t.physical?.width || 2000) / 1000;
          out.push(h('div', { class: 'sec' }, h('h4', {}, 'LED-strip'),
            row('Lengte', numInput({ value: L, step: 0.1, decimals: 2, unit: 'm', min: 0.2, max: 50, onChange: (v) => updateObject(o.id, { length: v }, { label: 'Lengte strip' }) })),
            h('div', { class: 'hint' }, 'Liggend (niet hangend) = licht omhoog, bv. op een balkonrand. Hangend = licht omlaag.')));
        }
        // losse koppen (Compar Kit JR): per spot een eigen richting
        if (t.shape === 'bar4') {
          const cur = [0, 1, 2, 3].map((k) => ({ pan: 0, tilt: 0, ...((o.headAim || [])[k] || {}) }));
          const setHead = (k, key, val) => { const n = cur.map((x) => ({ ...x })); n[k][key] = val; updateObject(o.id, { headAim: n }, { label: `Richting spot ${k + 1}` }); };
          const preset = (arr, label) => updateObject(o.id, { headAim: arr }, { label });
          const deg = (k, key, min, max) => numInput({ value: cur[k][key], step: 1, decimals: 0, unit: '°', min, max, onChange: (v) => setHead(k, key, v) });
          out.push(h('div', { class: 'sec' }, h('h4', {}, 'Richting per spot'),
            h('div', { class: 'hint', style: { marginBottom: '6px' } }, 'Elke spot staat in een eigen beugel. Kantelen = in de beugel, draaien = de beugel rond.'),
            row('', h('div', { class: 'vec' }, h('span', { class: 'hint' }, 'Kantelen'), h('span', { class: 'hint' }, 'Draaien'))),
            ...[0, 1, 2, 3].map((k) => row(`Spot ${k + 1}`, h('div', { class: 'vec' }, deg(k, 'tilt', -110, 110), deg(k, 'pan', -180, 180)))),
            h('div', { class: 'btns', style: { marginTop: '8px' } },
              h('button', { class: 'btn sm', onclick: () => preset([0, 1, 2, 3].map(() => ({ pan: 0, tilt: 0 })), 'Spots recht') }, 'Alles recht'),
              h('button', { class: 'btn sm', onclick: () => preset([-36, -12, 12, 36].map((a) => ({ pan: 90, tilt: a })), 'Spots als waaier') }, 'Waaier'),
              h('button', { class: 'btn sm', onclick: () => preset([30, -30, 30, -30].map((a) => ({ pan: 0, tilt: a })), 'Spots kruislings') }, 'Om en om'))));
        }
      }
      const hasColor = t.channels.some((c) => ['red', 'cyan', 'colorWheel'].includes(c.attr));
      if (!hasColor) {
        out.push(h('div', { class: 'sec' }, h('h4', {}, 'Kleurfilter (gel)'),
          h('div', { class: 'color' }, colorInput(o.gel || '#ffffff', (v) => updateObject(o.id, { gel: v }, { label: 'Gel' })), h('span', { class: 'hint' }, GELS.find((g) => g[0] === o.gel)?.[1] || '')),
          h('div', { class: 'swatches', style: { marginTop: '8px' } }, ...GELS.map(([c, n]) => h('div', { class: 'sw', title: n, style: { background: c }, onclick: () => updateObject(o.id, { gel: c }, { label: 'Gel' }) })))));
      }
    }

    out.push(h('div', { class: 'sec' }, h('div', { class: 'btns' },
      h('button', { class: 'btn sm', onclick: () => actions.duplicate() }, icon('copy'), 'Dupliceren'),
      h('button', { class: 'btn sm', onclick: () => actions.frame(state.selection) }, icon('focus'), 'Inzoomen'),
      h('button', { class: 'btn sm danger', onclick: () => actions.remove() }, icon('trash'), 'Verwijderen'))));
    return out;
  }

  // Pan/tilt van moving heads: startpositie (Default op de Hog), verschuiving (Offset) en omkeren, voor één of meer lampen
  function motionBox(list) {
    const ids = list.map((o) => o.id), o0 = list[0];
    const half = (o, ax) => (getType(o.typeId)[ax] || (ax === 'pan' ? 540 : 270)) / 2;
    const lim = (o, ax, v) => +Math.max(-half(o, ax), Math.min(half(o, ax), v)).toFixed(1);
    const mixed = (k) => list.some((o) => (o[k] || 0) !== (o0[k] || 0));
    // de previewstand van pan/tilt loslaten, anders zie je de startpositie niet
    const free = (o) => { const p = { ...(o.preview || {}) }; delete p.pan; delete p.tilt; return p; };
    const setHome = (ax, key) => (v) => updateMany(ids, (o) => ({ [key]: lim(o, ax, v), preview: free(o) }), { label: 'Startpositie' });
    const deg = (key, max, onChange) => numInput({ value: o0[key] || 0, unit: mixed(key) ? '° (verschilt)' : '°', step: 1, decimals: 1, min: -max, max, onChange });
    const inv = (key, txt) => { const c = h('input', { type: 'checkbox', checked: list.every((o) => o[key]), onchange: (e) => updateMany(ids, { [key]: e.target.checked }, { label: txt }) }); c.indeterminate = mixed(key); return h('label', { class: 'check' }, c, txt); };
    const maxHalf = (ax) => Math.max(...list.map((o) => half(o, ax)));
    return h('div', { class: 'sec', 'data-sec': 'motion' }, h('h4', {}, 'Pan / tilt'),
      row('Start pan', deg('homePan', maxHalf('pan'), setHome('pan', 'homePan'))),
      row('Start tilt', deg('homeTilt', maxHalf('tilt'), setHome('tilt', 'homeTilt'))),
      h('div', { class: 'btns', style: { margin: '6px 0' } },
        h('button', { class: 'btn sm', title: 'De stand van nu (van de tafel, de Programmer of Richten) bewaren als startpositie', onclick: () => {
          updateMany(ids, (o) => { const f = fixtureOutput(o, performance.now() / 1000), d = stageToDesk(o, f.pan, f.tilt); return { homePan: lim(o, 'pan', d.pan), homeTilt: lim(o, 'tilt', d.tilt), preview: free(o) }; }, { label: 'Startpositie' });
          toast(list.length > 1 ? `Startpositie bewaard voor ${list.length} lampen` : 'Startpositie bewaard');
        } }, 'Stand van nu = start'),
        h('button', { class: 'btn sm', title: 'Pan en tilt uit de Programmer loslaten', onclick: () => updateMany(ids, (o) => ({ preview: free(o) }), { label: 'Naar startpositie' }) }, 'Naar start')),
      h('div', { class: 'hint', style: { marginBottom: '8px' } }, 'Hier staat de lamp zolang de tafel hem niet aanstuurt. Zelfde graden als op de Hog (0 = midden).'),
      row('Verschuif pan', deg('panOffset', 360, (v) => updateMany(ids, { panOffset: v }, { label: 'Verschuiving pan' }))),
      row('Verschuif tilt', deg('tiltOffset', 180, (v) => updateMany(ids, { tiltOffset: v }, { label: 'Verschuiving tilt' }))),
      h('div', { class: 'btns', style: { marginTop: '6px' } }, inv('panInvert', 'Pan omkeren'), inv('tiltInvert', 'Tilt omkeren')),
      h('div', { class: 'hint', style: { marginTop: '6px' } }, 'Verschuiven en omkeren gelden ook met DMX. Alleen nodig als de lamp in RigView een andere kant op wijst dan in het echt, bv. pan 90° als hij een kwartslag gedraaid hangt.'));
  }

  function multi(sel) {
    const fx = sel.filter((o) => o.type === 'fixture');
    const out = [h('div', { class: 'ph' }, h('div', { class: 'kind' }, 'Meerdere objecten'), h('div', { class: 'title' }, `${sel.length} geselecteerd${fx.length ? ` · ${fx.length} fixtures` : ''}`))];
    if (fx.length) {
      const ids = fx.map((f) => f.id).sort((a, b) => (getObj(a).fid || 0) - (getObj(b).fid || 0));
      let fidStart = Math.min(...fx.map((f) => f.fid || 1));
      let uni = fx[0].universe || 1, addr = 1;
      out.push(h('div', { class: 'sec' }, h('h4', {}, 'Nummeren & patchen'),
        h('div', { class: 'hint', style: { marginBottom: '6px' } }, 'Volgorde: van links naar rechts in de zaal (per truss).'),
        row('Nummer vanaf', h('div', { style: { display: 'grid', gridTemplateColumns: '1fr auto', gap: '6px' } },
          numInput({ value: fidStart, decimals: 0, step: 1, min: 1, onChange: (v) => (fidStart = Math.round(v)) }),
          h('button', { class: 'btn sm', onclick: () => actions.renumber(fx.map((f) => f.id), fidStart) }, 'Nummer'))),
        row('Universe', numInput({ value: uni, decimals: 0, step: 1, min: 1, onChange: (v) => (uni = Math.round(v)) })),
        row('Vanaf adres', h('div', { style: { display: 'grid', gridTemplateColumns: '1fr auto', gap: '6px' } },
          numInput({ value: addr, decimals: 0, step: 1, min: 1, max: 512, onChange: (v) => (addr = Math.round(v)) }),
          h('button', { class: 'btn sm primary', onclick: () => { autoPatch(ids, uni, addr); toast(`${ids.length} fixtures gepatcht`); } }, 'Patch'))),
        h('div', { class: 'btns', style: { marginTop: '8px' } },
          h('button', { class: 'btn sm', onclick: () => updateMany(ids, { universe: null, address: null }, { label: 'Unpatch' }) }, 'Unpatch'))));

      const allTypes = [...state.types.values()];
      out.push(h('div', { class: 'sec' }, h('h4', {}, 'Fixtures'),
        row('Type', h('select', { class: 'inp', onchange: (e) => e.target.value && updateMany(ids, { typeId: e.target.value }, { label: 'Type' }) },
          h('option', { value: '' }, new Set(fx.map((f) => f.typeId)).size > 1 ? '— gemengd —' : getType(fx[0].typeId).name),
          ...allTypes.map((tt) => h('option', { value: tt.id }, tt.name)))),
        row('Montage', h('div', { class: 'seg' },
          h('button', { class: 'tb', onclick: () => updateMany(ids, { hang: true }, { label: 'Hangend' }) }, 'Hangend'),
          h('button', { class: 'tb', onclick: () => updateMany(ids, { hang: false }, { label: 'Staand' }) }, 'Staand'))),
        h('div', { class: 'swatches', style: { marginTop: '8px' } }, ...GELS.map(([c, n]) => h('div', { class: 'sw', title: `Gel: ${n}`, style: { background: c }, onclick: () => updateMany(ids, { gel: c }, { label: 'Gel' }) }))),
        h('div', { class: 'btns', style: { marginTop: '10px' } },
          h('button', { class: 'btn sm primary', onclick: () => actions.aimSelected() }, icon('target'), 'Richt allemaal op klik'))));
    }
    const heads = fx.filter((f) => isMoving(getType(f.typeId)));
    if (heads.length) out.push(motionBox(heads));
    out.push(h('div', { class: 'sec' }, h('h4', {}, 'Uitlijnen'),
      h('div', { class: 'btns' },
        h('button', { class: 'btn sm', onclick: () => actions.distribute(0) }, 'Verdeel gelijk (X)'),
        h('button', { class: 'btn sm', onclick: () => actions.alignAxis(1) }, 'Zelfde hoogte'),
        h('button', { class: 'btn sm', onclick: () => actions.alignAxis(2) }, 'Zelfde diepte (Z)'))));
    out.push(h('div', { class: 'sec' }, h('div', { class: 'btns' },
      h('button', { class: 'btn sm', onclick: () => actions.duplicate() }, icon('copy'), 'Dupliceren'),
      h('button', { class: 'btn sm', onclick: () => actions.frame(state.selection) }, icon('focus'), 'Inzoomen'),
      h('button', { class: 'btn sm danger', onclick: () => actions.remove() }, icon('trash'), 'Verwijderen'))));
    return out;
  }

  registerPanel('props', { title: () => 'Eigenschappen', render: (b) => { el = b; b.classList.add('props-panel'); render(); } });
  const show = () => { if (isPanelShown('props')) render(); };
  let pend = false;
  const soon = () => { if (pend) return; pend = true; requestAnimationFrame(() => { pend = false; if (!el || !el.contains(document.activeElement) || document.activeElement === document.body) show(); else renderKeepFocus(); }); };
  // Bij focus in een veld: pas opnieuw tekenen na blur
  const renderKeepFocus = () => { const a = document.activeElement; a.addEventListener('blur', () => setTimeout(show, 0), { once: true }); };
  ['selection', 'object', 'doc', 'changed', 'real-model', 'library'].forEach((e) => on(e, soon));
}
