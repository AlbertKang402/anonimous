// 코스: 하늘 위에 떠 있는 복셀 길 + 구멍 + 장애물 (그림 + 물리 충돌체)
import * as THREE from 'three';

export const C = 2;                 // 칸 크기
export const W = 15;                // 가로 칸 수
export const HALFW = (W * C) / 2;   // 15
export const T = { VOID: 0, FLOOR: 1, ICE: 2, BOOST: 3, JUMP: 4, WALL: 5, FINISH: 6, GAP: 7, RAMP: 8, START: 9 };
const FLAT = new Set([T.FLOOR, T.ICE, T.BOOST, T.JUMP, T.WALL, T.FINISH, T.START]);
export const isGround = (t) => t !== T.VOID && t !== T.GAP && t !== T.WALL;
export const colX = (j) => (j - W / 2 + 0.5) * C;
const UP = new THREE.Vector3(0, 1, 0);

export const THEMES = {
  meadow: {
    key: 'meadow', name: '구름 초원', emoji: '🌳',
    top: 0x8bd65f, top2: 0x7cc954, dirt: 0xa0703f, dirt2: 0x87592f, wall: 0x4f9a3a, wall2: 0x5aa843,
    ice: 0xc8f0ff, accent: 0xff4fa8, lamp: [3.6, 2.8, 1.2], ramp: 0x9ad86a,
    sky: 0x8ed2ff, fog: 0xbfe7ff, sun: 0xfff0d2, sunI: 2.5, hemiSky: 0xd8f0ff, hemiGround: 0x6b8f4c, hemiI: 1.05,
    cloud: 0xffffff, prop: 'tree', exposure: 1.0,
  },
  desert: {
    key: 'desert', name: '노을 협곡', emoji: '🌵',
    top: 0xf2cf83, top2: 0xe9c274, dirt: 0xcf7c4c, dirt2: 0xb3633a, wall: 0xd88b55, wall2: 0xc97b47,
    ice: 0xc8f0ff, accent: 0x35e0ff, lamp: [3.8, 2.1, 0.8], ramp: 0xf5d796,
    sky: 0xff9f7a, fog: 0xffc49e, sun: 0xffc890, sunI: 2.4, hemiSky: 0xffe0c8, hemiGround: 0x9c6a4a, hemiI: 1.0,
    cloud: 0xffe3d4, prop: 'cactus', exposure: 0.95,
  },
  snow: {
    key: 'snow', name: '얼음 왕국', emoji: '❄️',
    top: 0xd9e4f2, top2: 0xc9d7ea, dirt: 0x5b6a9e, dirt2: 0x4b5888, wall: 0x7fc4f5, wall2: 0x6ab6ee,
    ice: 0x5fcaff, accent: 0xb06bff, lamp: [1.6, 3.0, 4.0], ramp: 0xc4d4ea,
    sky: 0x6f84cf, fog: 0x9eabe0, sun: 0xeef3ff, sunI: 1.8, hemiSky: 0xd6e0ff, hemiGround: 0x5a6a9a, hemiI: 0.75,
    cloud: 0xe8ecff, prop: 'pine', exposure: 0.8,
  },
};
export const COURSE_ORDER = ['meadow', 'desert', 'snow'];

function mulberry(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------- 코스 조립 ----------------
class Builder {
  constructor(rng) {
    this.rng = rng; this.rows = []; this.level = 0;
    this.spinners = []; this.pushers = []; this.bumpers = []; this.ramps = []; this.starts = [];
    this.gateZ = 0; this.finishRow = 0; this.signs = [];
  }
  get n() { return this.rows.length; }
  add(cells, extra = {}) { this.rows.push({ cells, level: this.level, ramp: false, ...extra }); }
  fill(t) { return new Array(W).fill(t); }
  railed(t) { const c = this.fill(t); c[0] = c[W - 1] = T.WALL; return c; }
  ri(n) { return Math.floor(this.rng() * n); }
  sign(text) { this.signs.push({ z: this.n * C, text, level: this.level }); }

  start() {
    this.add(this.fill(T.WALL));
    for (let k = 1; k <= 7; k++) this.add(this.railed(k <= 4 ? T.START : T.FLOOR));
    this.starts = [-7.5, -2.5, 2.5, 7.5].map((x) => ({ x, z: 3 * C }));
    this.gateZ = 5 * C;
  }
  // 그물 연결 검사 (첫 줄 → 마지막 줄)
  connected(g) {
    const n = g.length, seen = g.map(() => new Array(W).fill(false)), q = [];
    for (let j = 0; j < W; j++) if (isGround(g[0][j])) { seen[0][j] = true; q.push([0, j]); }
    while (q.length) {
      const [i, j] = q.pop();
      if (i === n - 1) return true;
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const ii = i + a, jj = j + b;
        if (ii < 0 || ii >= n || jj < 0 || jj >= W || seen[ii][jj] || !isGround(g[ii][jj])) continue;
        seen[ii][jj] = true; q.push([ii, jj]);
      }
    }
    return false;
  }
  holes(n, dens, opt = {}) {
    const base = opt.ice ? T.ICE : T.FLOOR;
    this.sign(opt.ice ? '미끌 구멍길' : '구멍 조심!');
    let g;
    for (let tries = 0; tries < 40; tries++) {
      g = [];
      for (let r = 0; r < n; r++) g.push(opt.rails ? this.railed(base) : this.fill(base));
      const blobs = Math.round((n * W * dens) / 3);
      for (let b = 0; b < blobs; b++) {
        const sw = 1 + this.ri(3), sh = 1 + this.ri(3);
        const r0 = 1 + this.ri(Math.max(1, n - 2 - sh + 1)), c0 = this.ri(W - sw + 1);
        for (let a = 0; a < sh; a++) for (let c = 0; c < sw; c++) if (r0 + a < n - 1) g[r0 + a][c0 + c] = T.VOID;
      }
      if (this.connected(g)) break;
    }
    for (const row of g) this.add(row);
  }
  checker(n) {
    this.sign('바둑판 구멍');
    for (let r = 0; r < n; r++) {
      const cells = this.fill(T.FLOOR);
      if (r > 0 && r < n - 1) {
        const br = Math.floor((r - 1) / 4), rr = (r - 1) % 4;
        if (rr === 1 || rr === 2) for (let j = 0; j < W; j++) { const jj = (j + (br % 2) * 2) % 4; if (jj === 1 || jj === 2) cells[j] = T.VOID; }
      }
      this.add(cells);
    }
  }
  bridge(n, count) {
    this.sign('아슬아슬 다리');
    this.add(this.fill(T.FLOOR)); this.add(this.fill(T.FLOOR));
    const lane = W / count;
    const pos = [];
    for (let k = 0; k < count; k++) pos.push(Math.round(k * lane + lane / 2 - 1));
    for (let r = 0; r < n - 4; r++) {
      const cells = this.fill(T.VOID);
      for (let k = 0; k < count; k++) {
        if (r > 0 && r % 3 === 0) {
          const lo = Math.ceil(k * lane), hi = Math.floor((k + 1) * lane) - 2;
          pos[k] = Math.max(lo, Math.min(hi, pos[k] + (this.rng() < 0.5 ? -1 : 1)));
        }
        cells[pos[k]] = cells[pos[k] + 1] = T.FLOOR;
      }
      this.add(cells);
    }
    this.add(this.fill(T.FLOOR)); this.add(this.fill(T.FLOOR));
  }
  spinner(n, count, opt = {}) {
    this.sign('빙글빙글 막대');
    const base = opt.ice ? T.ICE : T.FLOOR, i0 = this.n;
    for (let r = 0; r < n; r++) { const c = this.fill(base); c[0] = c[W - 1] = T.VOID; this.add(c); }
    for (let k = 0; k < 4; k++) { const r = i0 + 2 + this.ri(n - 4), j = this.rng() < 0.5 ? 1 : W - 2; this.rows[r].cells[j] = T.VOID; }
    const dir = this.rng() < 0.5 ? 1 : -1;
    if (count === 1) {
      this.spinners.push({ x: 0, z: (i0 + n / 2) * C, level: this.level, half: 10.4, w: 1.15 * dir, phase: this.rng() * 3 });
    } else {
      this.spinners.push({ x: -6, z: (i0 + n * 0.28) * C, level: this.level, half: 6.2, w: 1.5 * dir, phase: 0 });
      this.spinners.push({ x: 6, z: (i0 + n * 0.72) * C, level: this.level, half: 6.2, w: -1.5 * dir, phase: 1.2 });
    }
  }
  pusherSeg(n) {
    this.sign('밀어내기 블록');
    const i0 = this.n;
    for (let r = 0; r < n; r++) {
      const c = this.fill(T.FLOOR);
      if (r > 0 && r < n - 1) { c[0] = c[W - 1] = T.VOID; }
      this.add(c);
    }
    for (let r = 2, k = 0; r < n - 1; r += 3, k++) {
      this.pushers.push({ cx: 0, z: (i0 + r + 0.5) * C, level: this.level, hx: 2.6, hz: 0.9, A: 11, w: 0.75 + this.rng() * 0.35, phase: k * 1.7 + this.rng() });
    }
  }
  bumperSeg(n, withHoles = false) {
    this.sign('통통 범퍼');
    const i0 = this.n;
    for (let r = 0; r < n; r++) {
      let c;
      if (withHoles && r > 0 && r < n - 1) { c = this.fill(T.FLOOR); c[0] = c[W - 1] = T.VOID; if (r % 4 === 2) { c[1] = c[W - 2] = T.VOID; } }
      else c = this.railed(T.FLOOR);
      this.add(c);
    }
    const pats = [[-6, 0, 6], [-9, -3, 3, 9]];
    for (let r = 2, k = 0; r < n - 1; r += 3, k++) for (const x of pats[k % 2]) this.bumpers.push({ x, z: (i0 + r + 0.5) * C, level: this.level, r: 1.0, flash: 0 });
  }
  ramp(n = 4, drop = 2) {
    const from = this.level, to = this.level - drop, i0 = this.n;
    for (let r = 0; r < n; r++) this.rows.push({ cells: this.fill(T.RAMP), level: from + (to - from) * ((r + 0.5) / n), ramp: true });
    this.ramps.push({ i0, n, from, to });
    this.level = to;
  }
  ledge(drop = 2) { this.level -= drop; }
  boostRow() {
    for (let k = 0; k < 2; k++) { const c = this.railed(T.FLOOR); for (let j = 3; j <= W - 4; j++) c[j] = T.BOOST; this.add(c); }
  }
  jumpGap() {
    this.sign('점프!');
    this.add(this.railed(T.FLOOR)); this.add(this.railed(T.FLOOR));
    const j = this.railed(T.JUMP); this.add(j);
    this.level -= 2;
    for (let k = 0; k < 3; k++) this.add(this.fill(T.GAP));
    for (let k = 0; k < 5; k++) this.add(this.railed(T.FLOOR));
  }
  finish() {
    for (let k = 0; k < 3; k++) this.add(this.railed(T.FLOOR));
    this.finishRow = this.n; this.add(this.railed(T.FINISH));
    for (let k = 0; k < 5; k++) this.add(this.railed(T.FLOOR));
    this.add(this.fill(T.WALL));
  }
}

const LAYOUTS = {
  meadow: (b) => { b.start(); b.holes(12, 0.15); b.ramp(4); b.bumperSeg(12); b.holes(10, 0.18); b.ledge(); b.spinner(12, 1); b.jumpGap(); b.pusherSeg(11); b.checker(9); b.ramp(4); b.bumperSeg(9); b.holes(8, 0.2); b.finish(); },
  desert: (b) => { b.start(); b.checker(13); b.ramp(4); b.pusherSeg(12); b.ledge(); b.bridge(12, 2); b.spinner(14, 2); b.holes(10, 0.2); b.jumpGap(); b.bumperSeg(10, true); b.bridge(10, 3); b.finish(); },
  snow: (b) => { b.start(); b.holes(12, 0.13, { ice: true }); b.boostRow(); b.ramp(5, 3); b.bridge(12, 3); b.spinner(12, 2, { ice: true }); b.jumpGap(); b.holes(10, 0.18, { ice: true }); b.pusherSeg(10); b.boostRow(); b.ramp(4); b.spinner(12, 1, { ice: true }); b.holes(8, 0.15, { ice: true }); b.finish(); },
};

// ---------------- 텍스처 ----------------
function canvasTex(w, h, draw, repeat) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  draw(cv.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  return t;
}
const hexCss = (h) => '#' + h.toString(16).padStart(6, '0');

// ---------------- 코스 ----------------
export class Course {
  constructor(scene, RAPIER, world, key) {
    this.scene = scene; this.R = RAPIER; this.world = world; this.key = key; this.theme = THEMES[key];
    this.rng = mulberry({ meadow: 7, desert: 19, snow: 31 }[key]);
    const b = new Builder(this.rng);
    LAYOUTS[key](b);
    this.rows = b.rows; this.spinners = b.spinners; this.pushers = b.pushers; this.bumpers = b.bumpers;
    this.ramps = b.ramps; this.starts = b.starts; this.gateZ = b.gateZ; this.signs = b.signs;
    this.finishZ = b.finishRow * C + C / 2;
    this.length = this.rows.length * C;
    this.minLevel = Math.min(...this.rows.map((r) => r.level));
    this.time = 0;
    this.kind = new Map();
    this.group = new THREE.Group();
    scene.add(this.group);
    this.anim = [];
    this.gate = null;
    this._q = new THREE.Quaternion();
    this.buildPhysics();
    this.buildVisuals();
    this.buildFlow();
  }

  // 결승선까지 거리 지도 (AI 길찾기용). 구멍 옆 칸은 조금 더 비싸게.
  buildFlow() {
    const rows = this.rows, n = rows.length;
    const pass = (i, j) => { const t = rows[i].cells[j]; return t !== T.VOID && t !== T.WALL; };
    const blocked = new Set();
    for (const s of this.spinners) blocked.add(Math.floor(s.z / C) * W + Math.floor(s.x / C + W / 2));
    for (const b of this.bumpers) blocked.add(Math.floor(b.z / C) * W + Math.floor(b.x / C + W / 2));
    const ok = (i, j) => i >= 0 && i < n && j >= 0 && j < W && pass(i, j) && !blocked.has(i * W + j);
    const near = (i, j) => { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const ii = i + a, jj = j + b; if (ii < 0 || ii >= n) continue; if (jj < 0 || jj >= W || rows[ii].cells[jj] === T.VOID) return true; } return false; };
    const D = new Float32Array(n * W).fill(Infinity);
    const fr = Math.floor(this.finishZ / C);
    const open = [];
    for (let i = fr; i < n; i++) for (let j = 0; j < W; j++) if (ok(i, j)) { D[i * W + j] = 0; open.push(i * W + j); }
    // 작은 격자라 단순 다익스트라(선형 탐색)로 충분
    const done = new Uint8Array(n * W);
    const heap = open.slice();
    while (heap.length) {
      let bi = 0;
      for (let k = 1; k < heap.length; k++) if (D[heap[k]] < D[heap[bi]]) bi = k;
      const cur = heap[bi]; heap[bi] = heap[heap.length - 1]; heap.pop();
      if (done[cur]) continue;
      done[cur] = 1;
      const i = Math.floor(cur / W), j = cur % W;
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
        if (!a && !b) continue;
        const ii = i + a, jj = j + b;
        if (!ok(ii, jj)) continue;
        if (a && b && (!ok(i + a, j) || !ok(i, j + b))) continue;
        const cost = (a && b ? 1.414 : 1) * (1 + (near(ii, jj) ? 1.6 : 0));
        const nd = D[cur] + cost;
        if (nd < D[ii * W + jj]) { D[ii * W + jj] = nd; heap.push(ii * W + jj); }
      }
    }
    this.flow = D;
  }
  flowAt(x, z) {
    const i = Math.floor(z / C), j = Math.floor(x / C + W / 2);
    if (i < 0 || i >= this.rows.length || j < 0 || j >= W) return Infinity;
    return this.flow[i * W + j];
  }

  // ---------- 질의 ----------
  rowAt(z) { const i = Math.floor(z / C); return this.rows[Math.max(0, Math.min(this.rows.length - 1, i))]; }
  levelAt(z) {
    const i = Math.floor(z / C);
    if (i < 0) return this.rows[0].level;
    if (i >= this.rows.length) return this.rows[this.rows.length - 1].level;
    const row = this.rows[i];
    if (!row.ramp) return row.level;
    for (const r of this.ramps) {
      if (i >= r.i0 && i < r.i0 + r.n) { const t = (z - r.i0 * C) / (r.n * C); return r.from + (r.to - r.from) * t; }
    }
    return row.level;
  }
  typeAt(x, z) {
    const i = Math.floor(z / C), j = Math.floor(x / C + W / 2);
    if (i < 0 || i >= this.rows.length) return T.WALL;
    if (j < 0 || j >= W) return T.VOID;
    return this.rows[i].cells[j];
  }
  // 장애물 위험도 (AI용): tAhead 초 뒤 위치도 같이 봄
  hazard(x, z, r, tAhead) {
    let h = 0;
    for (const s of this.spinners) {
      const dz = z - s.z, dx = x - s.x;
      if (Math.abs(dz) > s.half + 2 || Math.abs(dx) > s.half + 2) continue;
      if (Math.hypot(dx, dz) < 0.8 + r + 0.4) h += 0.6;
      for (const ang of [s.angle, s.angle + s.w * tAhead]) {
        const ux = Math.cos(ang), uz = -Math.sin(ang);
        const along = Math.max(-s.half, Math.min(s.half, dx * ux + dz * uz));
        const perp = Math.hypot(dx - ux * along, dz - uz * along);
        if (perp < r + 1.0) { h += 0.6; break; }
      }
    }
    for (const p of this.pushers) {
      if (Math.abs(z - p.z) > p.hz + r + 0.6) continue;
      for (const tt of [0, tAhead]) {
        const px = p.cx + p.A * Math.sin(p.w * (this.time + tt) + p.phase);
        if (Math.abs(x - px) < p.hx + r + 0.6) { h += 0.7; break; }
      }
    }
    for (const b of this.bumpers) if (Math.hypot(x - b.x, z - b.z) < b.r + r + 0.4) h += 0.25;
    return h;
  }

  // ---------- 물리 ----------
  addCol(desc, kind, ref = null, body = null) {
    const col = this.world.createCollider(desc, body || undefined);
    this.kind.set(col.handle, { kind, ref });
    return col;
  }
  buildPhysics() {
    const R = this.R, rows = this.rows;
    const merge = (test, make) => {
      const used = rows.map(() => new Array(W).fill(false));
      for (let i = 0; i < rows.length; i++) for (let j = 0; j < W; j++) {
        if (used[i][j] || !test(i, j)) continue;
        let j2 = j;
        while (j2 + 1 < W && !used[i][j2 + 1] && test(i, j2 + 1)) j2++;
        let i2 = i;
        outer: while (i2 + 1 < rows.length && rows[i2 + 1].level === rows[i].level) {
          for (let jj = j; jj <= j2; jj++) if (used[i2 + 1][jj] || !test(i2 + 1, jj)) break outer;
          i2++;
        }
        for (let a = i; a <= i2; a++) for (let c = j; c <= j2; c++) used[a][c] = true;
        make(j * C - HALFW, (j2 + 1) * C - HALFW, i * C, (i2 + 1) * C, rows[i].level);
      }
    };
    // 바닥 (두껍게)
    merge((i, j) => !rows[i].ramp && FLAT.has(rows[i].cells[j]), (x0, x1, z0, z1, L) => {
      this.addCol(R.ColliderDesc.cuboid((x1 - x0) / 2, 1.5, (z1 - z0) / 2).setTranslation((x0 + x1) / 2, L - 1.5, (z0 + z1) / 2).setFriction(0.8).setRestitution(0.05), 'floor');
    });
    // 벽
    merge((i, j) => rows[i].cells[j] === T.WALL, (x0, x1, z0, z1, L) => {
      this.addCol(R.ColliderDesc.cuboid((x1 - x0) / 2, 0.8, (z1 - z0) / 2).setTranslation((x0 + x1) / 2, L + 0.8, (z0 + z1) / 2).setFriction(0.3).setRestitution(0.5), 'wall');
    });
    // 경사로
    for (const r of this.ramps) {
      const z0 = r.i0 * C, z1 = (r.i0 + r.n) * C, dz = z1 - z0, dy = r.from - r.to;
      const a = Math.atan2(dy, dz), len = Math.hypot(dz, dy);
      const zm = (z0 + z1) / 2, ym = (r.from + r.to) / 2;
      r.a = a; r.len = len;
      r.cy = ym - 0.5 * Math.cos(a); r.cz = zm - 0.5 * Math.sin(a);
      const q = { x: Math.sin(a / 2), y: 0, z: 0, w: Math.cos(a / 2) };
      this.addCol(R.ColliderDesc.cuboid(HALFW, 0.5, len / 2 + 0.05).setTranslation(0, r.cy, r.cz).setRotation(q).setFriction(0.8).setRestitution(0.05), 'floor');
    }
    // 출발 문
    const gL = this.levelAt(this.gateZ);
    this.gateCol = this.addCol(R.ColliderDesc.cuboid(HALFW, 1.2, 0.3).setTranslation(0, gL + 1.2, this.gateZ), 'wall');
    // 빙글 막대
    for (const s of this.spinners) {
      s.angle = s.phase;
      s.body = this.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(s.x, s.level + 0.55, s.z));
      this.addCol(R.ColliderDesc.cuboid(s.half, 0.42, 0.38).setRestitution(0.6).setFriction(0.2), 'spinner', s, s.body);
      this.addCol(R.ColliderDesc.cylinder(1.1, 0.8).setTranslation(s.x, s.level + 1.1, s.z).setRestitution(0.6), 'wall');
    }
    // 밀어내기 블록
    for (const p of this.pushers) {
      p.x = p.cx + p.A * Math.sin(p.phase); p.vx = 0; p.y = p.level + 0.9;
      p.body = this.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(p.x, p.y, p.z));
      this.addCol(R.ColliderDesc.cuboid(p.hx, 0.9, p.hz).setRestitution(0.4).setFriction(0.3), 'pusher', p, p.body);
    }
    // 범퍼
    for (const b of this.bumpers) {
      this.addCol(R.ColliderDesc.cylinder(0.8, b.r).setTranslation(b.x, b.level + 0.8, b.z).setRestitution(0.9), 'bumper', b);
    }
  }

  openGate() {
    if (this.gateCol) { this.world.removeCollider(this.gateCol, true); this.gateCol = null; }
    if (this.gate) this.gate.userData.open = 0.0001;
  }

  // 물리 한 걸음 전에 호출
  update(dt) {
    this.time += dt;
    const t = this.time, q = this._q;
    for (const s of this.spinners) {
      s.angle = s.phase + s.w * t;
      q.setFromAxisAngle(UP, s.angle);
      s.body.setNextKinematicRotation({ x: q.x, y: q.y, z: q.z, w: q.w });
    }
    for (const p of this.pushers) {
      p.x = p.cx + p.A * Math.sin(p.w * t + p.phase);
      p.vx = p.A * p.w * Math.cos(p.w * t + p.phase);
      p.body.setNextKinematicTranslation({ x: p.x, y: p.y, z: p.z });
    }
  }

  // ---------- 그림 ----------
  buildVisuals() {
    const th = this.theme, rnd = this.rng, g = this.group, rows = this.rows;
    const std = [], ice = [], glow = [], cloud = [];
    const col = (hex, jit = 0.035) => new THREE.Color(hex).offsetHSL(0, 0, (rnd() - 0.5) * jit);
    const V = (arr, x, y, z, sx, sy, sz, c) => arr.push([x, y, z, sx, sy, sz, c instanceof THREE.Color ? c : new THREE.Color(c)]);
    const boostCells = [], jumpCells = [];

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i], L = row.level, z = i * C + C / 2;
      for (let j = 0; j < W; j++) {
        const t = row.cells[j], x = colX(j);
        if (t === T.VOID || t === T.GAP) continue;
        const nearVoid = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => {
          const ii = i + a, jj = j + b;
          return jj < 0 || jj >= W || ii < 0 || ii >= rows.length || !isGround(rows[ii].cells[jj]) && rows[ii].cells[jj] !== T.WALL;
        });
        if (row.ramp) {
          const top = L - 0.6, d = 1.6 + rnd() * 1.6;
          V(std, x, top - d / 2, z, C, d, C, col(rnd() < 0.5 ? th.dirt : th.dirt2, 0.06));
          continue;
        }
        let topCol = ((i + j) & 1) ? th.top : th.top2;
        if (t === T.FINISH) topCol = ((i + j) & 1) ? 0x26262e : 0xffffff;
        if (t === T.BOOST) topCol = 0x3a3f55;
        if (t === T.JUMP) topCol = 0x4a3a2e;
        if (t === T.ICE) V(ice, x, L - 0.5, z, C, 1, C, col(th.ice, 0.05));
        else V(std, x, L - 0.5, z, C, 1, C, col(topCol, t === T.FINISH ? 0 : 0.035));
        const d = (nearVoid ? 1.6 : 2.4) + rnd() * 2.2;
        V(std, x, L - 1 - d / 2, z, C * 0.998, d, C * 0.998, col(rnd() < 0.55 ? th.dirt : th.dirt2, 0.06));
        if (nearVoid && rnd() < 0.35) {
          const s = 0.7 + rnd() * 0.6;
          V(std, x + (rnd() - 0.5) * 0.8, L - 1 - d - s / 2, z + (rnd() - 0.5) * 0.8, s, s * 1.3, s, col(th.dirt2, 0.08));
        }
        if (t === T.WALL) {
          V(std, x, L + 0.8, z, C, 1.6, C, col(((i + j) & 1) ? th.wall : th.wall2, 0.05));
          if ((i % 4 === 0) && (j === 0 || j === W - 1) && i > 0 && i < rows.length - 1) V(glow, x, L + 1.85, z, 0.55, 0.5, 0.55, new THREE.Color(...th.lamp));
        }
        if (t === T.BOOST) boostCells.push([x, L, z]);
        if (t === T.JUMP) jumpCells.push([x, L, z]);
      }
    }

    // 옆쪽 떠 있는 섬
    const island = (cx, cy, cz, n) => {
      for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
        if ((a === 0 || a === n - 1) && (b === 0 || b === n - 1)) continue;
        const x = cx + (a - n / 2 + 0.5) * C, z = cz + (b - n / 2 + 0.5) * C;
        V(std, x, cy - 0.5, z, C, 1, C, col(((a + b) & 1) ? th.top : th.top2));
        const edge = Math.min(a, b, n - 1 - a, n - 1 - b);
        const d = 1.5 + edge * 1.8 + rnd() * 1.5;
        V(std, x, cy - 1 - d / 2, z, C, d, C, col(rnd() < 0.5 ? th.dirt : th.dirt2, 0.06));
      }
      const props = 1 + Math.floor(rnd() * Math.min(3, n - 1));
      for (let k = 0; k < props; k++) {
        const px = cx + (rnd() - 0.5) * (n - 1.5) * C, pz = cz + (rnd() - 0.5) * (n - 1.5) * C;
        this.prop(V, std, glow, px, cy, pz, col);
      }
    };
    for (let z = -10; z < this.length + 20; z += 14 + rnd() * 8) {
      for (const side of [-1, 1]) {
        if (rnd() < 0.3) continue;
        const n = 2 + Math.floor(rnd() * 3);
        const lvl = this.levelAt(Math.max(0, Math.min(this.length - 1, z)));
        island(side * (HALFW + 7 + rnd() * 16 + n), lvl - 1 - rnd() * 7, z + rnd() * 6, n);
      }
    }
    // 구름 (구멍 아래로 보임)
    const cy = this.minLevel - 24;
    for (let k = 0; k < 150; k++) {
      const x = (rnd() - 0.5) * 190, z = -50 + rnd() * (this.length + 100);
      const sx = 5 + rnd() * 12, sz = 4 + rnd() * 9;
      V(cloud, x, cy + rnd() * 4, z, sx, 1.6 + rnd() * 1.4, sz, col(th.cloud, 0.04));
      if (rnd() < 0.5) V(cloud, x + (rnd() - 0.5) * sx * 0.5, cy + 2.2 + rnd() * 2, z + (rnd() - 0.5) * sz * 0.4, sx * 0.55, 1.6, sz * 0.6, col(th.cloud, 0.04));
    }

    const box = new THREE.BoxGeometry(1, 1, 1);
    this.box = box;
    const inst = (list, mat, cast = true, recv = true) => {
      if (!list.length) return null;
      const m = new THREE.InstancedMesh(box, mat, list.length);
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
      list.forEach((v, k) => { m4.compose(p.set(v[0], v[1], v[2]), q, s.set(v[3], v[4], v[5])); m.setMatrixAt(k, m4); m.setColorAt(k, v[6]); });
      m.castShadow = cast; m.receiveShadow = recv;
      g.add(m);
      return m;
    };
    inst(std, new THREE.MeshStandardMaterial({ roughness: 0.82, metalness: 0 }));
    inst(ice, new THREE.MeshPhysicalMaterial({ roughness: 0.08, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.05, ior: 1.3 }));
    inst(glow, new THREE.MeshBasicMaterial({ toneMapped: false }), false, false);
    this.clouds = inst(cloud, new THREE.MeshStandardMaterial({ roughness: 1, emissive: new THREE.Color(th.cloud).multiplyScalar(0.35) }), false, false);

    // 부스트 / 점프 패드 무늬
    const arrowTex = canvasTex(64, 64, (c, w, h) => {
      c.clearRect(0, 0, w, h);
      c.strokeStyle = '#fff'; c.lineWidth = 9; c.lineCap = 'round'; c.lineJoin = 'round';
      for (const y of [14, 42]) { c.beginPath(); c.moveTo(12, y); c.lineTo(32, y + 14); c.lineTo(52, y); c.stroke(); }
    }, true);
    this.arrowTex = arrowTex;
    const padInst = (cells, color) => {
      if (!cells.length) return;
      const geo = new THREE.PlaneGeometry(C * 0.92, C * 0.92); geo.rotateX(-Math.PI / 2);
      const mat = new THREE.MeshBasicMaterial({ map: arrowTex, transparent: true, color, toneMapped: false, depthWrite: false });
      const m = new THREE.InstancedMesh(geo, mat, cells.length);
      const m4 = new THREE.Matrix4();
      cells.forEach(([x, L, z], k) => { m4.makeTranslation(x, L + 0.03, z); m.setMatrixAt(k, m4); });
      g.add(m);
    };
    padInst(boostCells, new THREE.Color(1.0, 5.5, 6.5));
    padInst(jumpCells, new THREE.Color(7.0, 4.0, 0.8));

    // 경사로
    for (const r of this.ramps) {
      const tex = canvasTex(128, 128, (c, w, h) => {
        c.fillStyle = hexCss(th.ramp); c.fillRect(0, 0, w, h);
        c.fillStyle = 'rgba(0,0,0,.10)';
        for (let k = 0; k < 4; k++) c.fillRect(0, k * 32, w, 16);
        c.strokeStyle = 'rgba(255,255,255,.75)'; c.lineWidth = 10; c.lineCap = 'round';
        c.beginPath(); c.moveTo(34, 40); c.lineTo(64, 80); c.lineTo(94, 40); c.stroke();
      }, true);
      tex.repeat.set(W / 2, r.len / 4);
      const m = new THREE.Mesh(new THREE.BoxGeometry(HALFW * 2, 1, r.len + 0.1), [
        new THREE.MeshStandardMaterial({ color: th.dirt2, roughness: 0.9 }), new THREE.MeshStandardMaterial({ color: th.dirt2, roughness: 0.9 }),
        new THREE.MeshStandardMaterial({ map: tex, roughness: 0.75 }), new THREE.MeshStandardMaterial({ color: th.dirt, roughness: 0.9 }),
        new THREE.MeshStandardMaterial({ color: th.dirt, roughness: 0.9 }), new THREE.MeshStandardMaterial({ color: th.dirt, roughness: 0.9 }),
      ]);
      m.position.set(0, r.cy, r.cz); m.rotation.x = r.a;
      m.castShadow = true; m.receiveShadow = true;
      g.add(m);
    }

    // 출발 자리
    const padTex = canvasTex(64, 64, (c, w, h) => { c.strokeStyle = '#fff'; c.lineWidth = 6; c.strokeRect(5, 5, w - 10, h - 10); c.fillStyle = 'rgba(255,255,255,.18)'; c.fillRect(5, 5, w - 10, h - 10); });
    for (const s of this.starts) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 3.4), new THREE.MeshBasicMaterial({ map: padTex, transparent: true, depthWrite: false, color: new THREE.Color(1.3, 1.3, 1.3), toneMapped: false }));
      m.rotation.x = -Math.PI / 2; m.position.set(s.x, this.levelAt(s.z) + 0.03, s.z);
      g.add(m);
    }

    // 출발 문
    {
      const gL = this.levelAt(this.gateZ);
      const tex = canvasTex(256, 32, (c, w, h) => { for (let k = 0; k < 16; k++) { c.fillStyle = k % 2 ? '#ffffff' : '#ff3d55'; c.fillRect(k * 16, 0, 16, h); } }, true);
      tex.repeat.set(2, 1);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(HALFW * 2 - 2, 0.7, 0.6), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5 }));
      bar.position.set(0, gL + 1.2, this.gateZ); bar.castShadow = true;
      bar.userData.baseY = bar.position.y;
      g.add(bar);
      this.gate = bar;
    }

    // 결승선 아치
    {
      const fz = this.finishZ, L = this.levelAt(fz);
      const pillarMat = new THREE.MeshStandardMaterial({ color: 0x2b2d3c, roughness: 0.6 });
      for (const sx of [-1, 1]) {
        const p = new THREE.Mesh(new THREE.BoxGeometry(1.6, 7, 1.6), pillarMat);
        p.position.set(sx * (HALFW - 1), L + 3.5, fz); p.castShadow = true; g.add(p);
        const lamp = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.1, 1.1), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 3.2, 1.1), toneMapped: false }));
        lamp.position.set(sx * (HALFW - 1), L + 7.5, fz); g.add(lamp);
        this.anim.push((t) => { lamp.rotation.y = t * 2; lamp.rotation.x = t * 1.3; });
      }
      const ftex = canvasTex(512, 96, (c, w, h) => {
        for (let k = 0; k < 32; k++) for (let r = 0; r < 2; r++) { c.fillStyle = (k + r) % 2 ? '#111' : '#fff'; c.fillRect(k * 16, r * 8, 16, 8); c.fillRect(k * 16, h - 16 + r * 8, 16, 8); }
        c.fillStyle = '#ffd23f'; c.fillRect(0, 16, w, h - 32);
        c.fillStyle = '#1d1f2b'; c.font = 'bold 54px "Black Han Sans", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText('🏁 FINISH 🏁', w / 2, h / 2 + 2);
      });
      const banner = new THREE.Mesh(new THREE.BoxGeometry(HALFW * 2 - 1, 2.2, 0.5), [
        pillarMat, pillarMat, pillarMat, pillarMat,
        new THREE.MeshBasicMaterial({ map: ftex, color: new THREE.Color(1.25, 1.25, 1.25), toneMapped: false }), pillarMat,
      ]);
      banner.position.set(0, L + 6.4, fz); banner.rotation.x = -0.7; banner.castShadow = true;
      g.add(banner);
    }

    // 빙글 막대
    const stripeTex = canvasTex(128, 16, (c, w, h) => { for (let k = 0; k < 8; k++) { c.fillStyle = k % 2 ? '#ffffff' : '#ff3d55'; c.fillRect(k * 16, 0, 16, h); } }, true);
    this.stripeTex = stripeTex;
    for (const s of this.spinners) {
      const grp = new THREE.Group(); grp.position.set(s.x, s.level, s.z);
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.95, 2.4, 16), new THREE.MeshStandardMaterial({ color: 0x353849, roughness: 0.4, metalness: 0.5 }));
      pillar.position.y = 1.2; pillar.castShadow = true; grp.add(pillar);
      const spin = new THREE.Group(); grp.add(spin);
      const tex = stripeTex.clone(); tex.needsUpdate = true; tex.repeat.set(s.half / 2, 1);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(s.half * 2, 0.84, 0.76), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.35, metalness: 0.1 }));
      arm.position.y = 0.55; arm.castShadow = true; spin.add(arm);
      const capMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(...th.lamp).multiplyScalar(0.85), toneMapped: false });
      for (const sx of [-1, 1]) { const cap = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.0, 0.95), capMat); cap.position.set(sx * s.half, 0.55, 0); spin.add(cap); }
      const top = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.3, 12), capMat); top.position.y = 2.5; grp.add(top);
      g.add(grp);
      s.vis = spin;
    }

    // 밀어내기 블록
    const faceTex = canvasTex(128, 128, (c, w, h) => {
      c.fillStyle = '#4b4f66'; c.fillRect(0, 0, w, h);
      c.fillStyle = '#ffd23f'; for (let k = -2; k < 8; k++) { c.beginPath(); c.moveTo(k * 24, 0); c.lineTo(k * 24 + 12, 0); c.lineTo(k * 24 - 8, 20); c.lineTo(k * 24 - 20, 20); c.fill(); }
      c.fillStyle = '#ff3d55'; c.fillRect(26, 48, 26, 18); c.fillRect(76, 48, 26, 18);
      c.fillStyle = '#1d1f2b'; c.fillRect(22, 40, 34, 6); c.fillRect(72, 40, 34, 6); c.fillRect(40, 88, 48, 10);
    });
    const pMat = new THREE.MeshStandardMaterial({ color: 0x4b4f66, roughness: 0.7 });
    for (const p of this.pushers) {
      const tex = faceTex;
      const m = new THREE.Mesh(new THREE.BoxGeometry(p.hx * 2, 1.8, p.hz * 2), [pMat, pMat, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 }), pMat, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 }), pMat]);
      m.castShadow = true; m.receiveShadow = true;
      m.position.set(p.x, p.y, p.z);
      g.add(m);
      p.vis = m;
    }

    // 범퍼
    for (const b of this.bumpers) {
      const grp = new THREE.Group(); grp.position.set(b.x, b.level, b.z);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(b.r, b.r * 1.12, 1.6, 20), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3, metalness: 0.2 }));
      base.position.y = 0.8; base.castShadow = true; grp.add(base);
      const ringMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(th.accent).multiplyScalar(3.2), toneMapped: false });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(b.r * 0.78, 0.16, 8, 24), ringMat);
      ring.rotation.x = -Math.PI / 2; ring.position.y = 1.62; grp.add(ring);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(b.r * 0.55, b.r * 0.55, 0.2, 16), ringMat);
      cap.position.y = 1.65; grp.add(cap);
      g.add(grp);
      b.vis = grp; b.mat = ringMat; b.base = new THREE.Color(th.accent).multiplyScalar(3.2);
    }

    // 구역 표지판 (바닥 글씨)
    for (const s of this.signs) {
      if (s.z < 10) continue;
      const tex = canvasTex(512, 96, (c, w, h) => {
        c.font = 'bold 60px "Black Han Sans", "Jua", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.lineWidth = 12; c.strokeStyle = 'rgba(29,31,43,.55)'; c.strokeText(s.text, w / 2, h / 2);
        c.fillStyle = 'rgba(255,255,255,.92)'; c.fillText(s.text, w / 2, h / 2);
      });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(13, 2.45), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
      m.rotation.x = -Math.PI / 2;
      m.position.set(0, this.levelAt(s.z - 1) + 0.04, s.z - 1);
      g.add(m);
    }
  }

  prop(V, std, glow, x, y, z, col) {
    const th = this.theme, rnd = this.rng;
    if (th.prop === 'tree') {
      V(std, x, y + 1, z, 0.7, 2, 0.7, col(0x8a5a32));
      V(std, x, y + 2.6, z, 2.4, 1.8, 2.4, col(0x4fae3c, 0.08));
      V(std, x + 0.3, y + 3.7, z - 0.2, 1.5, 1.2, 1.5, col(0x63c24a, 0.08));
      if (rnd() < 0.5) V(glow, x + 1.3, y + 0.3, z + 0.8, 0.4, 0.4, 0.4, new THREE.Color(6.5, 3, 4.5));
    } else if (th.prop === 'cactus') {
      const h = 2 + rnd() * 2;
      V(std, x, y + h / 2, z, 0.9, h, 0.9, col(0x4f9a4a, 0.06));
      V(std, x + 0.8, y + h * 0.55, z, 0.7, 0.6, 0.6, col(0x4f9a4a, 0.06));
      V(std, x + 1.0, y + h * 0.55 + 0.6, z, 0.55, 1.0, 0.55, col(0x56a650, 0.06));
      V(glow, x, y + h + 0.25, z, 0.45, 0.4, 0.45, new THREE.Color(7, 2.5, 4));
    } else {
      V(std, x, y + 0.6, z, 0.6, 1.2, 0.6, col(0x6b4a33));
      V(std, x, y + 1.6, z, 2.4, 1.0, 2.4, col(0x2f7a55, 0.06));
      V(std, x, y + 2.5, z, 1.7, 0.9, 1.7, col(0x358a5f, 0.06));
      V(std, x, y + 3.3, z, 1.0, 0.8, 1.0, col(0x3c9668, 0.06));
      V(std, x, y + 3.85, z, 0.9, 0.3, 0.9, col(0xffffff));
      if (rnd() < 0.5) V(glow, x - 1.2, y + 0.3, z + 0.6, 0.5, 0.6, 0.5, new THREE.Color(2.5, 5.5, 7.5));
    }
  }

  // 매 프레임 그림 갱신
  sync(dt) {
    const t = this.time;
    for (const s of this.spinners) s.vis.rotation.y = s.angle;
    for (const p of this.pushers) p.vis.position.x = p.x;
    for (const b of this.bumpers) {
      if (b.flash > 0) { b.flash = Math.max(0, b.flash - dt * 4); }
      const k = 0.55 + b.flash * 1.6;
      b.mat.color.copy(b.base).multiplyScalar(k);
      b.vis.scale.set(1 + b.flash * 0.25, 1 - b.flash * 0.15, 1 + b.flash * 0.25);
    }
    if (this.arrowTex) this.arrowTex.offset.y = (t * 1.6) % 1;
    if (this.clouds) this.clouds.position.x = Math.sin(t * 0.03) * 8;
    for (const f of this.anim) f(t);
    const gt = this.gate;
    if (gt && gt.userData.open) {
      gt.userData.open += dt;
      const k = Math.min(1, gt.userData.open / 0.5);
      gt.position.y = gt.userData.baseY - k * 2.6;
      if (k >= 1) gt.visible = false;
    }
  }

  dispose() {
    this.scene.remove(this.group);
    this.group.traverse((o) => {
      if (o.geometry && o.geometry !== this.box) o.geometry.dispose();
      const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      for (const m of mats) { if (m.map) m.map.dispose(); m.dispose(); }
    });
    this.box && this.box.dispose();
  }
}
