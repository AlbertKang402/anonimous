// CPU: 결승선 거리 지도(flow)를 따라 내려가고, 움직이는 장애물은 기다렸다 지나감
import { T, C, W } from './course.js';

export function makeBrain(skill) {
  return { t: Math.random() * 0.1, dx: 0, dz: 1, thr: 1, skill, aggro: 0.25 + Math.random() * 0.5, stuckT: 0, wait: 0, lane: (Math.random() - 0.5) * 0.8 };
}

const cellX = (j) => (j - W / 2 + 0.5) * C;
const cellZ = (i) => i * C + C / 2;

// 거리 지도를 따라 steps 칸 앞의 목표 지점
function pathTarget(c, x, z, steps) {
  const D = c.flow, n = c.rows.length;
  let i = Math.floor(z / C), j = Math.floor(x / C + W / 2);
  const val = (a, b) => (a < 0 || a >= n || b < 0 || b >= W ? Infinity : D[a * W + b]);
  if (val(i, j) === Infinity) {
    // 길 밖이면 가장 가까운 길 칸으로
    let best = null, bd = 1e9;
    for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) {
      const v = val(i + a, j + b);
      if (v === Infinity) continue;
      const d = Math.hypot(a, b) * 3 + v * 0.05;
      if (d < bd) { bd = d; best = [i + a, j + b]; }
    }
    if (!best) return null;
    [i, j] = best;
    return { x: cellX(j), z: cellZ(i), urgent: true };
  }
  let sx = 0, sz = 0, cnt = 0;
  for (let s = 0; s < steps; s++) {
    let bi = -1, bj = -1, bv = val(i, j);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      if (!a && !b) continue;
      const v = val(i + a, j + b);
      if (a && b && (val(i + a, j) === Infinity || val(i, j + b) === Infinity)) continue;
      if (v < bv - 1e-4) { bv = v; bi = i + a; bj = j + b; }
    }
    if (bi < 0) break;
    i = bi; j = bj;
    if (s >= 1) { sx += cellX(j); sz += cellZ(i); cnt++; }
  }
  if (!cnt) return { x: cellX(j), z: cellZ(i) + 1.5 };
  return { x: sx / cnt, z: sz / cnt };
}

export function aiThink(ball, game, dt) {
  const br = ball.brain;
  br.t -= dt;
  if (br.t > 0) { ball.dir.x = br.dx * br.thr; ball.dir.z = br.dz * br.thr; return; }
  const think = 0.05 + (1 - br.skill) * 0.1;
  br.t = think;

  const c = game.course, p = ball.pos, v = ball.vel, r = ball.def.r;
  const sp = Math.hypot(v.x, v.z);
  const tg = pathTarget(c, p.x, p.z, 4);
  let dx = 0, dz = 1, thr = 1;
  if (tg) {
    dx = tg.x + br.lane * (tg.urgent ? 0 : 1) - p.x; dz = tg.z - p.z;
    const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
  }
  // 좁은 길(구멍 근처)에선 천천히
  let edge = false;
  for (const [ax, az] of [[1.6, 0], [-1.6, 0], [0, 2.2], [1.2, 1.6], [-1.2, 1.6]]) if (c.typeAt(p.x + ax, p.z + az) === T.VOID) { edge = true; break; }
  if (edge) thr = 0.55 + br.skill * 0.2;
  const onIce = c.typeAt(p.x, p.z) === T.ICE;
  if (onIce) thr = Math.min(thr, edge ? 0.45 : 0.62);

  // 움직이는 장애물: 앞길에 위험하면 잠깐 기다림 (오래 기다리면 그냥 감)
  let pathHaz = 0;
  for (let k = 1; k <= 6; k++) pathHaz += c.hazard(p.x + dx * k * 0.9, p.z + dz * k * 0.9, r, (k * 0.9) / Math.max(5, sp)) / k;
  const hereHaz = c.hazard(p.x, p.z, r, 0.35);
  if (pathHaz > 0.25 && hereHaz === 0 && br.wait < 1.6 + br.skill) { thr = 0; br.wait += think; }
  else if (pathHaz === 0) br.wait = 0;

  // 지금 속도로 구멍에 빠질 것 같으면 반대로 브레이크
  const look = (0.28 + sp * 0.012) * (onIce ? 1.8 : 1);
  if (sp > 2.5 && ball.grounded && c.typeAt(p.x + v.x * look, p.z + v.z * look) === T.VOID) {
    dx = dx * 0.6 - v.x / sp; dz = dz * 0.6 - v.z / sp; thr = 1;
  }
  // 실력만큼 흔들림
  const jit = (Math.random() - 0.5) * (1 - br.skill) * 0.5;
  const cs = Math.cos(jit), sn = Math.sin(jit);
  [dx, dz] = [dx * cs - dz * sn, dx * sn + dz * cs];
  const l = Math.hypot(dx, dz) || 1;
  br.dx = dx / l; br.dz = dz / l; br.thr = thr;

  // 공격: 구멍 가까이 있는 상대를 대시로 밀기
  if (ball.dashReady && game.canDash() && ball.grounded) {
    for (const o of game.balls) {
      if (o === ball || !o.racing) continue;
      const ddx = o.pos.x - p.x, ddz = o.pos.z - p.z, dist = Math.hypot(ddx, ddz);
      if (dist > 6.5 || dist < 0.5) continue;
      const nx = ddx / dist, nz = ddz / dist;
      const voidBehind = c.typeAt(o.pos.x + nx * 3, o.pos.z + nz * 3) === T.VOID || c.typeAt(o.pos.x + nx * 5, o.pos.z + nz * 5) === T.VOID;
      let safeMe = true;
      for (let k = 1; k <= 7; k++) if (c.typeAt(p.x + nx * k, p.z + nz * k) === T.VOID && k * 1 < dist + 2.5) { safeMe = false; break; }
      if (voidBehind && safeMe && Math.random() < br.aggro * br.skill * 0.4) {
        br.dx = nx; br.dz = nz; br.thr = 1; ball.wantDash = true; br.t = 0.3;
        break;
      }
    }
    // 앞이 시원하게 뚫려 있으면 가끔 대시
    if (!ball.wantDash && !edge && pathHaz === 0 && br.dz > 0.9 && Math.random() < 0.045 * br.skill) {
      let clear = true;
      for (let k = 2; k <= 12; k += 2) { const t = c.typeAt(p.x + br.dx * k, p.z + br.dz * k); if (t === T.VOID || t === T.WALL) { clear = false; break; } }
      if (clear) ball.wantDash = true;
    }
  }

  // 끼었을 때
  if (sp < 1.0 && br.thr > 0) br.stuckT += think; else br.stuckT = 0;
  if (br.stuckT > 1.6) { br.stuckT = 0; br.lane = (Math.random() - 0.5) * 1.6; br.t = 0.3; }

  ball.dir.x = br.dx * br.thr; ball.dir.z = br.dz * br.thr;
}
