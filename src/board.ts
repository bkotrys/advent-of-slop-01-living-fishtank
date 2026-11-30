// "Top predators": the fish that ate the most other fish. Kept in this browser.

interface Entry { name: string; kills: number; at: number; }

export interface BoardHooks {
  thumb: (id: string) => string | null;
  isLive: (id: string) => boolean;
  pick: (id: string) => void;
  reset: () => void;
}

const key = 'fishtank.board';
const openKey = 'fishtank.board.open';
const SHOW = 5;

export class Leaderboard {
  private el: HTMLElement;
  private list: HTMLOListElement;
  private head: HTMLButtonElement;
  private badge: HTMLElement;
  private empty: HTMLElement;
  private data: Record<string, Entry>;
  private last = '';

  constructor(root: HTMLElement, private hooks: BoardHooks) {
    this.data = load();
    this.el = document.createElement('aside');
    this.el.className = 'board';
    this.el.setAttribute('aria-label', 'Top predators');
    this.el.innerHTML = `
      <button class="board-head" type="button" aria-expanded="false" aria-controls="board-body">
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M5 4h14v3a5 5 0 0 1-4 4.9V14h2v2H7v-2h2v-2.1A5 5 0 0 1 5 7V4zm-3 1h2v2a3 3 0 0 0 1 2.2V11a5 5 0 0 1-3-4.6V5zm18 0h2v1.4a5 5 0 0 1-3 4.6V9.2A3 3 0 0 0 20 7V5zM8 18h8v2H8z"/></svg>
        <span class="board-title">Top predators</span>
        <span class="board-badge" hidden></span>
        <svg class="chev" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" d="M6 9l6 6 6-6"/></svg>
      </button>
      <div class="board-body" id="board-body">
        <ol class="board-list"></ol>
        <p class="board-empty">No fish eaten yet. Feed one fish until it is twice as big as another, and it starts to hunt.</p>
        <button class="board-reset" type="button">Reset board</button>
      </div>`;
    root.prepend(this.el);
    this.list = this.el.querySelector('.board-list')!;
    this.head = this.el.querySelector('.board-head')!;
    this.badge = this.el.querySelector('.board-badge')!;
    this.empty = this.el.querySelector('.board-empty')!;

    const saved = localStorage.getItem(openKey);
    this.setOpen(saved === null ? innerWidth >= 700 : saved === '1');
    this.head.addEventListener('click', () => this.setOpen(!this.el.classList.contains('open'), true));
    this.el.querySelector('.board-reset')!.addEventListener('click', () => {
      this.data = {};
      save(this.data);
      this.hooks.reset();
      this.render();
    });
    this.list.addEventListener('click', (e) => {
      const row = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-id]');
      if (row && !row.disabled) this.hooks.pick(row.dataset.id!);
    });
    this.render();
  }

  private setOpen(open: boolean, remember = false): void {
    this.el.classList.toggle('open', open);
    this.head.setAttribute('aria-expanded', String(open));
    if (remember) localStorage.setItem(openKey, open ? '1' : '0');
  }

  record(id: string, name: string): void {
    const e = this.data[id] ?? { name, kills: 0, at: 0 };
    e.name = name;
    e.kills++;
    e.at = Date.now();
    this.data[id] = e;
    save(this.data);
    this.last = id;
    this.render();
    // Let the closed panel show that something happened.
    this.el.classList.remove('ping');
    void this.el.offsetWidth;
    this.el.classList.add('ping');
  }

  render(): void {
    const rows = Object.entries(this.data)
      .sort(([, a], [, b]) => b.kills - a.kills || a.at - b.at)
      .slice(0, SHOW);
    this.empty.hidden = rows.length > 0;
    this.el.querySelector<HTMLElement>('.board-reset')!.hidden = rows.length === 0;
    const total = Object.values(this.data).reduce((n, e) => n + e.kills, 0);
    this.badge.hidden = total === 0;
    this.badge.textContent = String(total);
    this.list.replaceChildren(
      ...rows.map(([id, e], i) => {
        const li = document.createElement('li');
        const live = this.hooks.isLive(id);
        const src = this.hooks.thumb(id);
        const b = document.createElement('button');
        b.type = 'button';
        b.dataset.id = id;
        b.disabled = !live;
        b.className = `row${id === this.last ? ' bump' : ''}`;
        b.title = live ? `Show ${e.name} in the tank` : `${e.name} is not in the tank now`;
        b.innerHTML = `
          <span class="rank r${i + 1}">${i + 1}</span>
          <span class="thumb">${src ? `<img alt="" src="${src}">` : ''}</span>
          <span class="who"><b></b><small>${live ? 'In the tank' : 'Not in the tank'}</small></span>
          <span class="kills"><b>${e.kills}</b><small>eaten</small></span>`;
        b.querySelector('.who b')!.textContent = e.name;
        li.append(b);
        return li;
      }),
    );
  }
}

function load(): Record<string, Entry> {
  try { return JSON.parse(localStorage.getItem(key) ?? '{}'); } catch { return {}; }
}
function save(d: Record<string, Entry>): void {
  try { localStorage.setItem(key, JSON.stringify(d)); } catch { /* storage full */ }
}
