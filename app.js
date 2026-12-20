import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const $ = (s) => document.querySelector(s);
const GAP = 60; // mm between cases in side-by-side mode
const DEFAULTS = ['a4-h2o:stand', 'q58:stand', 'nr200p:stand', 'revolt3:stand'];

const state = {
  cases: [],
  sel: new Map(), // case id -> orientation id
  mode: 'side',   // 'side' | 'overlay'
  maxL: 30,
  mobo: 'itx',
};

// ---------- data helpers ----------
const orient = (c, id) => c.orientations.find((o) => o.id === id) || c.orientations[0];
const boxL = (o) => (o.w * o.h * o.d) / 1e6;
const volume = (c, o) => (c.specL != null ? c.specL : boxL(o));
const fmtL = (c, o) => (c.specL != null ? '' : '~') + volume(c, o).toFixed(1) + ' L';
const MOBO_RANK = { itx: 0, matx: 1, atx: 2 };
const MOBO_LABEL = { itx: 'ITX', matx: 'mATX', atx: 'ATX' };
const moboOf = (c) => c.mobo || 'itx';
const fitsBoard = (c) => MOBO_RANK[moboOf(c)] >= MOBO_RANK[state.mobo];
const refCase = () => state.cases.find((c) => c.ref);

// ---------- three.js scene ----------
const canvas = $('#c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x14161a);
const camera = new THREE.PerspectiveCamera(35, 1, 10, 20000);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI / 2 - 0.02;

scene.add(new THREE.HemisphereLight(0xffffff, 0x303640, 1.6));
const sun = new THREE.DirectionalLight(0xffffff, 1.4);
sun.position.set(400, 900, 600);
scene.add(sun);

const grid = new THREE.GridHelper(2400, 24, 0x4a5262, 0x2b3039); // 100 mm cells
scene.add(grid);

const group = new THREE.Group();
scene.add(group);
const labelsEl = $('#labels');
let labelItems = []; // { el, pos: Vector3 }

function disposeGroup() {
  group.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) o.material.dispose();
  });
  group.clear();
  labelsEl.replaceChildren();
  labelItems = [];
}

function selected() {
  return state.cases
    .filter((c) => state.sel.has(c.id))
    .sort((a, b) => volume(a, a.orientations[0]) - volume(b, b.orientations[0]))
    .map((c) => ({ c, o: orient(c, state.sel.get(c.id)) }));
}

function rebuild(refit = true) {
  disposeGroup();
  const items = selected();
  $('#msg').hidden = items.length > 0;
  $('#msg').textContent = 'Tick a case on the left';

  const overlay = state.mode === 'overlay';
  const total = items.reduce((s, it) => s + it.o.w, 0) + GAP * Math.max(0, items.length - 1);
  let x = -total / 2;

  items.forEach(({ c, o }, i) => {
    const cx = overlay ? 0 : x + o.w / 2;
    if (!overlay) x += o.w + GAP;
    const color = new THREE.Color(c.color);

    const geo = new RoundedBoxGeometry(o.w, o.h, o.d, 3, Math.min(8, o.w / 6, o.h / 6, o.d / 6));
    const mat = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.55,
      metalness: 0.15,
      transparent: overlay,
      opacity: overlay ? 0.14 : 1,
      depthWrite: !overlay,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(cx, o.h / 2, 0);
    group.add(mesh);

    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(o.w, o.h, o.d)),
      new THREE.LineBasicMaterial({ color: overlay ? color : 0x000000, transparent: true, opacity: overlay ? 0.95 : 0.35 })
    );
    edges.position.copy(mesh.position);
    group.add(edges);

    const el = document.createElement('div');
    el.className = 'label';
    el.textContent = c.name;
    const small = document.createElement('small');
    small.textContent = fmtL(c, o);
    el.appendChild(small);
    labelsEl.appendChild(el);
    labelItems.push({ el, pos: new THREE.Vector3(cx, o.h + 8, 0), row: overlay ? i : 0 });
  });

  if (refit) fitCamera('iso');
  renderTable(items);
  writeHash();
}

function fitCamera(view) {
  const box = new THREE.Box3().setFromObject(group);
  if (box.isEmpty()) { box.set(new THREE.Vector3(-150, 0, -150), new THREE.Vector3(150, 300, 150)); }
  const center = box.getCenter(new THREE.Vector3());
  const radius = Math.max(box.getSize(new THREE.Vector3()).length() / 2, 150);
  const dist = (radius / Math.sin((camera.fov * Math.PI) / 360)) * 1.05;
  const dirs = {
    iso: new THREE.Vector3(0.55, 0.5, 1),
    front: new THREE.Vector3(0, 0.08, 1),
    side: new THREE.Vector3(1, 0.08, 0),
    top: new THREE.Vector3(0, 1, 0.001),
  };
  const dir = (dirs[view] || dirs.iso).clone().normalize();
  controls.target.copy(center);
  camera.position.copy(center).addScaledVector(dir, dist);
  camera.near = Math.max(5, dist / 100);
  camera.far = dist * 20;
  camera.updateProjectionMatrix();
  controls.update();
}

function resize() {
  const r = canvas.parentElement.getBoundingClientRect();
  if (r.width === 0 || r.height === 0) return;
  renderer.setSize(r.width, r.height, false);
  camera.aspect = r.width / r.height;
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(canvas.parentElement);

const tmp = new THREE.Vector3();
renderer.setAnimationLoop(() => {
  controls.update();
  renderer.render(scene, camera);
  const w = canvas.clientWidth, h = canvas.clientHeight;
  for (const it of labelItems) {
    tmp.copy(it.pos).project(camera);
    const behind = tmp.z > 1;
    it.el.style.display = behind ? 'none' : '';
    it.el.style.left = ((tmp.x * 0.5 + 0.5) * w) + 'px';
    it.el.style.top = ((-tmp.y * 0.5 + 0.5) * h - it.row * (w < 600 ? 17 : 22)) + 'px';
  }
});

// ---------- sidebar list ----------
function renderList() {
  const ul = $('#list');
  ul.replaceChildren();
  const sorted = [...state.cases].sort((a, b) => volume(a, a.orientations[0]) - volume(b, b.orientations[0]));
  for (const c of sorted) {
    const o0 = c.orientations[0];
    if ((volume(c, o0) > state.maxL || !fitsBoard(c)) && !state.sel.has(c.id)) continue;
    const li = document.createElement('li');
    if (c.ref) li.classList.add('ref');
    if (!state.sel.has(c.id)) li.classList.add('off');

    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.id = 'cb-' + c.id;
    cb.checked = state.sel.has(c.id);
    cb.addEventListener('change', () => {
      if (cb.checked) state.sel.set(c.id, c.orientations[0].id); else state.sel.delete(c.id);
      li.classList.toggle('off', !cb.checked);
      rebuild(true);
    });

    const name = document.createElement('label');
    name.className = 'name';
    name.htmlFor = cb.id;
    const sw = document.createElement('span');
    sw.className = 'sw';
    sw.style.background = c.color;
    sw.style.display = 'inline-block';
    sw.style.marginRight = '8px';
    name.append(sw, c.name);

    const vol = document.createElement('span');
    vol.className = 'vol';
    vol.textContent = fmtL(c, o0);

    const mb = document.createElement('span');
    mb.className = 'mb' + (fitsBoard(c) ? '' : ' bad');
    mb.textContent = MOBO_LABEL[moboOf(c)];
    mb.title = fitsBoard(c) ? 'Largest board: ' + MOBO_LABEL[moboOf(c)] + (c.moboNote ? '. ' + c.moboNote : '')
      : 'Does not take ' + MOBO_LABEL[state.mobo] + ' boards (largest: ' + MOBO_LABEL[moboOf(c)] + ')';
    name.append(' ', mb);

    li.append(cb, name, vol);

    if (c.orientations.length > 1) {
      const sel = document.createElement('select');
      sel.setAttribute('aria-label', c.name + ' placement');
      for (const o of c.orientations) {
        const opt = document.createElement('option');
        opt.value = o.id;
        opt.textContent = o.label;
        sel.appendChild(opt);
      }
      sel.value = state.sel.get(c.id) || c.orientations[0].id;
      sel.addEventListener('change', () => {
        state.sel.set(c.id, sel.value);
        cb.checked = true;
        li.classList.remove('off');
        rebuild(true);
      });
      li.appendChild(sel);
    }
    ul.appendChild(li);
  }
  if (!ul.children.length) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = 'No cases up to ' + state.maxL + ' L take ' + MOBO_LABEL[state.mobo] + ' boards. Raise the size limit or pick a smaller board.';
    ul.appendChild(li);
  }
}

// ---------- table ----------
const COLS = ['Case', 'Placement', 'W x H x D (mm)', 'Volume', 'vs reference', 'Footprint', 'GPU max', 'CPU cooler', 'PSU', 'Board', 'Notes'];
function cell(tr, text, cls) {
  const td = document.createElement('td');
  if (cls) td.className = cls;
  td.dataset.label = COLS[tr.children.length] || ''; // shown as the row label on narrow screens
  td.textContent = text;
  tr.appendChild(td);
  return td;
}

function renderTable(items) {
  const tbody = $('#table tbody');
  tbody.replaceChildren();
  const ref = refCase();
  const refVol = ref ? volume(ref, ref.orientations[0]) : null;
  for (const { c, o } of items) {
    const tr = document.createElement('tr');
    if (c.ref) tr.classList.add('ref');
    const nameTd = cell(tr, c.name + ' ');
    if (c.check) {
      const w = document.createElement('span');
      w.className = 'warn';
      w.textContent = '\u26A0';
      w.title = 'Sources disagree on: ' + c.check;
      nameTd.appendChild(w);
    }
    cell(tr, o.label);
    cell(tr, `${o.w} x ${o.h} x ${o.d}`, 'num');
    cell(tr, fmtL(c, o), 'num');

    const v = volume(c, o);
    const dTd = cell(tr, '', 'num');
    if (refVol != null && !c.ref) {
      const diff = v - refVol;
      const pct = (diff / refVol) * 100;
      dTd.textContent = `${diff >= 0 ? '+' : ''}${diff.toFixed(1)} L (${diff >= 0 ? '+' : ''}${pct.toFixed(0)}%)`;
      dTd.classList.add(diff > 0 ? 'up' : 'down');
    } else {
      dTd.textContent = c.ref ? 'reference' : '';
    }

    cell(tr, `${Math.round((o.w * o.d) / 100)} cm\u00B2`, 'num');
    cell(tr, c.gpuMax ? c.gpuMax + ' mm' : 'n/a', 'num');
    cell(tr, c.cooler || 'n/a');
    cell(tr, c.psu || 'n/a');
    cell(tr, MOBO_LABEL[moboOf(c)] + (c.moboNote ? ' (' + c.moboNote.replace(/\.$/, '') + ')' : ''));

    const notes = cell(tr, c.notes + ' ', 'notes');
    (c.src || []).forEach((u, i) => {
      const a = document.createElement('a');
      a.href = u;
      a.textContent = 'source ' + (i + 1);
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      notes.appendChild(a);
    });
    tbody.appendChild(tr);
  }
}

// ---------- URL hash ----------
function writeHash() {
  const sel = [...state.sel].map(([id, o]) => id + ':' + o).join(',');
  const q = { sel, mode: state.mode };
  if (state.mobo !== 'itx') q.mobo = state.mobo;
  const h = new URLSearchParams(q).toString();
  history.replaceState(null, '', '#' + h);
}

function readHash() {
  const p = new URLSearchParams(location.hash.slice(1));
  if (p.get('mode') === 'overlay') state.mode = 'overlay';
  if (p.get('mobo') in MOBO_RANK) state.mobo = p.get('mobo');
  const raw = p.has('sel') ? p.get('sel') : DEFAULTS.join(',');
  for (const part of raw.split(',')) {
    const [id, o] = part.split(':');
    const c = state.cases.find((x) => x.id === id);
    if (c) state.sel.set(id, orient(c, o).id);
  }
}

// ---------- controls ----------
function setMode(m) {
  state.mode = m;
  $('#mode-side').classList.toggle('on', m === 'side');
  $('#mode-overlay').classList.toggle('on', m === 'overlay');
  rebuild(true);
}
$('#mode-side').addEventListener('click', () => setMode('side'));
$('#mode-overlay').addEventListener('click', () => setMode('overlay'));
document.querySelectorAll('[data-view]').forEach((b) =>
  b.addEventListener('click', () => fitCamera(b.dataset.view))
);
function setMobo(m) {
  state.mobo = m;
  document.querySelectorAll('#mobo button').forEach((b) => b.classList.toggle('on', b.dataset.mobo === m));
  renderList();
  writeHash();
}
document.querySelectorAll('#mobo button').forEach((b) => b.addEventListener('click', () => setMobo(b.dataset.mobo)));
$('#maxl').addEventListener('input', (e) => {
  state.maxL = Number(e.target.value);
  $('#maxl-out').textContent = state.maxL;
  renderList();
});

// ---------- start ----------
async function init() {
  try {
    const res = await fetch('data/cases.json');
    if (!res.ok) throw new Error(res.status + ' ' + res.statusText);
    state.cases = (await res.json()).cases;
  } catch (err) {
    const m = $('#msg');
    m.hidden = false;
    m.textContent = 'Could not load data/cases.json (' + err.message + '). Serve the folder over http, e.g. python3 -m http.server.';
    return;
  }
  readHash();
  document.querySelectorAll('#mobo button').forEach((b) => b.classList.toggle('on', b.dataset.mobo === state.mobo));
  $('#mode-side').classList.toggle('on', state.mode === 'side');
  $('#mode-overlay').classList.toggle('on', state.mode === 'overlay');
  renderList();
  resize();
  rebuild(true);
}
init();
