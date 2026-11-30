// The drawing board: draw a fish, give it a name, drop it in the tank.

const colors = ['#f7901e', '#111111', '#ffffff', '#ff8fb5', '#8a3ee0', '#a9b4bf', '#e8202a', '#2fb7ef', '#ffd13b', '#3fae49'];
const sizes = [6, 14, 30];

export interface Drawing {
  canvas: HTMLCanvasElement;
  name: string;
}

export function openDrawBoard(onDone: (d: Drawing) => void): void {
  const W = 640, H = 420;
  const dlg = document.createElement('dialog');
  dlg.className = 'board';
  dlg.innerHTML = `
    <form method="dialog" class="board-inner">
      <h2>Draw a new recruit</h2>
      <p class="hint">Draw your fish swimming to the right →</p>
      <div class="paper"><canvas width="${W}" height="${H}"></canvas></div>
      <div class="tools">
        <div class="swatches">${colors.map((c, i) => `<button type="button" class="swatch${i === 0 ? ' on' : ''}" data-c="${c}" style="--c:${c}" aria-label="Color ${c}"></button>`).join('')}</div>
        <div class="row">
          ${sizes.map((s, i) => `<button type="button" class="size${i === 1 ? ' on' : ''}" data-s="${s}" aria-label="${['Small', 'Medium', 'Large'][i]} size"><i style="--s:${Math.max(4, s * 0.7)}px"></i></button>`).join('')}
          <button type="button" class="tool on" data-t="brush">Brush</button>
          <button type="button" class="tool" data-t="fill">Fill</button>
          <button type="button" class="tool" data-t="erase">Eraser</button>
          <button type="button" data-a="undo">Undo</button>
          <button type="button" data-a="clear">Clear</button>
        </div>
      </div>
      <div class="row end">
        <input name="name" maxlength="28" placeholder="Name, for example Tony Two Fins" autocomplete="off" />
        <label class="check"><input type="checkbox" name="outline" checked /> Outline</label>
        <button value="cancel" formnovalidate class="ghost">Cancel</button>
        <button value="ok" class="go">Into the tank</button>
      </div>
    </form>`;
  document.body.append(dlg);

  const cv = dlg.querySelector('canvas')!;
  const g = cv.getContext('2d', { willReadFrequently: true })!;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  let color = colors[0]!, size = sizes[1]!, tool = 'brush';
  const history: ImageData[] = [];
  const save = () => {
    history.push(g.getImageData(0, 0, W, H));
    if (history.length > 30) history.shift();
  };

  const pick = (sel: string, el: Element) => {
    dlg.querySelectorAll(sel).forEach((b) => b.classList.remove('on'));
    el.classList.add('on');
  };
  dlg.querySelector('.tools')!.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button');
    if (!b) return;
    if (b.dataset.c) { color = b.dataset.c; pick('.swatch', b); if (tool === 'erase') { tool = 'brush'; pick('.tool', dlg.querySelector('[data-t=brush]')!); } }
    if (b.dataset.s) { size = Number(b.dataset.s); pick('.size', b); }
    if (b.dataset.t) { tool = b.dataset.t; pick('.tool', b); }
    if (b.dataset.a === 'undo' && history.length) g.putImageData(history.pop()!, 0, 0);
    if (b.dataset.a === 'clear') { save(); g.clearRect(0, 0, W, H); }
  });

  const pos = (e: PointerEvent): [number, number] => {
    const r = cv.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H];
  };
  let down = false, lx = 0, ly = 0;
  cv.addEventListener('pointerdown', (e) => {
    const [x, y] = pos(e);
    save();
    if (tool === 'fill') { floodFill(g, Math.round(x), Math.round(y), color); return; }
    down = true;
    cv.setPointerCapture(e.pointerId);
    lx = x; ly = y;
    stroke(x + 0.01, y);
  });
  cv.addEventListener('pointermove', (e) => {
    if (!down) return;
    const [x, y] = pos(e);
    stroke(x, y);
  });
  const up = () => { down = false; };
  cv.addEventListener('pointerup', up);
  cv.addEventListener('pointercancel', up);
  function stroke(x: number, y: number) {
    g.globalCompositeOperation = tool === 'erase' ? 'destination-out' : 'source-over';
    g.strokeStyle = color;
    g.lineWidth = size;
    g.beginPath();
    g.moveTo(lx, ly);
    g.lineTo(x, y);
    g.stroke();
    lx = x; ly = y;
  }

  dlg.addEventListener('close', () => {
    if (dlg.returnValue === 'ok') {
      const fd = new FormData(dlg.querySelector('form')!);
      const out = finish(cv, fd.get('outline') === 'on');
      if (out) {
        const name = String(fd.get('name') || '').trim() || randomName();
        onDone({ canvas: out, name });
      }
    }
    dlg.remove();
  });
  dlg.querySelector('form')!.addEventListener('submit', (e) => {
    const sub = (e as SubmitEvent).submitter as HTMLButtonElement | null;
    if (sub?.value === 'ok' && isEmpty(g, W, H)) {
      e.preventDefault();
      const hint = dlg.querySelector('.hint')!;
      hint.textContent = 'The tank needs a fish. Draw something first.';
      hint.classList.add('warn');
    }
  });
  dlg.showModal();
}

function isEmpty(g: CanvasRenderingContext2D, w: number, h: number): boolean {
  const d = g.getImageData(0, 0, w, h).data;
  for (let i = 3; i < d.length; i += 4) if (d[i]! > 10) return false;
  return true;
}

// Crop to the drawing and add a dark outline, like the collection art.
function finish(src: HTMLCanvasElement, outline: boolean): HTMLCanvasElement | null {
  const g = src.getContext('2d')!;
  const { width: w, height: h } = src;
  const d = g.getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (d[(y * w + x) * 4 + 3]! > 10) {
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
  }
  if (x1 < 0) return null;
  const pad = 6;
  const cw = x1 - x0 + 1 + pad * 2, ch = y1 - y0 + 1 + pad * 2;
  const out = document.createElement('canvas');
  out.width = cw;
  out.height = ch;
  const o = out.getContext('2d')!;
  if (outline) {
    const sil = document.createElement('canvas');
    sil.width = cw;
    sil.height = ch;
    const s = sil.getContext('2d')!;
    s.drawImage(src, x0, y0, cw - pad * 2, ch - pad * 2, pad, pad, cw - pad * 2, ch - pad * 2);
    s.globalCompositeOperation = 'source-in';
    s.fillStyle = '#1a1a1a';
    s.fillRect(0, 0, cw, ch);
    for (let a = 0; a < 16; a++) {
      const ang = (a / 16) * Math.PI * 2;
      o.drawImage(sil, Math.cos(ang) * 4, Math.sin(ang) * 4);
    }
  }
  o.drawImage(src, x0, y0, cw - pad * 2, ch - pad * 2, pad, pad, cw - pad * 2, ch - pad * 2);
  return out;
}

function floodFill(g: CanvasRenderingContext2D, sx: number, sy: number, hex: string): void {
  const { width: w, height: h } = g.canvas;
  if (sx < 0 || sy < 0 || sx >= w || sy >= h) return;
  const img = g.getImageData(0, 0, w, h);
  const d = img.data;
  const n = parseInt(hex.slice(1), 16);
  const fill: [number, number, number, number] = [(n >> 16) & 255, (n >> 8) & 255, n & 255, 255];
  const i0 = (sy * w + sx) * 4;
  const start = [d[i0]!, d[i0 + 1]!, d[i0 + 2]!, d[i0 + 3]!];
  if (start.every((v, k) => Math.abs(v - fill[k]!) < 4)) return;
  const near = (i: number) =>
    Math.abs(d[i]! - start[0]!) + Math.abs(d[i + 1]! - start[1]!) + Math.abs(d[i + 2]! - start[2]!) + Math.abs(d[i + 3]! - start[3]!) < 90;
  const stack = [sx, sy];
  const seen = new Uint8Array(w * h);
  const filled = new Uint8Array(w * h);
  while (stack.length) {
    const y = stack.pop()!, x = stack.pop()!;
    const p = y * w + x;
    if (seen[p]) continue;
    seen[p] = 1;
    const i = p * 4;
    if (!near(i)) continue;
    d[i] = fill[0]; d[i + 1] = fill[1]; d[i + 2] = fill[2]; d[i + 3] = 255;
    filled[p] = 1;
    if (x > 0) stack.push(x - 1, y);
    if (x < w - 1) stack.push(x + 1, y);
    if (y > 0) stack.push(x, y - 1);
    if (y < h - 1) stack.push(x, y + 1);
  }
  // Paint under the soft stroke edge too, so no light seam is left.
  const edge: number[] = [];
  for (let p = 0; p < w * h; p++) {
    if (filled[p] !== 1) continue;
    const x = p % w;
    for (const q of [p - 1, p + 1, p - w, p + w]) {
      if (q < 0 || q >= w * h || filled[q] || Math.abs((q % w) - x) > 1) continue;
      edge.push(q);
    }
  }
  for (const q of edge) {
    if (filled[q] === 2) continue;
    filled[q] = 2;
    const i = q * 4, a = d[i + 3]! / 255;
    for (let k = 0; k < 3; k++) d[i + k] = d[i + k]! * a + fill[k]! * (1 - a);
    d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
}

const first = ['Tony', 'Sal', 'Vinnie', 'Frankie', 'Big Carl', 'Nicky', 'Paulie', 'Lefty', 'Benny', 'Joey'];
const last = ['Two Fins', 'the Gill', 'Bubbles', 'Scales', 'the Hook', 'Fishbone', 'Guppy', 'the Reef', 'Plankton', 'Sardine'];
export function randomName(): string {
  return `${first[Math.floor(Math.random() * first.length)]} ${last[Math.floor(Math.random() * last.length)]}`;
}
