// The tank, in three.js: a lit water box with depth, sand, coral, bubbles,
// and fish that wiggle, turn in 3D, grow when they eat, and eat each other.
import * as THREE from 'three';

THREE.ColorManagement.enabled = false;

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
  name: string;
  drawn: boolean;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  tx: number; ty: number; tz: number;
  base: number;
  size: number;
  mass: number;
  aspect: number;
  speed: number;
  phase: number;
  face: number;
  yaw: number;
  wait: number;
  born: number;
  full: number;
  chomp: number;
  fleeing: boolean;
  group: THREE.Group;
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  tex: THREE.Texture;
}

interface Food { x: number; y: number; z: number; vy: number; rest: number; }
interface Bubble { x: number; y: number; z: number; r: number; v: number; wob: number; }
interface Pop { x: number; y: number; z: number; age: number; text: string; big: boolean; }

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const FOV = 40;
const BACK = -720;
const NEAR_Z = 40;
const FAR_Z = -460;
const MAX_SIZE = 2.3; // biggest fish, in units of a normal fish height
const PELLET = 0.18;

const fogGLSL = `
  uniform vec3 fogColor;
  uniform float fogNear;
  uniform float fogFar;
  uniform float fogMax;
  varying float vDist;
  vec3 applyFog(vec3 c) {
    float f = smoothstep(fogNear, fogFar, vDist) * fogMax;
    return mix(c, fogColor, f);
  }
`;

// One card shader for fish and coral: a textured plane that bends.
const cardVertex = `
  uniform float time;
  uniform float phase;
  uniform float amp;
  uniform float freq;
  uniform float mode; // 1 = fish tail, 0 = coral sway
  varying vec2 vUv;
  varying float vDist;
  void main() {
    vUv = uv;
    vec3 p = position;
    if (mode > 0.5) {
      float w = pow(1.0 - uv.x, 2.0);
      float a = time * freq + phase - uv.x * 5.0;
      p.y += sin(a) * amp * w;
      p.z += cos(a) * amp * 0.6 * w;
      p.x *= 1.0 + 0.03 * sin(time * freq * 0.5 + phase);
    } else {
      float w = uv.y * uv.y;
      p.x += sin(time * 1.3 + phase + uv.y * 1.5) * amp * w;
    }
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vDist = -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;
const cardFragment = `
  uniform sampler2D map;
  uniform float flash;
  uniform float opacity;
  varying vec2 vUv;
  ${fogGLSL}
  void main() {
    vec4 t = texture2D(map, vUv);
    if (t.a < 0.03) discard;
    vec3 c = mix(t.rgb, vec3(1.0), flash);
    gl_FragColor = vec4(applyFog(c), t.a * opacity);
  }
`;

const backVertex = `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const causticGLSL = `
  float caustic(vec2 p, float t) {
    vec2 q = p;
    float c = 0.0;
    for (int i = 0; i < 3; i++) {
      q += vec2(sin(q.y * 1.3 + t * 0.7), cos(q.x * 1.1 - t * 0.5));
      c += 1.0 / (1.0 + 6.0 * abs(sin(q.x) + cos(q.y)));
    }
    return c / 3.0;
  }
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
`;
const backFragment = `
  uniform vec3 top;
  uniform vec3 bottom;
  uniform float time;
  uniform float night;
  uniform float aspect;
  varying vec2 vUv;
  ${causticGLSL}
  void main() {
    vec3 c = mix(bottom, top, smoothstep(0.0, 1.0, vUv.y));
    float x = vUv.x * aspect;
    // Light rays from the surface.
    float rays = 0.0;
    for (int i = 0; i < 3; i++) {
      float fi = float(i);
      rays += pow(max(0.0, sin((x + vUv.y * 0.35) * (6.0 + fi * 3.0) + time * (0.15 + fi * 0.07) + fi * 2.0)), 10.0);
    }
    c += vec3(1.0) * rays * vUv.y * (night > 0.5 ? 0.04 : 0.16);
    // Shimmer near the surface.
    c += caustic(vec2(x * 9.0, vUv.y * 5.0), time) * smoothstep(0.75, 1.0, vUv.y) * (night > 0.5 ? 0.05 : 0.18);
    if (night > 0.5) {
      vec2 cell = vec2(x, vUv.y) * 160.0;
      vec2 g = floor(cell);
      float dot = smoothstep(0.22, 0.08, length(fract(cell) - 0.5));
      float s = step(0.993, hash(g)) * dot * smoothstep(0.45, 0.8, vUv.y);
      c += s * (0.6 + 0.4 * sin(time * 2.0 + hash(g) * 30.0));
      vec2 m = vec2(x - aspect * 0.62, vUv.y - 0.82);
      float moon = smoothstep(0.052, 0.048, length(m)) * smoothstep(0.042, 0.046, length(m - vec2(0.022, 0.014)));
      c = mix(c, vec3(1.0, 0.97, 0.84), moon);
    }
    gl_FragColor = vec4(c, 1.0);
  }
`;
const sandVertex = `
  varying float vDist;
  varying vec3 vWorld;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    vec4 mv = viewMatrix * w;
    vDist = -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;
const sandFragment = `
  uniform vec3 sand;
  uniform float time;
  uniform float night;
  varying vec3 vWorld;
  ${fogGLSL}
  ${causticGLSL}
  void main() {
    vec3 c = sand;
    float k = caustic(vWorld.xz * 0.018, time * 0.8);
    c += vec3(1.0) * pow(k, 2.0) * (night > 0.5 ? 0.12 : 0.45);
    c *= 1.0 + sin(vWorld.x * 0.05 + sin(vWorld.z * 0.03) * 2.0) * 0.03;
    gl_FragColor = vec4(applyFog(c), 1.0);
  }
`;
const pointVertex = `
  attribute float size;
  attribute float alpha;
  uniform float scale;
  varying float vAlpha;
  varying float vDist;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vDist = -mv.z;
    vAlpha = alpha;
    gl_PointSize = size * scale / vDist;
    gl_Position = projectionMatrix * mv;
  }
`;
const bubbleFragment = `
  varying float vAlpha;
  ${fogGLSL}
  void main() {
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    float r = length(p);
    if (r > 1.0) discard;
    float ring = smoothstep(0.7, 0.85, r) * (1.0 - smoothstep(0.92, 1.0, r));
    float shine = smoothstep(0.32, 0.18, length(p - vec2(-0.35, -0.35)));
    float a = max(ring, shine) * 0.95 + 0.15;
    gl_FragColor = vec4(applyFog(vec3(1.0)), a * vAlpha);
  }
`;
const foodFragment = `
  varying float vAlpha;
  ${fogGLSL}
  void main() {
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    float r = length(p);
    if (r > 1.0) discard;
    vec3 c = mix(vec3(0.48, 0.23, 0.07), vec3(0.24, 0.1, 0.02), smoothstep(0.6, 0.8, r));
    c += smoothstep(0.35, 0.1, length(p - vec2(-0.3, -0.3))) * 0.35;
    gl_FragColor = vec4(applyFog(c), vAlpha);
  }
`;

function fogUniforms() {
  return {
    fogColor: { value: new THREE.Color() },
    fogNear: { value: 600 },
    fogFar: { value: 1500 },
    fogMax: { value: 0.55 },
  };
}

class PointCloud {
  readonly points: THREE.Points;
  private pos: Float32Array;
  private size: Float32Array;
  private alpha: Float32Array;
  readonly mat: THREE.ShaderMaterial;
  constructor(private max: number, fragment: string) {
    const geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.alpha = new Float32Array(max);
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('size', new THREE.BufferAttribute(this.size, 1));
    geo.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1));
    this.mat = new THREE.ShaderMaterial({
      uniforms: { scale: { value: 1 }, ...fogUniforms() },
      vertexShader: pointVertex,
      fragmentShader: fragment,
      transparent: true,
      depthWrite: false,
    });
    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false;
  }
  set(items: { x: number; y: number; z: number; s: number; a: number }[]): void {
    const n = Math.min(items.length, this.max);
    for (let i = 0; i < n; i++) {
      const it = items[i]!;
      this.pos[i * 3] = it.x; this.pos[i * 3 + 1] = it.y; this.pos[i * 3 + 2] = it.z;
      this.size[i] = it.s; this.alpha[i] = it.a;
    }
    const g = this.points.geometry;
    g.setDrawRange(0, n);
    for (const k of ['position', 'size', 'alpha']) (g.getAttribute(k) as THREE.BufferAttribute).needsUpdate = true;
  }
}

export class Tank {
  readonly canvas: HTMLCanvasElement;
  private overlay: HTMLCanvasElement;
  private o2d: CanvasRenderingContext2D;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(FOV, 1, 10, 4000);
  private back: THREE.Mesh;
  private backMat: THREE.ShaderMaterial;
  private sand: THREE.Mesh;
  private sandMat: THREE.ShaderMaterial;
  private corals: THREE.Mesh[] = [];
  private bubbleCloud = new PointCloud(400, bubbleFragment);
  private foodCloud = new PointCloud(400, foodFragment);
  private fogged: THREE.ShaderMaterial[] = [];
  private fogColor = new THREE.Color();
  fish: Fish[] = [];
  private food: Food[] = [];
  private bubbles: Bubble[] = [];
  private pops: Pop[] = [];
  private theme: Theme = themes[0]!;
  private w = 1;
  private h = 1;
  private dist = 1;
  private t = 0;
  private look = new THREE.Vector2();
  private lookNow = new THREE.Vector2();
  eaten = 0;
  fishEaten = 0;
  onEat: (() => void) | null = null;
  onFishEaten: ((f: Fish) => void) | null = null;
  hover: Fish | null = null;
  selected: Fish | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.overlay = document.createElement('canvas');
    this.overlay.className = 'overlay';
    canvas.after(this.overlay);
    this.o2d = this.overlay.getContext('2d')!;

    this.backMat = new THREE.ShaderMaterial({
      uniforms: {
        top: { value: new THREE.Color() }, bottom: { value: new THREE.Color() },
        time: { value: 0 }, night: { value: 0 }, aspect: { value: 1 },
      },
      vertexShader: backVertex,
      fragmentShader: backFragment,
      depthWrite: false,
    });
    this.back = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.backMat);
    this.back.renderOrder = -2;
    this.scene.add(this.back);

    this.sandMat = new THREE.ShaderMaterial({
      uniforms: { sand: { value: new THREE.Color() }, time: { value: 0 }, night: { value: 0 }, ...fogUniforms() },
      vertexShader: sandVertex,
      fragmentShader: sandFragment,
    });
    this.sand = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.sandMat);
    this.sand.rotation.x = -Math.PI / 2;
    this.sand.renderOrder = -1;
    this.sandMat.uniforms.fogMax!.value = 0.92;
    this.scene.add(this.sand);
    this.fogged.push(this.sandMat, this.bubbleCloud.mat, this.foodCloud.mat);
    this.scene.add(this.bubbleCloud.points, this.foodCloud.points);

    addEventListener('resize', () => this.resize());
    addEventListener('pointermove', (e) => {
      this.look.set((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1);
    });
    this.resize();
    this.setTheme(this.theme);

    let last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      this.step(dt);
      this.render(dt);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  // World units are CSS pixels on the z = 0 plane. y is up, 0 is the middle of the screen.
  get floor(): number {
    return -this.h / 2 + Math.max(60, this.h * 0.12);
  }
  private get top(): number {
    return this.h / 2 - 30;
  }
  private get unit(): number {
    return Math.max(60, Math.min(130, Math.min(this.w, this.h) * 0.15));
  }

  setTheme(theme: Theme): void {
    this.theme = theme;
    const top = new THREE.Color(theme.top), bottom = new THREE.Color(theme.bottom);
    this.backMat.uniforms.top!.value = top;
    this.backMat.uniforms.bottom!.value = bottom;
    this.backMat.uniforms.night!.value = theme.night ? 1 : 0;
    this.sandMat.uniforms.sand!.value = new THREE.Color(theme.sand);
    this.sandMat.uniforms.night!.value = theme.night ? 1 : 0;
    this.fogColor.copy(bottom).lerp(top, 0.25);
    this.buildCorals();
  }

  private applyFog(m: THREE.ShaderMaterial): void {
    m.uniforms.fogColor!.value = this.fogColor;
    const sand = m === this.sandMat;
    m.uniforms.fogNear!.value = this.dist + (sand ? -100 : 60);
    m.uniforms.fogFar!.value = this.dist - BACK * (sand ? 0.95 : 1);
  }

  private resize(): void {
    this.w = this.canvas.clientWidth || innerWidth;
    this.h = this.canvas.clientHeight || innerHeight;
    const dpr = Math.min(2, devicePixelRatio || 1);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(this.w, this.h, false);
    this.overlay.width = this.w * dpr;
    this.overlay.height = this.h * dpr;
    this.o2d.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.dist = this.h / 2 / Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    this.camera.aspect = this.w / this.h;
    this.camera.position.set(0, 0, this.dist);
    this.camera.updateProjectionMatrix();
    // Background wall: big enough to cover the view, with room for the camera sway.
    const backH = (this.dist - BACK) * Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * 2 * 1.25;
    this.back.scale.set(backH * this.camera.aspect, backH, 1);
    this.back.position.set(0, 0, BACK);
    this.backMat.uniforms.aspect!.value = this.camera.aspect;
    this.sand.scale.set(backH * this.camera.aspect * 1.2, this.dist - BACK + 200, 1);
    this.sand.position.set(0, this.floor, (BACK + this.dist) / 2);
    const scale = this.dist * dpr;
    this.bubbleCloud.mat.uniforms.scale!.value = scale;
    this.foodCloud.mat.uniforms.scale!.value = scale;
    for (const m of this.fogged) this.applyFog(m);
    this.buildCorals();
    for (const f of this.fish) this.pickTarget(f);
  }

  // Half width of the view at depth z.
  private halfW(z: number): number {
    return (this.dist - z) * Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * this.camera.aspect;
  }

  private buildCorals(): void {
    for (const c of this.corals) {
      this.scene.remove(c);
      const m = c.material as THREE.ShaderMaterial;
      (m.uniforms.map!.value as THREE.Texture).dispose();
      m.dispose();
      c.geometry.dispose();
      this.fogged = this.fogged.filter((x) => x !== m);
    }
    this.corals = [];
    const n = Math.round(Math.max(24, this.w / 28));
    for (let i = 0; i < n; i++) {
      const front = i < n * 0.25;
      const z = front ? rand(NEAR_Z + 20, NEAR_Z + 140) : rand(BACK + 60, NEAR_Z);
      const hw = this.halfW(z);
      const x = rand(-hw * 1.05, hw * 1.05);
      const hgt = rand(50, 140) * (this.h < 600 ? 0.75 : 1) * (front ? 0.8 : 1);
      const kind = Math.floor(rand(0, 4));
      const color = this.theme.coral[Math.floor(rand(0, 3))]!;
      const tex = coralTexture(hgt, kind, color);
      const mat = new THREE.ShaderMaterial({
        uniforms: {
          map: { value: tex }, time: { value: 0 }, phase: { value: rand(0, 6.28) }, amp: { value: kind === 3 ? 0 : 0.06 },
          freq: { value: 0 }, mode: { value: 0 }, flash: { value: 0 }, opacity: { value: 1 }, ...fogUniforms(),
        },
        vertexShader: cardVertex,
        fragmentShader: cardFragment,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      this.applyFog(mat);
      this.fogged.push(mat);
      const geo = new THREE.PlaneGeometry(1, 1, 1, 8);
      geo.translate(0, 0.5, 0);
      const mesh = new THREE.Mesh(geo, mat);
      const img = tex.image as HTMLCanvasElement;
      mesh.scale.set((hgt * img.width) / img.height, hgt, 1);
      mesh.position.set(x, this.floor - 6, z);
      this.scene.add(mesh);
      this.corals.push(mesh);
    }
  }

  add(img: HTMLImageElement | HTMLCanvasElement, w: number, h: number, name: string, drawn: boolean, fromTop = false, boss = false): Fish {
    const tex = img instanceof HTMLCanvasElement ? new THREE.CanvasTexture(img) : new THREE.Texture(img);
    tex.needsUpdate = true;
    tex.anisotropy = 4;
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        map: { value: tex }, time: { value: 0 }, phase: { value: rand(0, 6.28) }, amp: { value: 0.03 },
        freq: { value: 7 }, mode: { value: 1 }, flash: { value: 0 }, opacity: { value: 1 }, ...fogUniforms(),
      },
      vertexShader: cardVertex,
      fragmentShader: cardFragment,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.applyFog(mat);
    this.fogged.push(mat);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 16, 2), mat);
    const group = new THREE.Group();
    group.add(mesh);
    this.scene.add(group);
    const base = this.unit * rand(0.75, 1.15) * (boss ? 1.15 : 1);
    const f: Fish = {
      name, drawn,
      x: rand(-this.halfW(0) * 0.7, this.halfW(0) * 0.7),
      y: fromTop ? this.h / 2 + base : rand(this.floor + base, this.top - base * 0.5),
      z: rand(FAR_Z, NEAR_Z),
      vx: 0, vy: 0, vz: 0, tx: 0, ty: 0, tz: 0,
      base, size: base, mass: 1, aspect: w / h,
      speed: rand(45, 85),
      phase: mat.uniforms.phase!.value as number,
      face: Math.random() < 0.5 ? 1 : -1,
      yaw: 0, wait: 0, born: this.t, full: 0, chomp: 0, fleeing: false,
      group, mesh, mat, tex,
    };
    f.yaw = f.face > 0 ? 0 : Math.PI;
    this.pickTarget(f);
    if (fromTop) f.ty = rand(this.floor + base, this.top - base);
    this.fish.push(f);
    return f;
  }

  remove(f: Fish): void {
    this.fish = this.fish.filter((x) => x !== f);
    if (this.selected === f) this.selected = null;
    if (this.hover === f) this.hover = null;
    this.scene.remove(f.group);
    f.mesh.geometry.dispose();
    f.mat.dispose();
    f.tex.dispose();
    this.fogged = this.fogged.filter((m) => m !== f.mat);
  }

  // Screen point -> a cloud of pellets somewhere along that line of sight.
  dropFood(sx: number, sy: number): void {
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((sx / this.w) * 2 - 1, -(sy / this.h) * 2 + 1), this.camera);
    const z = rand(-260, 20);
    const p = new THREE.Vector3();
    if (!ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), -z), p)) return;
    p.y = Math.max(p.y, this.floor + 20);
    for (let i = 0; i < 6; i++) {
      this.food.push({ x: p.x + rand(-18, 18), y: p.y + rand(-10, 10), z: p.z + rand(-25, 25), vy: rand(12, 22), rest: 6 });
    }
  }

  private toScreen(x: number, y: number, z: number): { x: number; y: number; k: number } {
    const v = new THREE.Vector3(x, y, z).project(this.camera);
    const k = this.dist / (this.camera.position.z - z);
    return { x: ((v.x + 1) / 2) * this.w, y: ((1 - v.y) / 2) * this.h, k };
  }

  fishAt(sx: number, sy: number): Fish | null {
    const order = [...this.fish].sort((a, b) => b.z - a.z);
    for (const f of order) {
      const s = this.toScreen(f.x, f.y, f.z);
      const hh = f.size * s.k, ww = hh * f.aspect;
      if (((sx - s.x) / (ww * 0.42)) ** 2 + ((sy - s.y) / (hh * 0.42)) ** 2 < 1) return f;
    }
    return null;
  }

  private pickTarget(f: Fish): void {
    f.tz = rand(FAR_Z, NEAR_Z);
    const hw = Math.min(this.halfW(f.tz), this.halfW(0) * 1.1) - (f.size * f.aspect) / 2;
    f.tx = rand(-Math.max(10, hw), Math.max(10, hw));
    f.ty = rand(this.floor + f.size * 0.6, Math.max(this.floor + f.size, this.top - f.size * 0.5));
  }

  // A fish grows until it reaches the same top size as every other fish.
  private maxMass(f: Fish): number {
    return ((this.unit * MAX_SIZE) / f.base) ** 2;
  }

  private headX(f: Fish): number {
    return f.x + f.face * f.size * f.aspect * 0.25;
  }

  private step(dt: number): void {
    this.t += dt;
    const fishes = this.fish;
    for (const f of fishes) {
      f.chomp = Math.max(0, f.chomp - dt);
      if (f.full > 0) f.full -= dt;
      // Grow toward the size that the mass gives.
      f.size += (f.base * Math.sqrt(f.mass) - f.size) * Math.min(1, dt * 3);
    }

    const eatenFish = new Set<Fish>();
    for (const f of fishes) {
      if (eatenFish.has(f)) continue;
      // A threat is any hungry fish twice my size, close by.
      let threat: Fish | null = null;
      let threatD = 320;
      for (const g of fishes) {
        if (g === f || eatenFish.has(g) || g.full > 0 || g.size < f.size * 2) continue;
        const d = Math.hypot(g.x - f.x, g.y - f.y, (g.z - f.z) * 0.6);
        if (d < threatD) { threatD = d; threat = g; }
      }
      // Food: the nearest pellet, or the nearest fish half my size or smaller.
      let tx = f.tx, ty = f.ty, tz = f.tz, speed = f.speed, chasing = false;
      let prey: Fish | null = null;
      if (f.full <= 0) {
        let best = Infinity, gx = 0, gy = 0, gz = 0, lead = 0;
        for (const p of this.food) {
          const d = Math.hypot(p.x - f.x, p.y - f.y, p.z - f.z);
          if (d < best) { best = d; gx = p.x; gy = p.y; gz = p.z; lead = p.rest < 6 ? 0 : p.vy * 0.3; }
        }
        for (const g of fishes) {
          if (g === f || eatenFish.has(g) || f.size < g.size * 2) continue;
          const d = Math.hypot(g.x - f.x, g.y - f.y, g.z - f.z) * 0.9;
          if (d < best && d < 520) { best = d; gx = g.x; gy = g.y; gz = g.z; lead = 0; prey = g; }
        }
        if (best < Infinity) {
          chasing = true;
          tx = gx - f.face * f.size * f.aspect * 0.25;
          ty = Math.max(gy - lead, this.floor + 8);
          tz = gz;
          // Bigger fish are faster, so they win more food and pull ahead.
          speed = Math.max(f.speed * 2.4, 150) * (prey ? 1.15 : 1) * (f.size / this.unit) ** 0.5;
          if (Math.abs(gx - f.x) > f.size * 0.15) f.face = Math.sign(gx - f.x);
        }
      }
      f.fleeing = false;
      if (threat && !chasing) {
        f.fleeing = true;
        const ax = f.x - threat.x, ay = f.y - threat.y, az = f.z - threat.z;
        const l = Math.hypot(ax, ay, az) || 1;
        tx = f.x + (ax / l) * 200; ty = f.y + (ay / l) * 200; tz = f.z + (az / l) * 200;
        speed = Math.max(f.speed * 2.2, 140);
      }

      const dx = tx - f.x, dy = ty - f.y, dz = tz - f.z;
      const dist = Math.hypot(dx, dy, dz);
      if (!chasing && !f.fleeing && dist < 25) {
        f.wait -= dt;
        if (f.wait <= 0) { this.pickTarget(f); f.wait = rand(0.2, 2.5); }
      }
      const urgent = chasing || f.fleeing;
      const v = dist > 1 ? speed * Math.min(1, dist / (chasing ? 25 : 60)) : 0;
      const steer = Math.min(1, dt * (urgent ? 4 : 1.6));
      f.vx += ((dx / (dist || 1)) * v - f.vx) * steer;
      f.vy += ((dy / (dist || 1)) * v * (urgent ? 1 : 0.6) - f.vy) * steer;
      f.vz += ((dz / (dist || 1)) * v * 0.7 - f.vz) * steer;
      f.x += f.vx * dt; f.y += f.vy * dt; f.z += f.vz * dt;
      // Stay in the box.
      const hw = this.halfW(Math.min(f.z, 0)) - f.size * f.aspect * 0.3;
      f.x = Math.max(-hw, Math.min(hw, f.x));
      const roof = this.t - f.born < 2.5 ? this.h / 2 + f.size : this.top - f.size * 0.35;
      f.y = Math.max(this.floor + f.size * 0.3, Math.min(roof, f.y));
      f.z = Math.max(FAR_Z - 40, Math.min(NEAR_Z + 20, f.z));
      if (!chasing && Math.abs(f.vx) > 8) f.face = Math.sign(f.vx);

      if (f.full > 0) continue;
      const hx = this.headX(f);
      // Bite a pellet near the head.
      const bite = this.food.find((p) => Math.hypot(p.x - hx, p.y - f.y, (p.z - f.z) * 0.5) < f.size * 0.42);
      if (bite) {
        this.food = this.food.filter((p) => p !== bite);
        f.mass = Math.min(this.maxMass(f), f.mass + PELLET);
        f.full = rand(0.3, 0.9);
        f.chomp = 0.3;
        this.eaten++;
        this.pops.push({ x: bite.x, y: bite.y + f.size * 0.25, z: bite.z, age: 0, text: 'nom', big: false });
        this.burst(hx + f.face * f.size * 0.2, f.y, f.z, 3);
        this.onEat?.();
        continue;
      }
      // Swallow a fish half my size or smaller.
      if (prey && Math.hypot(prey.x - hx, prey.y - f.y, (prey.z - f.z) * 0.5) < f.size * 0.45) {
        eatenFish.add(prey);
        f.mass = Math.min(this.maxMass(f), f.mass + prey.mass * 0.6);
        f.full = rand(2.5, 4);
        f.chomp = 0.45;
        this.fishEaten++;
        this.pops.push({ x: prey.x, y: prey.y + f.size * 0.3, z: prey.z, age: 0, text: 'CHOMP!', big: true });
        this.burst(prey.x, prey.y, prey.z, 18);
      }
    }
    for (const g of eatenFish) {
      this.onFishEaten?.(g);
      this.remove(g);
    }
    if (eatenFish.size) this.onEat?.();

    // Food sinks, then lies on the sand for a while.
    for (const p of this.food) {
      if (p.y > this.floor + 4) {
        p.y -= p.vy * dt;
        p.x += Math.sin(this.t * 2 + p.vy) * 6 * dt;
      } else p.rest -= dt;
    }
    this.food = this.food.filter((p) => p.rest > 0);

    // Bubbles from two bubblers at the back, and fish breathing.
    if (Math.random() < dt * 7) {
      const side = Math.random() < 0.5 ? -1 : 1;
      const z = -300;
      this.bubbles.push({ x: side * this.halfW(z) * 0.7 + rand(-8, 8), y: this.floor, z: z + rand(-10, 10), r: rand(5, 14), v: rand(60, 120), wob: rand(0, 6) });
    }
    if (fishes.length && Math.random() < dt * 1.5) {
      const f = fishes[Math.floor(Math.random() * fishes.length)]!;
      this.burst(this.headX(f) + f.face * f.size * 0.25, f.y + f.size * 0.1, f.z, 1);
    }
    for (const b of this.bubbles) {
      b.y += b.v * dt;
      b.x += Math.sin(this.t * 3 + b.wob) * 14 * dt;
    }
    this.bubbles = this.bubbles.filter((b) => b.y < this.h / 2 + 40);
    for (const q of this.pops) q.age += dt;
    this.pops = this.pops.filter((q) => q.age < (q.big ? 1.1 : 0.8));
  }

  private burst(x: number, y: number, z: number, n: number): void {
    for (let i = 0; i < n; i++) {
      this.bubbles.push({ x: x + rand(-10, 10), y: y + rand(-10, 10), z: z + rand(-10, 10), r: rand(4, n > 5 ? 12 : 8), v: rand(50, 110), wob: rand(0, 6) });
    }
  }

  private render(dt: number): void {
    const t = this.t;
    // Camera: slow drift plus a little parallax from the pointer.
    this.lookNow.lerp(this.look, Math.min(1, dt * 2.5));
    this.camera.position.x = Math.sin(t * 0.13) * 18 + this.lookNow.x * 45;
    this.camera.position.y = Math.sin(t * 0.17) * 8 - this.lookNow.y * 22;
    this.camera.lookAt(0, 0, -250);

    this.backMat.uniforms.time!.value = t;
    this.sandMat.uniforms.time!.value = t;
    for (const c of this.corals) (c.material as THREE.ShaderMaterial).uniforms.time!.value = t;

    for (const f of this.fish) {
      const age = t - f.born;
      const pop = age < 0.5 ? 0.6 + 0.4 * easeOutBack(age / 0.5) : 1;
      const chomp = f.chomp > 0 ? 1 + 0.14 * Math.sin((f.chomp / 0.3) * Math.PI) : 1;
      const speedNorm = Math.min(1.8, Math.hypot(f.vx, f.vy, f.vz) / 60);
      const hgt = f.size * pop * chomp;
      f.mesh.scale.set(hgt * f.aspect, hgt, hgt);
      // Turn around in 3D: rotate on the y axis.
      const goal = f.face > 0 ? 0 : Math.PI;
      f.yaw += (goal - f.yaw) * Math.min(1, dt * 6);
      f.mesh.rotation.y = f.yaw;
      const tilt = Math.max(-0.4, Math.min(0.4, f.vy / 170)) * f.face;
      f.group.rotation.z += (tilt - f.group.rotation.z) * Math.min(1, dt * 6);
      f.group.position.set(f.x, f.y + Math.sin(t * 1.6 + f.phase) * 4, f.z);
      f.mat.uniforms.time!.value = t;
      f.mat.uniforms.freq!.value = 6 + speedNorm * 7;
      f.mat.uniforms.amp!.value = 0.025 + speedNorm * 0.035;
      f.mat.uniforms.flash!.value = f.chomp > 0 ? 0.25 * (f.chomp / 0.45) : 0;
    }

    this.bubbleCloud.set(this.bubbles.map((b) => ({ x: b.x, y: b.y, z: b.z, s: b.r * 2, a: 0.9 })));
    this.foodCloud.set(this.food.map((p) => ({ x: p.x, y: p.y, z: p.z, s: 11, a: Math.min(1, p.rest) })));
    this.renderer.render(this.scene, this.camera);
    this.drawOverlay();
  }

  private drawOverlay(): void {
    const g = this.o2d;
    g.clearRect(0, 0, this.w, this.h);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.strokeStyle = '#111';
    g.lineJoin = 'round';
    for (const q of this.pops) {
      const life = q.big ? 1.1 : 0.8;
      const s = this.toScreen(q.x, q.y, q.z);
      const grow = q.big ? 0.7 + 0.5 * easeOutBack(Math.min(1, q.age / 0.3)) : 1;
      g.globalAlpha = 1 - q.age / life;
      g.font = `${Math.round((q.big ? 34 : 24) * grow * Math.max(0.6, s.k))}px "Lilita One", system-ui, sans-serif`;
      g.lineWidth = q.big ? 6 : 4;
      g.fillStyle = q.big ? '#ff4b4b' : '#ffe066';
      g.strokeText(q.text, s.x, s.y - q.age * 34);
      g.fillText(q.text, s.x, s.y - q.age * 34);
    }
    g.globalAlpha = 1;
    const tag = this.selected ?? this.hover;
    if (tag) this.drawTag(tag);
  }

  private drawTag(f: Fish): void {
    const g = this.o2d;
    const s = this.toScreen(f.x, f.y, f.z);
    const grown = f.size / f.base > 1.05 ? `  ${(f.size / f.base).toFixed(1)}x` : '';
    const label = f.name + grown;
    g.font = '20px "Lilita One", system-ui, sans-serif';
    const tw = g.measureText(label).width + 26;
    const x = Math.max(tw / 2 + 6, Math.min(this.w - tw / 2 - 6, s.x));
    const y = Math.max(30, s.y - f.size * s.k * 0.62);
    g.fillStyle = '#111';
    g.beginPath();
    g.roundRect(x - tw / 2 + 3, y - 14, tw, 34, 12);
    g.fill();
    g.fillStyle = f.drawn ? '#ffe066' : '#fff';
    g.lineWidth = 3;
    g.beginPath();
    g.roundRect(x - tw / 2, y - 17, tw, 34, 12);
    g.fill();
    g.stroke();
    g.fillStyle = '#111';
    g.fillText(label, x, y + 1);
  }
}

function easeOutBack(x: number): number {
  const c1 = 1.70158, c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

// One coral drawn flat on a canvas, used as a texture on a swaying card.
function coralTexture(h: number, kind: number, color: string): THREE.CanvasTexture {
  const k = 2;
  const cw = Math.ceil(h * 1.1), ch = Math.ceil(h * 1.02);
  const c = document.createElement('canvas');
  c.width = cw * k;
  c.height = ch * k;
  const g = c.getContext('2d')!;
  g.scale(k, k);
  drawCoral(g, cw / 2, ch, h, kind, color);
  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  return tex;
}

// Chunky, flat coral like the floor of the Based Fish Mafia pictures.
function drawCoral(g: CanvasRenderingContext2D, x: number, y: number, h: number, kind: number, color: string): void {
  g.save();
  g.translate(x, y);
  g.fillStyle = color;
  g.strokeStyle = color;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  if (kind === 0) {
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
    g.lineWidth = h * 0.1;
    for (const s of [-1, 0, 1]) {
      g.beginPath();
      g.moveTo(s * h * 0.12, 0);
      g.bezierCurveTo(s * h * 0.3 + h * 0.2, -h * 0.3, s * h * 0.1 - h * 0.2, -h * 0.6, s * h * 0.12, -h * (0.9 - Math.abs(s) * 0.2));
      g.stroke();
    }
  } else {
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
