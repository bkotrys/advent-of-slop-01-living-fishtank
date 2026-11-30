import '@fontsource/lilita-one';
import './style.css';
import { Tank, themes, type Fish } from './tank';
import { roster } from './roster';
import { openDrawBoard } from './draw';

const app = document.querySelector<HTMLElement>('#app');
if (app === null) throw new Error('Missing #app in index.html');

app.innerHTML = `
  <canvas class="tank" aria-label="Fish tank. Click the water to feed the fish."></canvas>
  <header class="title">
    <h1>Living Fishtank</h1>
    <p>Click the water to feed them. Fish twice as big eat the small ones.</p>
  </header>
  <nav class="bar">
    <button class="btn draw" data-a="draw">Draw a fish</button>
    <button class="btn" data-a="add">Add a mafia fish</button>
    <button class="btn" data-a="theme">Water: <span class="theme-name"></span></button>
    <span class="count"></span>
  </nav>
  <div class="card" hidden>
    <strong class="card-name"></strong>
    <button class="btn small" data-a="letgo">Let it go</button>
  </div>
`;

const canvas = app.querySelector<HTMLCanvasElement>('canvas.tank')!;
const tank = new Tank(canvas);
const count = app.querySelector<HTMLElement>('.count')!;
const card = app.querySelector<HTMLElement>('.card')!;
const themeName = app.querySelector<HTMLElement>('.theme-name')!;
const MAX = 40;

// Theme.
let themeIndex = Number(localStorage.getItem('fishtank.theme') ?? 0) % themes.length;
const applyTheme = () => {
  const th = themes[themeIndex]!;
  tank.setTheme(th);
  themeName.textContent = th.name;
  localStorage.setItem('fishtank.theme', String(themeIndex));
};
applyTheme();

// Drawn fish stay in this browser.
interface Saved { id: string; name: string; data: string; }
const savedKey = 'fishtank.drawn';
const loadSaved = (): Saved[] => {
  try { return JSON.parse(localStorage.getItem(savedKey) ?? '[]'); } catch { return []; }
};
const storeSaved = (list: Saved[]) => {
  try { localStorage.setItem(savedKey, JSON.stringify(list)); } catch { /* storage full: the fish just does not persist */ }
};
const savedIds = new WeakMap<Fish, string>();

const loadImage = (src: string) =>
  new Promise<HTMLImageElement>((ok, fail) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = fail;
    img.src = src;
  });

const updateCount = () => {
  const drawn = tank.fish.filter((f) => f.drawn).length;
  const fed = tank.eaten ? `, ${tank.eaten} pellets eaten` : '';
  const gone = tank.fishEaten ? `, ${tank.fishEaten} fish eaten` : '';
  count.textContent = `${tank.fish.length} fish${drawn ? `, ${drawn} drawn by you` : ''}${fed}${gone}`;
};
tank.onEat = updateCount;
// An eaten fish leaves the tank. Drawn fish stay saved and come back on reload.
tank.onFishEaten = (f) => {
  const id = savedIds.get(f);
  if (id?.startsWith('roster:')) inTank.delete(id.slice(7));
  if (tank.selected === f) card.hidden = true;
};

const inTank = new Set<string>();
async function addRosterFish(fromTop: boolean, boss?: boolean): Promise<void> {
  const pool = roster.filter((r) => !inTank.has(r.id) && (boss === undefined || r.boss === boss));
  const pickFrom = pool.length ? pool : roster;
  const r = pickFrom[Math.floor(Math.random() * pickFrom.length)]!;
  inTank.add(r.id);
  const img = await loadImage(r.src);
  const f = tank.add(img, img.naturalWidth, img.naturalHeight, r.name, false, fromTop, r.boss);
  savedIds.set(f, `roster:${r.id}`);
  updateCount();
}

function addDrawn(c: HTMLImageElement | HTMLCanvasElement, name: string, fromTop: boolean, id: string): void {
  const f = tank.add(c, c.width, c.height, name, true, fromTop);
  savedIds.set(f, id);
  updateCount();
}

// Start: a crew from Based Fish Mafia, a few Notorious bosses, and your own drawings.
for (let i = 0; i < 9; i++) void addRosterFish(false, false);
for (let i = 0; i < 3; i++) void addRosterFish(false, true);
for (const s of loadSaved()) void loadImage(s.data).then((img) => addDrawn(img, s.name, false, s.id));

const makeRoom = () => {
  if (tank.fish.length < MAX) return;
  const old = tank.fish.find((f) => !f.drawn) ?? tank.fish[0];
  if (old) forget(old);
};

const forget = (f: Fish) => {
  const id = savedIds.get(f);
  if (id?.startsWith('roster:')) inTank.delete(id.slice(7));
  else if (id) storeSaved(loadSaved().filter((s) => s.id !== id));
  tank.remove(f);
  updateCount();
};

app.querySelector('.bar')!.addEventListener('click', (e) => {
  const a = (e.target as HTMLElement).closest('button')?.dataset.a;
  if (a === 'draw') {
    openDrawBoard(({ canvas: c, name }) => {
      makeRoom();
      const id = `d${Date.now().toString(36)}`;
      addDrawn(c, name, true, id);
      storeSaved([...loadSaved(), { id, name, data: c.toDataURL('image/png') }]);
    });
  }
  if (a === 'add') { makeRoom(); void addRosterFish(true); }
  if (a === 'theme') { themeIndex = (themeIndex + 1) % themes.length; applyTheme(); }
});

// Pointer: hover shows names, click a fish to pick it, click water to feed.
const point = (e: MouseEvent) => {
  const r = canvas.getBoundingClientRect();
  return [e.clientX - r.left, e.clientY - r.top] as const;
};
canvas.addEventListener('pointermove', (e) => {
  const [x, y] = point(e);
  tank.hover = tank.fishAt(x, y);
  canvas.style.cursor = tank.hover ? 'pointer' : 'crosshair';
});
canvas.addEventListener('pointerleave', () => { tank.hover = null; });
canvas.addEventListener('click', (e) => {
  const [x, y] = point(e);
  const f = tank.fishAt(x, y);
  // Food always drops. A click on a fish also picks it.
  tank.dropFood(x, y);
  tank.selected = f && tank.selected !== f ? f : null;
  card.hidden = !tank.selected;
  if (tank.selected) card.querySelector('.card-name')!.textContent = tank.selected.name;
});
card.querySelector('[data-a=letgo]')!.addEventListener('click', () => {
  if (tank.selected) forget(tank.selected);
  card.hidden = true;
});
