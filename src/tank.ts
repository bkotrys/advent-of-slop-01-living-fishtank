// The tank: background, fish, food, bubbles. One canvas, one loop.

export interface Theme {
  name: string;
  top: string;
  bottom: string;
  coral: string[];
  sand: string;
  night?: boolean;
}

// Taken from the flat backgrounds of Based Fish Mafia.
export const themes: Theme[] = [
  { name: 'Lagoon', top: '#7fe0fb', bottom: '#12a8e8', coral: ['#f59ad0', '#c79df2', '#ffc06b'], sand: '#ffe3a8' },
  { name: 'Bubblegum', top: '#ffd3ea', bottom: '#f6a7cf', coral: ['#c79df2', '#ff7fb8', '#9fdcf5'], sand: '#ffe9d1' },
  { name: 'Lilac', top: '#efd3ff', bottom: '#d3a6f3', coral: ['#f59ad0', '#ffb3d6', '#a789e8'], sand: '#f9e1ff' },
  { name: 'Mint', top: '#d5fffb', bottom: '#9ff0ea', coral: ['#f59ad0', '#c79df2', '#56cfc4'], sand: '#fff2c9' },
  { name: 'Tangerine', top: '#ffc15a', bottom: '#f7901e', coral: ['#f59ad0', '#c79df2', '#ff6b3d'], sand: '#ffe0a3' },
  { name: 'Red Room', top: '#ff4b4b', bottom: '#c3101c', coral: ['#7d0a12', '#a3141f', '#ff8a8a'], sand: '#8e0d17' },
  { name: 'Night Job', top: '#22305f', bottom: '#060b22', coral: ['#2c3b77', '#3b2d6b', '#1d5a7a'], sand: '#141a3b', night: true },
];

export interface Fish {
  img: CanvasImageSource;
  w: number;
  h: number;
  name: string;
  drawn: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  tx: number;
  ty: number;
  size: number;
  depth: number;
  speed: number;
  phase: number;
  face: number;
  turn: number;
  wait: number;
  born: number;
  full: number;
  chomp: number;
}

interface Food { x: number; y: number; vy: number; rest: number; }
interface Pop { x: number; y: number; age: number; }
interface Bubble { x: number; y: number; r: number; v: number; wob: number; }
interface Coral { x: number; h: number; kind: number; color: number; sway: number; }

const rand = (a: number, b: number) => a + Math.random() * (b - a);

export class Tank {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private bg = document.createElement('canvas');
  fish: Fish[] = [];
  private food: Food[] = [];
  private pops: Pop[] = [];
  eaten = 0;
  onEat: (() => void) | null = null;
  private bubbles: Bubble[] = [];
  private corals: Coral[] = [];
  private theme: Theme = themes[0]!;
  private w = 0;
  private h = 0;
  private dpr = 1;
  private t = 0;
  private bubblers: number[] = [];
  hover: Fish | null = null;
  selected: Fish | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    addEventListener('resize', () => this.resize());
    this.resize();
    let last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      this.step(dt);
      this.draw();
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  get floor(): number {
    return this.h - Math.max(70, this.h * 0.13);
  }

  setTheme(theme: Theme): void {
    this.theme = theme;
    this.paintBackground();
  }

  private resize(): void {
    this.dpr = Math.min(2, devicePixelRatio || 1);
    this.w = this.canvas.clientWidth;
    this.h = this.canvas.clientHeight;
    this.canvas.width = this.w * this.dpr;
    this.canvas.height = this.h * this.dpr;
    this.bg.width = this.canvas.width;
    this.bg.height = this.canvas.height;
    this.corals = [];
    const n = Math.ceil(this.w / 70);
    for (let i = 0; i < n; i++) {
      this.corals.push({
        x: (i + rand(0.1, 0.9)) * (this.w / n),
        h: rand(40, 110) * (this.h < 600 ? 0.7 : 1),
        kind: Math.floor(rand(0, 4)),
        color: Math.floor(rand(0, 3)),
        sway: rand(0, Math.PI * 2),
      });
    }
    this.bubblers = [this.w * 0.12, this.w * 0.83];
    for (const f of this.fish) this.pickTarget(f);
    this.paintBackground();
  }

  // Unit of a fish height in px, scaled with the screen.
  private get unit(): number {
    return Math.max(70, Math.min(150, Math.min(this.w, this.h) * 0.17));
  }

  add(img: CanvasImageSource, w: number, h: number, name: string, drawn: boolean, fromTop = false): Fish {
    const depth = rand(0, 1);
    const size = this.unit * (0.65 + depth * 0.55) * (drawn ? 1.05 : 1);
    const f: Fish = {
      img, w, h, name, drawn,
      x: rand(this.w * 0.15, this.w * 0.85),
      y: fromTop ? -size : rand(this.h * 0.15, this.floor - size * 0.5),
      vx: 0, vy: 0, tx: 0, ty: 0,
      size, depth,
      speed: rand(40, 85) * (0.8 + depth * 0.4),
      phase: rand(0, Math.PI * 2),
      face: Math.random() < 0.5 ? 1 : -1,
      turn: 1, wait: 0, born: this.t, full: 0, chomp: 0,
    };
    f.turn = f.face;
    this.pickTarget(f);
    if (fromTop) f.ty = rand(this.h * 0.25, this.floor - size);
    this.fish.push(f);
    this.fish.sort((a, b) => a.depth - b.depth);
    return f;
  }

  remove(f: Fish): void {
    this.fish = this.fish.filter((x) => x !== f);
    if (this.selected === f) this.selected = null;
  }

  dropFood(x: number, y: number): void {
    for (let i = 0; i < 6; i++) this.food.push({ x: x + rand(-18, 18), y: y + rand(-10, 10), vy: rand(12, 22), rest: 6 });
  }

  fishAt(x: number, y: number): Fish | null {
    for (let i = this.fish.length - 1; i >= 0; i--) {
      const f = this.fish[i]!;
      const fw = (f.size * f.w) / f.h;
      if (Math.abs(x - f.x) < fw * 0.42 && Math.abs(y - f.y) < f.size * 0.42) return f;
    }
    return null;
  }

  private pickTarget(f: Fish): void {
    const fw = (f.size * f.w) / f.h;
    f.tx = rand(fw * 0.5, this.w - fw * 0.5);
    f.ty = rand(this.h * 0.08 + f.size * 0.5, this.floor - f.size * 0.6);
  }

  private step(dt: number): void {
    this.t += dt;
    for (const f of this.fish) {
      // Go for the nearest food when hungry, wander when not.
      let goal: Food | null = null;
      f.chomp = Math.max(0, f.chomp - dt);
      if (f.full <= 0) {
        let best = Infinity;
        for (const p of this.food) {
          const d = (p.x - f.x) ** 2 + (p.y - f.y) ** 2;
          if (d < best) { best = d; goal = p; }
        }
      } else f.full -= dt;
      let tx = f.tx, ty = f.ty, speed = f.speed;
      if (goal) {
        // Aim the mouth a little below the pellet, where it will be.
        const lead = goal.rest < 6 ? 0 : goal.vy * 0.3;
        tx = goal.x - f.face * f.size * 0.3;
        ty = Math.min(goal.y + lead, this.floor + 8);
        speed = Math.max(speed * 2.4, 140);
        if (Math.abs(goal.x - f.x) > f.size * 0.15) f.face = Math.sign(goal.x - f.x);
      }
      const dx = tx - f.x, dy = ty - f.y;
      const dist = Math.hypot(dx, dy);
      if (!goal && dist < 20) {
        f.wait -= dt;
        if (f.wait <= 0) { this.pickTarget(f); f.wait = rand(0.2, 2.5); }
      }
      const want = dist > 1 ? speed * Math.min(1, dist / (goal ? 25 : 60)) : 0;
      const ax = (dx / (dist || 1)) * want - f.vx;
      const ay = (dy / (dist || 1)) * want * (goal ? 1 : 0.6) - f.vy;
      const steer = Math.min(1, dt * (goal ? 4 : 1.6));
      f.vx += ax * steer;
      f.vy += ay * steer;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      if (!goal && Math.abs(f.vx) > 8) f.face = Math.sign(f.vx);
      f.turn += (f.face - f.turn) * Math.min(1, dt * 7);
      if (f.full <= 0) {
        // Any pellet near the head counts, not only the one it chased.
        const headX = f.x + f.face * f.size * 0.25;
        const bite = this.food.find((p) => Math.hypot(p.x - headX, p.y - f.y) < f.size * 0.42);
        if (bite) {
          this.food = this.food.filter((p) => p !== bite);
          f.full = rand(0.3, 0.9);
          f.chomp = 0.3;
          this.eaten++;
          this.onEat?.();
          this.pops.push({ x: bite.x, y: bite.y - f.size * 0.25, age: 0 });
          this.burp(headX + f.face * f.size * 0.2, f.y);
        }
      }
    }
    // Food sinks, then lies on the sand for a while.
    for (const p of this.food) {
      if (p.y < this.floor + 18) {
        p.y += p.vy * dt;
        p.x += Math.sin(this.t * 2 + p.vy) * 6 * dt;
      } else p.rest -= dt;
    }
    this.food = this.food.filter((p) => p.rest > 0);
    for (const q of this.pops) q.age += dt;
    this.pops = this.pops.filter((q) => q.age < 0.8);
    if (Math.random() < dt * 6) {
      const bx = this.bubblers[Math.floor(Math.random() * this.bubblers.length)]!;
      this.bubbles.push({ x: bx + rand(-6, 6), y: this.floor + 10, r: rand(2, 7), v: rand(50, 110), wob: rand(0, 6) });
    }
    for (const b of this.bubbles) {
      b.y -= b.v * dt;
      b.x += Math.sin(this.t * 3 + b.wob) * 12 * dt;
    }
    this.bubbles = this.bubbles.filter((b) => b.y > -20);
  }

  private burp(x: number, y: number): void {
    for (let i = 0; i < 3; i++) this.bubbles.push({ x: x + rand(-4, 4), y, r: rand(2, 4), v: rand(40, 70), wob: rand(0, 6) });
  }

  private paintBackground(): void {
    const g = this.bg.getContext('2d')!;
    const { w, h, theme } = this;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, theme.top);
    grad.addColorStop(1, theme.bottom);
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
    if (theme.night) {
      g.fillStyle = '#fff7d6';
      g.beginPath();
      g.arc(w * 0.62, h * 0.12, 26, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = theme.top;
      g.beginPath();
      g.arc(w * 0.62 + 12, h * 0.12 - 8, 24, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = 'rgba(255,255,255,0.7)';
      for (let i = 0; i < 40; i++) g.fillRect((i * 9301 + 49297) % w, ((i * 233280) % (h * 0.5)), 2, 2);
    }
    // Back row of coral, faded.
    const floor = this.floor;
    g.globalAlpha = 0.35;
    for (let i = 0; i < this.corals.length; i++) {
      const c = this.corals[i]!;
      drawCoral(g, (c.x + 35) % w, floor + 6, c.h * 1.3, (c.kind + 1) % 4, theme.coral[(c.color + 1) % 3]!, 0);
    }
    g.globalAlpha = 1;
    // Sand: wavy band.
    g.fillStyle = theme.sand;
    g.beginPath();
    g.moveTo(0, h);
    g.lineTo(0, floor + 10);
    for (let x = 0; x <= w; x += 20) g.lineTo(x, floor + 10 + Math.sin(x / 70) * 6);
    g.lineTo(w, h);
    g.fill();
    // Little starfish and pebbles in the sand.
    for (let i = 0; i < Math.ceil(w / 140); i++) {
      const x = ((i * 7919) % w) + 30;
      const y = floor + 30 + ((i * 31) % Math.max(10, h - floor - 40));
      g.fillStyle = theme.coral[i % 3]!;
      if (i % 2) star(g, x, y, 9, 4, i);
      else { g.beginPath(); g.ellipse(x, y, 7, 4, 0, 0, Math.PI * 2); g.fill(); }
    }
  }

  private draw(): void {
    const g = this.ctx;
    const { w, h, t, theme } = this;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(this.bg, 0, 0);
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // Light rays from the top.
    g.save();
    g.globalCompositeOperation = theme.night ? 'source-over' : 'soft-light';
    for (let i = 0; i < 5; i++) {
      const x = ((i + 0.5) / 5) * w + Math.sin(t * 0.3 + i) * 40;
      const spread = 60 + 30 * Math.sin(t * 0.5 + i * 2);
      g.fillStyle = theme.night ? 'rgba(160,190,255,0.05)' : 'rgba(255,255,255,0.35)';
      g.beginPath();
      g.moveTo(x - 30, 0);
      g.lineTo(x + 30, 0);
      g.lineTo(x + spread + 80, this.floor);
      g.lineTo(x - spread + 80, this.floor);
      g.fill();
    }
    g.restore();

    // Fish, back to front. Far ones a bit faded into the water.
    for (const f of this.fish) this.drawFish(f);

    // Front coral that sways.
    for (const c of this.corals) {
      drawCoral(g, c.x, this.floor + 14, c.h, c.kind, theme.coral[c.color]!, Math.sin(t * 1.2 + c.sway) * 0.06);
    }

    // Food.
    g.fillStyle = '#7a3b12';
    g.strokeStyle = '#3d1b06';
    g.lineWidth = 1.5;
    for (const p of this.food) {
      g.globalAlpha = Math.min(1, p.rest);
      g.beginPath();
      g.arc(p.x, p.y, 4.5, 0, Math.PI * 2);
      g.fill();
      g.stroke();
    }
    g.globalAlpha = 1;

    // "nom" pops where a pellet was eaten.
    g.font = '24px "Lilita One", system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineWidth = 4;
    g.strokeStyle = '#111';
    for (const q of this.pops) {
      g.globalAlpha = 1 - q.age / 0.8;
      g.fillStyle = '#ffe066';
      g.strokeText('nom', q.x, q.y - q.age * 30);
      g.fillText('nom', q.x, q.y - q.age * 30);
    }
    g.globalAlpha = 1;

    // Bubbles.
    g.lineWidth = 2;
    g.strokeStyle = 'rgba(255,255,255,0.9)';
    g.fillStyle = 'rgba(255,255,255,0.18)';
    for (const b of this.bubbles) {
      g.beginPath();
      g.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.9)';
      g.beginPath();
      g.arc(b.x - b.r * 0.35, b.y - b.r * 0.35, b.r * 0.25, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = 'rgba(255,255,255,0.18)';
    }

    // Glass shine.
    const shine = g.createLinearGradient(0, 0, w, 0);
    shine.addColorStop(0, 'rgba(255,255,255,0.12)');
    shine.addColorStop(0.08, 'rgba(255,255,255,0)');
    shine.addColorStop(0.92, 'rgba(255,255,255,0)');
    shine.addColorStop(1, 'rgba(255,255,255,0.1)');
    g.fillStyle = shine;
    g.fillRect(0, 0, w, h);

    // Name tag.
    const tag = this.selected ?? this.hover;
    if (tag) this.drawTag(tag);
  }

  private drawFish(f: Fish): void {
    const g = this.ctx;
    const fh = f.size;
    const fw = (fh * f.w) / f.h;
    const age = this.t - f.born;
    const pop = (age < 0.5 ? 0.6 + 0.4 * easeOutBack(age / 0.5) : 1) * (1 + 0.12 * Math.sin((f.chomp / 0.3) * Math.PI));
    const speedNorm = Math.min(1.6, Math.hypot(f.vx, f.vy) / 60);
    const bob = Math.sin(this.t * 1.6 + f.phase) * 4;
    const tilt = Math.max(-0.35, Math.min(0.35, f.vy / 160));
    g.save();
    g.translate(f.x, f.y + bob);
    g.rotate(tilt * f.face);
    g.scale(f.turn * pop, pop);
    // Tail wiggle: cut the sprite in vertical strips and shift each one.
    // Sprites face right, so the tail is on the left.
    const strips = 18;
    const sw = f.w / strips;
    const dw = fw / strips;
    const freq = 6 + speedNorm * 6;
    const amp = fh * (0.025 + speedNorm * 0.03);
    for (let i = 0; i < strips; i++) {
      const k = Math.pow(1 - i / strips, 2);
      const off = Math.sin(this.t * freq + f.phase - i * 0.45) * amp * k;
      g.drawImage(f.img, i * sw, 0, sw + 0.6, f.h, -fw / 2 + i * dw, -fh / 2 + off, dw + 0.6, fh);
    }
    g.restore();
  }

  private drawTag(f: Fish): void {
    const g = this.ctx;
    const label = f.name;
    g.font = '20px "Lilita One", system-ui, sans-serif';
    const tw = g.measureText(label).width + 26;
    const x = Math.max(tw / 2 + 6, Math.min(this.w - tw / 2 - 6, f.x));
    const y = Math.max(30, f.y - f.size * 0.62);
    g.fillStyle = '#111';
    roundRect(g, x - tw / 2 + 3, y - 17 + 3, tw, 34, 12);
    g.fill();
    g.fillStyle = f.drawn ? '#ffe066' : '#fff';
    g.strokeStyle = '#111';
    g.lineWidth = 3;
    roundRect(g, x - tw / 2, y - 17, tw, 34, 12);
    g.fill();
    g.stroke();
    g.fillStyle = '#111';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(label, x, y + 1);
  }
}

function easeOutBack(x: number): number {
  const c1 = 1.70158, c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
}

function star(g: CanvasRenderingContext2D, x: number, y: number, R: number, r: number, rot: number): void {
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = rot + (i * Math.PI) / 5;
    const rr = i % 2 ? r : R;
    g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  g.closePath();
  g.fill();
}

// Chunky, flat coral like the floor of the Based Fish Mafia pictures.
function drawCoral(g: CanvasRenderingContext2D, x: number, y: number, h: number, kind: number, color: string, sway: number): void {
  g.save();
  g.translate(x, y);
  g.rotate(sway);
  g.fillStyle = color;
  g.strokeStyle = color;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  if (kind === 0) {
    // Branching coral.
    const branch = (len: number, ang: number, wdt: number, depth: number) => {
      g.lineWidth = wdt;
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(0, -len);
      g.stroke();
      if (depth === 0) return;
      g.save();
      g.translate(0, -len);
      for (const s of [-1, 1]) {
        g.save();
        g.rotate(s * ang);
        branch(len * 0.62, ang, wdt * 0.72, depth - 1);
        g.restore();
      }
      g.restore();
    };
    branch(h * 0.42, 0.5, h * 0.16, 2);
  } else if (kind === 1) {
    // Fan of tubes.
    for (let i = -2; i <= 2; i++) {
      g.save();
      g.rotate(i * 0.22);
      g.lineWidth = h * 0.13;
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(0, -h * (0.65 + 0.12 * (2 - Math.abs(i))));
      g.stroke();
      g.restore();
    }
  } else if (kind === 2) {
    // Seaweed.
    g.lineWidth = h * 0.1;
    for (const s of [-1, 0, 1]) {
      g.beginPath();
      g.moveTo(s * h * 0.12, 0);
      g.bezierCurveTo(s * h * 0.3 + h * 0.2, -h * 0.3, s * h * 0.1 - h * 0.2, -h * 0.6, s * h * 0.12, -h * (0.9 - Math.abs(s) * 0.2));
      g.stroke();
    }
  } else {
    // Brain coral bump.
    g.beginPath();
    g.ellipse(0, 0, h * 0.42, h * 0.32, 0, Math.PI, 0);
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.35)';
    g.lineWidth = 3;
    for (let i = 1; i <= 2; i++) {
      g.beginPath();
      g.ellipse(0, 0, h * 0.14 * i, h * 0.1 * i, 0, Math.PI * 1.1, -0.1 * Math.PI);
      g.stroke();
    }
  }
  g.restore();
}
