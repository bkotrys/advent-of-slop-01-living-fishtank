import '@fontsource/lilita-one';
import './style.css';
import { Tank, themes, type Fish } from './tank';
import { roster } from './roster';
import { Leaderboard } from './board';

const app = document.querySelector<HTMLElement>('#app');
if (app === null) throw new Error('Missing #app in index.html');

app.innerHTML = `
  <canvas class="tank" aria-label="Fish tank. Click the water to feed the fish."></canvas>
  <header class="title">
    <h1>Living Fishtank</h1>
    <p>Click the water to feed them. Fish twice as big eat the small ones.</p>
  </header>
  <nav class="bar">
    <button class="btn add" data-a="add" aria-label="Add a mafia fish">
      <span class="add-faces" aria-hidden="true"></span>
      <span class="add-text"><b>Add a mafia fish</b><small>Call in a new member</small></span>
      <span class="add-plus" aria-hidden="true">+</span>
    </button>
    <button class="btn" data-a="theme">Water: <span class="theme-name"></span></button>
    <span class="count"></span>
  </nav>
  <div class="side"><ol class="feed" aria-live="polite"></ol></div>
`;

const canvas = app.querySelector<HTMLCanvasElement>('canvas.tank')!;
const tank = new Tank(canvas);
// ?debug exposes the tank for tests.
if (new URLSearchParams(location.search).has('debug')) (window as unknown as { tank: Tank }).tank = tank;
const count = app.querySelector<HTMLElement>('.count')!;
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

const savedIds = new WeakMap<Fish, string>();

const loadImage = (src: string) =>
  new Promise<HTMLImageElement>((ok, fail) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = fail;
    img.src = src;
  });

const updateCount = () => {
  const fed = tank.eaten ? `, ${tank.eaten} pellets eaten` : '';
  const gone = tank.fishEaten ? `, ${tank.fishEaten} fish eaten` : '';
  const live = tank.fish.filter((f) => !f.dying).length;
  count.textContent = `${live} fish${fed}${gone}`;
  refreshAdd(live);
  board.render();
};
tank.onEat = updateCount;

const liveFish = (id: string) => tank.fish.find((f) => !f.dying && savedIds.get(f) === id) ?? null;
// Picking a fish keeps its name tag on.
const showCard = (f: Fish | null) => { tank.selected = f; };
const side = app.querySelector<HTMLElement>('.side')!;
const board = new Leaderboard(side, {
  thumb: (id) => roster.find((r) => `roster:${r.id}` === id)?.src ?? null,
  isLive: (id) => liveFish(id) !== null,
  pick: (id) => showCard(liveFish(id)),
  // The board and the skeletons on the sand reset together.
  reset: () => tank.clearBones(),
});

// Kill feed: who ate whom, for a few seconds.
const feed = app.querySelector<HTMLOListElement>('.feed')!;
const verbs = ['whacked', 'took out', 'rubbed out', 'iced', 'clipped', 'made an offer to', 'swallowed', 'settled up with'];
const announce = (by: Fish, prey: Fish) => {
  const li = document.createElement('li');
  const a = document.createElement('b');
  a.textContent = by.name;
  const v = document.createElement('span');
  v.textContent = ` ${verbs[Math.floor(Math.random() * verbs.length)]} `;
  const b = document.createElement('b');
  b.textContent = prey.name;
  li.append(a, v, b);
  feed.prepend(li);
  while (feed.children.length > 3) feed.lastElementChild!.remove();
  setTimeout(() => li.classList.add('out'), 4500);
  setTimeout(() => li.remove(), 5000);
};

// An eaten fish leaves the tank.
tank.onFishEaten = (prey, by) => {
  const id = savedIds.get(prey);
  if (id?.startsWith('roster:')) inTank.delete(id.slice(7));
  const byId = savedIds.get(by);
  if (byId) board.record(byId, by.name);
  announce(by, prey);
};

const inTank = new Set<string>();

// The add button shows three fish waiting to come in, and begs when the tank runs low.
const addBtn = app.querySelector<HTMLButtonElement>('.btn.add')!;
const addFaces = addBtn.querySelector<HTMLElement>('.add-faces')!;
const addHint = addBtn.querySelector<HTMLElement>('.add-text small')!;
let facesShown = '';
function refreshAdd(live: number): void {
  const needy = live < 6;
  addBtn.classList.toggle('needy', needy);
  addHint.textContent = needy ? 'The tank needs fish' : 'Call in a new member';
  const waiting = roster.filter((r) => !inTank.has(r.id));
  // New faces after each add; otherwise keep them still.
  if (facesShown && addFaces.childElementCount) return;
  facesShown = 'shown';
  const pickFrom = waiting.length >= 3 ? waiting : roster;
  const faces = [...pickFrom].sort(() => Math.random() - 0.5).slice(0, 3);
  addFaces.replaceChildren(...faces.map((r) => Object.assign(document.createElement('img'), { src: r.src, alt: '' })));
}
async function addRosterFish(fromTop: boolean, boss?: boolean): Promise<void> {
  const pool = roster.filter((r) => !inTank.has(r.id) && (boss === undefined || r.boss === boss));
  const pickFrom = pool.length ? pool : roster;
  const r = pickFrom[Math.floor(Math.random() * pickFrom.length)]!;
  inTank.add(r.id);
  const img = await loadImage(r.src);
  const f = tank.add(img, img.naturalWidth, img.naturalHeight, r.name, fromTop, r.boss);
  savedIds.set(f, `roster:${r.id}`);
  updateCount();
}

// Start: a crew from Based Fish Mafia and a few Notorious bosses.
for (let i = 0; i < 9; i++) void addRosterFish(false, false);
for (let i = 0; i < 3; i++) void addRosterFish(false, true);

const makeRoom = () => {
  if (tank.fish.length < MAX) return;
  const old = tank.fish[0];
  if (old) forget(old);
};

// Takes a fish out of the tank to make room.
const forget = (f: Fish) => {
  const id = savedIds.get(f);
  if (id?.startsWith('roster:')) inTank.delete(id.slice(7));
  tank.remove(f);
  updateCount();
};

app.querySelector('.bar')!.addEventListener('click', (e) => {
  const a = (e.target as HTMLElement).closest('button')?.dataset.a;
  if (a === 'add') { makeRoom(); facesShown = ''; void addRosterFish(true); }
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
  showCard(f && tank.selected !== f ? f : null);
});
