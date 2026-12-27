// anonimous — 메인 (렌더러, 게임 흐름, 화면)
import * as THREE from 'three';
import RAPIER from 'rapier';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Course, THEMES, COURSE_ORDER, T, isGround } from './course.js';
import { Ball, BALLS, paintBall } from './balls.js';
import { aiThink, makeBrain } from './ai.js';
import { FX } from './fx.js';
import { Input } from './input.js';
import { initAudio, sfx as rawSfx, setMuted, isMuted, makeRoll, setRoll, stopRolls, startMusic, setMusicMode } from './audio.js';

const $ = (id) => document.getElementById(id);
const STEP = 1 / 60, ROUND_TIME = 60, POINTS = 10, INTRO = 2.6;
const HUMAN_NAMES = ['우주', '아빠'];
const CPU_NAMES = ['띠리', '뚜루', '삐약'];
const STORE = 'anonimous.v1';

// ---------------- 상태 ----------------
const G = {
  ui: 'loading', paused: false, attract: true, mode: 'solo', courseKey: 'meadow',
  picks: [null, null], cpuPicks: [], lineup: null,
  world: null, eq: null, course: null, balls: [], byHandle: new Map(),
  state: 'none', finishOrder: [], outOrder: [], timeLeft: ROUND_TIME, raceT: 0, countT: 0, lastCount: 0, introT: 0, endT: 0, lastSec: -1,
  acc: 0, hitstop: 0, slowT: 0, shake: 0, scores: [0, 0], winner: null, rolls: [], boostFx: 0,
  total: loadTotal(), attractIdx: 0,
};
G.canDash = () => G.state === 'race' || G.state === 'end';
window.__G = G;


function loadTotal() { try { return JSON.parse(localStorage.getItem(STORE)) || { pts: [0, 0], wins: [0, 0] }; } catch (_) { return { pts: [0, 0], wins: [0, 0] }; } }
function saveTotal() { try { localStorage.setItem(STORE, JSON.stringify(G.total)); } catch (_) {} }

const sfx = (n, o) => { if (!G.attract || ['click', 'move', 'pick', 'cpu'].includes(n)) rawSfx(n, o); };

// 받침 있는지 보고 조사 붙이기
const batchim = (s) => { const c = s.charCodeAt(s.length - 1); return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 !== 0; };
const ga = (s) => s + (batchim(s) ? '이' : '가');
const reul = (s) => s + (batchim(s) ? '을' : '를');

// ---------------- 렌더러 ----------------
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
renderer.setSize(innerWidth, innerHeight, false);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;

const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.5;
const hemi = new THREE.HemisphereLight(0xd8f0ff, 0x6b8f4c, 1.05);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff0d2, 2.5);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -36, right: 36, top: 36, bottom: -36, near: 1, far: 160 });
sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.04;
scene.add(sun); scene.add(sun.target);

const camera = new THREE.PerspectiveCamera(46, innerWidth / innerHeight, 0.5, 700);
const camT = new THREE.Vector3(0, 0, 10), camShakeV = new THREE.Vector3();
let camH = 30;

const composer = new EffectComposer(renderer);
composer.setPixelRatio(renderer.getPixelRatio());
composer.setSize(innerWidth, innerHeight);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.75, 0.5, 2.6);
composer.addPass(bloom);
composer.addPass(new OutputPass());
window.__R = { renderer, bloom, sun, hemi, scene, composer, get camera() { return camera; } };

addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight, false);
  composer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
});

const fx = new FX(scene);
const input = new Input();

const BALL_IMG = BALLS.map((d) => paintBall(d, 128, 64).toDataURL());
const ballBg = (i) => `url(${BALL_IMG[i]})`;

// 공에게 넘겨줄 연결 고리
const ctx = {
  scene, R: RAPIER,
  get world() { return G.world; },
  get course() { return G.course; },
  canDash: () => G.canDash(),
  emit: (type, b, data) => onBallEvent(type, b, data),
};

function applyTheme(th) {
  scene.background = new THREE.Color(th.sky);
  scene.fog = new THREE.Fog(th.fog, 70, 190);
  hemi.color.set(th.hemiSky); hemi.groundColor.set(th.hemiGround); hemi.intensity = th.hemiI;
  sun.color.set(th.sun); sun.intensity = th.sunI;
  renderer.toneMappingExposure = th.exposure;
  document.body.style.background = '#' + th.sky.toString(16).padStart(6, '0');
}

// ---------------- 라운드 ----------------
function clearRound() {
  for (const b of G.balls) b.dispose();
  G.balls = []; G.byHandle.clear();
  if (G.course) { G.course.dispose(); G.course = null; }
  if (G.eq) { G.eq.free(); G.eq = null; }
  if (G.world) { G.world.free(); G.world = null; }
  fx.clear(); stopRolls(); G.rolls = [];
  $('pops').innerHTML = '';
  pops.length = 0;
}

const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

function cpuEntry(k, di, skill) {
  return { def: BALLS[di], human: false, name: `CPU ${CPU_NAMES[k]}`, label: `CPU ${CPU_NAMES[k]}`, skill };
}
function makeLineup() {
  const n = G.mode === 'duo' ? 2 : 1;
  const hs = [];
  for (let h = 0; h < n; h++) hs.push({ def: BALLS[G.picks[h]], human: true, pidx: h, name: HUMAN_NAMES[h], label: `${h + 1}P ${HUMAN_NAMES[h]}` });
  const cs = G.cpuPicks.slice(0, 4 - n).map((di, k) => cpuEntry(k, di, 0.74 + Math.random() * 0.2));
  return n === 2 ? [cs[0], hs[0], hs[1], cs[1]] : [cs[0], hs[0], cs[1], cs[2]];
}
function rollCpuPicks() {
  const n = G.mode === 'duo' ? 2 : 1;
  const used = new Set(G.picks.slice(0, n));
  G.cpuPicks = shuffle([0, 1, 2, 3, 4].filter((i) => !used.has(i))).slice(0, 4 - n);
}

function buildRound(courseKey, lineup, attract) {
  clearRound();
  G.attract = attract; G.courseKey = courseKey; G.lineup = lineup;
  G.world = new RAPIER.World({ x: 0, y: -30, z: 0 });
  G.world.timestep = STEP;
  G.eq = new RAPIER.EventQueue(true);
  G.course = new Course(scene, RAPIER, G.world, courseKey);
  applyTheme(G.course.theme);
  fx.floorAt = (x, z) => { const t = G.course.typeAt(x, z); return isGround(t) || t === T.WALL ? G.course.levelAt(z) : -99; };
  G.balls = lineup.map((l, i) => {
    const b = new Ball(ctx, l.def, i, l);
    const s = G.course.starts[i];
    b.spawn(s.x, s.z, G.course.levelAt(s.z));
    if (!l.human) b.brain = makeBrain(l.skill ?? 0.8);
    G.byHandle.set(b.col.handle, b);
    return b;
  });
  G.finishOrder = []; G.outOrder = []; G.timeLeft = ROUND_TIME; G.raceT = 0; G.winner = null; G.endT = 0; G.lastSec = -1; G.lastCount = 0;
  G.hitstop = 0; G.slowT = 0; G.shake = 0; G.acc = 0;
  G.rolls = G.balls.map((b) => (b.human ? makeRoll() : null));
  input.clear();
  if (attract) { G.state = 'countdown'; G.countT = 1.2; snapCamera(); }
  else {
    G.state = 'intro'; G.introT = INTRO;
    buildHud();
    const th = G.course.theme;
    banner(`${th.emoji} ${th.name}`, '', '결승선은 아래쪽! ⬇');
    snapCamera(true);
    startMusic('race'); setMusicMode('race');
  }
}

function startAttract() {
  const key = COURSE_ORDER[G.attractIdx++ % COURSE_ORDER.length];
  const ids = shuffle([0, 1, 2, 3, 4]).slice(0, 4);
  buildRound(key, ids.map((di, k) => ({ ...cpuEntry(k % 3, di, 0.8 + Math.random() * 0.15), label: BALLS[di].name })), true);
}

function startGame() {
  setUI('game');
  buildRound(G.courseKey, makeLineup(), false);
}
function restartRound() {
  G.paused = false;
  setUI('game');
  buildRound(G.courseKey, makeLineup(), false);
}

function startCountdown() { G.state = 'countdown'; G.countT = 3; G.lastCount = 0; }
function go() {
  G.state = 'race';
  G.course.openGate();
  input.clear();
  if (!G.attract) { showCount('GO!', true); sfx('go'); shake(0.25); }
}

function timeUp() {
  const surv = [];
  for (const b of G.balls) if (b.racing) { b.state = 'survived'; surv.push(b); }
  G.state = 'end'; G.endT = 2.2;
  if (!G.attract) {
    const hs = surv.filter((b) => b.human);
    if (hs.length) { banner('⏱ 시간 끝!', 'gold', `${hs.map((b) => b.name).join(' · ')} 60초 버티기 성공!`); sfx('clear'); }
    else banner('⏱ 시간 끝!', '');
  }
}

function checkEnd(dt) {
  if (G.state === 'race') {
    const who = G.attract ? G.balls : G.balls.filter((b) => b.human);
    if (who.every((b) => !b.racing)) { G.state = 'end'; G.endT = G.attract ? 1.6 : 2.0; }
  }
  if (G.state === 'end') {
    G.endT -= dt;
    if (G.endT <= 0) {
      G.state = 'over';
      if (G.attract) startAttract(); else showResult();
    }
  }
}

// ---------------- 한 걸음 ----------------
function tick(dt) {
  if (!G.world || G.paused) return;
  const st = G.state;
  if (st === 'intro') { G.introT -= dt; if (G.introT <= 0) startCountdown(); }
  else if (st === 'countdown') {
    G.countT -= dt;
    const n = Math.ceil(G.countT);
    if (n !== G.lastCount && n > 0) { G.lastCount = n; if (!G.attract) { showCount(n); sfx('count'); } }
    if (G.countT <= 0) go();
  } else if (st === 'race') {
    G.raceT += dt;
    G.timeLeft = Math.max(0, ROUND_TIME - G.raceT);
    if (!G.attract) {
      const s = Math.ceil(G.timeLeft);
      if (s !== G.lastSec) { G.lastSec = s; if (s <= 10 && s > 0) sfx('tick'); if (s === 10) setMusicMode('hurry'); }
    }
    if (G.timeLeft <= 0) timeUp();
  }

  const merge = G.mode === 'solo';
  const canMove = st === 'countdown' || st === 'race' || st === 'end';
  for (const b of G.balls) {
    if (!b.racing) continue;
    if (!canMove) { b.dir.x = b.dir.z = 0; continue; }
    if (b.human) {
      const d = input.dir(b.pidx, merge); b.dir.x = d.x; b.dir.z = d.z;
      if (input.takeDash(b.pidx, merge)) b.wantDash = true;
    } else if (st === 'race' || st === 'end') aiThink(b, G, dt);
    else { b.dir.x = 0; b.dir.z = 0; }
  }
  for (const b of G.balls) b.preStep(dt);
  G.course.update(dt);
  G.world.step(G.eq);
  G.eq.drainCollisionEvents(onCollision);
  for (const b of G.balls) b.postStep(dt);
  if (G.state === 'race' || G.state === 'end') checkEnd(dt);
}

// ---------------- 충돌 ----------------
const tmpN = new THREE.Vector3();
function onCollision(h1, h2, started) {
  if (!started) return;
  const a = G.byHandle.get(h1), b = G.byHandle.get(h2);
  if (a && b) return ballHit(a, b);
  const ball = a || b;
  if (!ball) return;
  const info = G.course.kind.get(a ? h2 : h1);
  if (info) objHit(ball, info);
}

function ballHit(a, b) {
  let nx = b.pos.x - a.pos.x, nz = b.pos.z - a.pos.z, l = Math.hypot(nx, nz);
  if (l < 1e-3) { nx = 1; nz = 0; l = 1; }
  nx /= l; nz /= l;
  const rel = (a.pv.x - b.pv.x) * nx + (a.pv.z - b.pv.z) * nz;
  if (rel < 1.5) return;
  const ma = a.def.mass, mb = b.def.mass;
  const ka = a.def.kb * (a.dashT > 0 ? 1.7 : 1), kb = b.def.kb * (b.dashT > 0 ? 1.7 : 1);
  const dvB = Math.min(24, rel * 0.8 * ((2 * ma) / (ma + mb)) * ka);
  const dvA = Math.min(20, rel * 0.8 * ((2 * mb) / (ma + mb)) * kb) * 0.6;
  b.addVel(nx * dvB, Math.min(4.5, dvB * 0.22), nz * dvB);
  a.addVel(-nx * dvA, Math.min(3, dvA * 0.15), -nz * dvA);
  b.lastHit = { by: a, t: G.raceT };
  if (dvA > 3) a.lastHit = { by: b, t: G.raceT };
  const k = Math.min(1, rel / 14);
  a.squash = Math.max(a.squash, k); b.squash = Math.max(b.squash, k);
  a.flash = b.flash = 0.7;
  const cx = (a.pos.x * b.def.r + b.pos.x * a.def.r) / (a.def.r + b.def.r), cz = (a.pos.z * b.def.r + b.pos.z * a.def.r) / (a.def.r + b.def.r), cy = (a.pos.y + b.pos.y) / 2;
  fx.burst(cx, cy, cz, a.def.color, 8 + k * 14, 6 + k * 8);
  fx.burst(cx, cy, cz, b.def.color, 8 + k * 14, 6 + k * 8);
  fx.burst(cx, cy, cz, 0xffffff, 6 + k * 8, 10, true);
  if (rel > 6) fx.ring(cx, cy - 0.6, cz, 0xffffff, 3 + k * 5, 0.4);
  if (G.attract) return;
  const human = a.human || b.human;
  sfx('bump', { v: rel });
  if (a.def.id === 'boing' || b.def.id === 'boing') sfx('boing');
  if (rel > 8) G.hitstop = Math.max(G.hitstop, Math.min(0.09, rel * 0.0045));
  shake(Math.min(0.9, rel * (human ? 0.045 : 0.02)));
  popText(cx, cy + 1.5, cz, rel > 13 ? '쾅!' : rel > 7 ? '팡!' : '팅!', rel > 13 ? '#ffd23f' : '#fff', 0.8 + k * 0.7);
  if (human && rel > 14) flash(0.25);
}

function objHit(ball, info) {
  const v = ball.pv;
  switch (info.kind) {
    case 'bumper': {
      const bp = info.ref;
      let nx = ball.pos.x - bp.x, nz = ball.pos.z - bp.z; const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
      const vn = Math.min(0, v.x * nx + v.z * nz);
      ball.addVel(nx * (16 - vn * 0.4), 2.5, nz * (16 - vn * 0.4));
      bp.flash = 1; ball.squash = 0.8; ball.flash = 0.6;
      fx.burst(bp.x + nx * 1.1, bp.level + 1.2, bp.z + nz * 1.1, G.course.theme.accent, 16, 9);
      fx.ring(bp.x, bp.level + 0.1, bp.z, G.course.theme.accent, 4, 0.35);
      if (!G.attract) { sfx('bumper'); shake(ball.human ? 0.25 : 0.08); popText(ball.pos.x, ball.pos.y + 1.6, ball.pos.z, '뿅!', '#ff9be0', 0.9); }
      break;
    }
    case 'spinner': {
      const s = info.ref;
      const rx = ball.pos.x - s.x, rz = ball.pos.z - s.z;
      let tx = s.w * rz, tz = -s.w * rx; const tl = Math.hypot(tx, tz) || 1;
      const push = Math.min(13, tl * 0.5 + 4);
      ball.addVel((tx / tl) * push, 3.5, (tz / tl) * push);
      ball.squash = 0.9; ball.lastHit = null;
      fx.burst(ball.pos.x, ball.pos.y, ball.pos.z, 0xff3d55, 14, 8);
      if (!G.attract) { sfx('whack'); shake(ball.human ? 0.4 : 0.1); popText(ball.pos.x, ball.pos.y + 1.6, ball.pos.z, '휙!', '#ff6b7a', 1); if (ball.human) G.hitstop = 0.05; }
      break;
    }
    case 'pusher': {
      const p = info.ref;
      const sgn = Math.sign(p.vx) || Math.sign(ball.pos.x - p.x) || 1;
      ball.addVel(sgn * 2.5, 1.5, 0);
      ball.squash = 0.8; ball.lastHit = null;
      fx.burst(ball.pos.x, ball.pos.y, ball.pos.z, 0xffd23f, 12, 7);
      if (!G.attract) { sfx('whack'); shake(ball.human ? 0.35 : 0.1); popText(ball.pos.x, ball.pos.y + 1.6, ball.pos.z, '퍽!', '#ffd23f', 1); }
      break;
    }
    case 'wall': {
      const sp = Math.hypot(v.x, v.z);
      if (sp > 5) { sfx('wall', { v: sp }); fx.burst(ball.pos.x, ball.pos.y, ball.pos.z, 0xffffff, 5, 4, false); ball.squash = Math.max(ball.squash, Math.min(0.6, sp / 25)); }
      break;
    }
    case 'floor': {
      if (v.y < -7) {
        sfx('land', { v: -v.y });
        ball.squash = Math.min(1, -v.y / 16);
        for (let i = 0; i < 8; i++) fx.dust(ball.pos.x, ball.pos.y - ball.def.r, ball.pos.z, dustColor(), 0.5);
        if (ball.human) shake(Math.min(0.3, -v.y * 0.015));
      }
      break;
    }
  }
}
const dustColor = () => (G.course ? G.course.theme.top2 : 0xffffff);

// ---------------- 공 이벤트 ----------------
function onBallEvent(type, b, data) {
  switch (type) {
    case 'dash':
      for (let i = 0; i < 10; i++) fx.trail(b.pos.x - data.x * i * 0.3, b.pos.y, b.pos.z - data.z * i * 0.3, b.def.color, 0.45);
      fx.ring(b.pos.x, b.pos.y - b.def.r + 0.05, b.pos.z, b.def.color, 3, 0.3);
      if (!G.attract) { sfx('dash'); if (b.human) shake(0.12); }
      break;
    case 'boost':
      fx.burst(b.pos.x, b.pos.y, b.pos.z, 0x5ff0ff, 12, 6);
      if (!G.attract) { sfx('boost'); if (b.human) G.boostFx = 0.6; }
      break;
    case 'jump':
      fx.ring(b.pos.x, b.pos.y - b.def.r + 0.05, b.pos.z, 0xffb020, 4, 0.4);
      fx.burst(b.pos.x, b.pos.y, b.pos.z, 0xffb020, 12, 7);
      if (!G.attract) { sfx('jump'); if (b.human) popText(b.pos.x, b.pos.y + 1.8, b.pos.z, '점프!', '#ffb020', 1); }
      break;
    case 'roll':
      if (data.sp > 6) fx.dust(b.pos.x, b.pos.y - b.def.r, b.pos.z, dustColor(), 0.35 + Math.min(0.3, data.sp * 0.015));
      break;
    case 'finish': onFinish(b); break;
    case 'out': onOut(b); break;
    case 'removed': G.byHandle.delete(b.col.handle); break;
  }
}

function onFinish(b) {
  b.state = 'finished'; b.finishTime = G.raceT;
  G.finishOrder.push(b); b.place = G.finishOrder.length;
  fx.confetti(b.pos.x, b.pos.y + 1, b.pos.z, b.place === 1 ? 90 : 40);
  if (G.attract) return;
  if (b.place === 1) {
    G.winner = b; G.slowT = 0.9;
    if (b.human) {
      G.scores[b.pidx] += POINTS; G.total.pts[b.pidx] += POINTS; G.total.wins[b.pidx] += 1; saveTotal();
      banner(`🏆 ${b.name} 1등!`, 'gold', `+${POINTS}점`);
      popText(b.pos.x, b.pos.y + 2.2, b.pos.z, `+${POINTS}`, '#ffd23f', 1.6);
      sfx('score'); sfx('win'); flash(0.35); shake(0.4);
      const sc = document.querySelector(`#pc${b.pidx} .pc-score`);
      if (sc) { sc.classList.remove('pop'); void sc.offsetWidth; sc.classList.add('pop'); }
    } else {
      banner(`${ga(b.name)} 1등으로 도착!`, '');
      sfx('finish');
    }
  } else {
    if (b.human) { banner(`🏁 ${b.name} 도착!`, '', `${b.place}등 · 클리어!`); sfx('clear'); }
    else sfx('finish');
  }
}

function onOut(b) {
  b.state = 'out'; b.outT = 0;
  G.outOrder.push(b);
  fx.poof(b.pos.x, b.pos.y, b.pos.z, b.def.color);
  fx.burst(b.pos.x, b.pos.y, b.pos.z, b.def.color, 16, 6);
  if (G.attract) return;
  sfx('fall');
  const hit = b.lastHit && G.raceT - b.lastHit.t < 3 && b.lastHit.by !== b ? b.lastHit.by : null;
  if (hit) banner(`💥 ${b.name} 탈락!`, 'red', `${ga(hit.name)} ${reul(b.name)} 떨어뜨렸어요!`);
  else banner(`💥 ${b.name} 탈락!`, 'red', '구멍에 쏙!');
  if (b.human) { shake(0.5); flash(0.3, '#ff4d5e'); }
}

// ---------------- 카메라 ----------------
function focusBalls() {
  if (G.attract) {
    const r = G.balls.filter((b) => b.racing);
    const list = r.length ? r : G.balls.filter((b) => b.root.visible);
    if (!list.length) return [];
    return [list.reduce((m, b) => (b.pos.z > m.pos.z ? b : m))];
  }
  let list = G.balls.filter((b) => b.human && b.racing);
  if (!list.length) list = G.balls.filter((b) => b.human && b.root.visible && b.state !== 'out');
  if (!list.length) list = G.balls.filter((b) => b.racing);
  if (!list.length) list = G.balls.filter((b) => b.root.visible);
  return list;
}
function camGoal(out) {
  const c = G.course;
  if (G.state === 'intro') {
    const k = 1 - Math.max(0, G.introT) / INTRO;
    const e = k < 0.15 ? 0 : Math.min(1, (k - 0.15) / 0.75);
    const ee = e * e * (3 - 2 * e);
    const z = c.finishZ + (c.starts[0].z + 4 - c.finishZ) * ee;
    out.set(0, c.levelAt(z), z);
    return 34 - ee * 6;
  }
  const list = focusBalls();
  if (!list.length) { out.copy(camT); return camH; }
  let x = 0, y = 0, z = 0;
  for (const b of list) { x += b.pos.x; y += b.pos.y; z += b.pos.z; }
  x /= list.length; y /= list.length; z /= list.length;
  let spread = 0;
  for (const a of list) for (const b of list) spread = Math.max(spread, Math.hypot(a.pos.x - b.pos.x, (a.pos.z - b.pos.z) * 1.6));
  const lvl = c.levelAt(z);
  out.set(x * 0.55, Math.max(lvl, Math.min(y, lvl + 3)), z + 4.5);
  return Math.min(62, 27 + spread * 0.75) + (G.attract ? 4 : 0);
}
const goalV = new THREE.Vector3();
function snapCamera(intro) {
  if (!G.course) return;
  if (intro) { G.introT = INTRO; }
  camH = camGoal(goalV); camT.copy(goalV);
  placeCamera();
}
function updateCamera(dt) {
  if (!G.course) return;
  const h = camGoal(goalV);
  const k = 1 - Math.exp(-(G.state === 'intro' ? 6 : 3.2) * dt);
  camT.lerp(goalV, k);
  camH += (h - camH) * (1 - Math.exp(-2 * dt));
  G.shake = Math.max(0, G.shake - dt * 2.2);
  const s = G.shake * G.shake * 1.6;
  camShakeV.set((Math.random() - 0.5) * s, (Math.random() - 0.5) * s, (Math.random() - 0.5) * s);
  placeCamera();
}
function placeCamera() {
  camera.position.set(camT.x, camT.y + camH, camT.z + camH * 0.48).add(camShakeV);
  camera.lookAt(camT.x + camShakeV.x * 0.5, camT.y, camT.z);
  sun.position.set(camT.x + 22, camT.y + 55, camT.z + 6);
  sun.target.position.copy(camT);
  const sc = sun.shadow.camera, ext = Math.min(60, 22 + camH * 0.55);
  if (Math.abs(sc.right - ext) > 1) { sc.left = -ext; sc.right = ext; sc.top = ext; sc.bottom = -ext; sc.updateProjectionMatrix(); }
}
function shake(v) { G.shake = Math.min(1.2, Math.max(G.shake, v)); }

// ---------------- 연출 (DOM) ----------------
const pops = [];
const projV = new THREE.Vector3();
function popText(x, y, z, text, color = '#fff', scale = 1) {
  if (pops.length > 14) { pops[0].el.remove(); pops.shift(); }
  const el = document.createElement('div');
  el.className = 'popt'; el.textContent = text; el.style.color = color;
  $('pops').appendChild(el);
  pops.push({ el, x, y, z, t: 0, life: 0.85, scale });
}
function updatePops(dt) {
  for (let i = pops.length - 1; i >= 0; i--) {
    const p = pops[i];
    p.t += dt;
    if (p.t >= p.life) { p.el.remove(); pops.splice(i, 1); continue; }
    projV.set(p.x, p.y + p.t * 2.5, p.z).project(camera);
    const sx = (projV.x * 0.5 + 0.5) * innerWidth, sy = (-projV.y * 0.5 + 0.5) * innerHeight;
    const k = p.t / p.life;
    const sc = p.scale * (k < 0.15 ? 0.5 + (k / 0.15) * 0.7 : 1.2 - (k - 0.15) * 0.3);
    p.el.style.transform = `translate(${sx}px, ${sy}px) translate(-50%, -50%) scale(${sc})`;
    p.el.style.left = '0'; p.el.style.top = '0';
    p.el.style.opacity = k > 0.7 ? (1 - k) / 0.3 : 1;
  }
}
function flash(a = 0.3, color = '#fff') {
  const f = $('flash');
  f.style.background = color;
  f.animate([{ opacity: a }, { opacity: 0 }], { duration: 320, easing: 'ease-out' });
}
function banner(text, cls = '', sub = '') {
  const el = $('banner');
  el.className = cls;
  el.innerHTML = text + (sub ? `<br><small>${sub}</small>` : '');
  void el.offsetWidth;
  el.classList.add('show');
}
function showCount(n, go = false) {
  const el = $('count');
  el.textContent = n;
  el.className = go ? 'go' : '';
  void el.offsetWidth;
  el.classList.add('show');
}

// ---------------- HUD ----------------
const hudRefs = { cards: [], dots: [] };
function buildHud() {
  const humans = G.balls.filter((b) => b.human);
  hudRefs.cards = [];
  for (let p = 0; p < 2; p++) {
    const el = $('pc' + p);
    const b = humans.find((h) => h.pidx === p);
    if (!b) { el.classList.add('hidden'); continue; }
    el.classList.remove('hidden', 'out', 'done');
    const di = BALLS.indexOf(b.def);
    el.innerHTML = `
      <div class="pc-top"><span class="badge" style="background:${p ? 'var(--p2)' : 'var(--p1)'}">${p + 1}P</span><span class="pc-name">${b.name}</span>
        <span class="pc-score"><span class="v">${G.scores[p]}</span><small>점</small></span></div>
      <div class="pc-mid"><span class="pc-ball"><i class="bicon" style="background-image:${ballBg(di)}"></i>${b.def.name}</span><span class="pc-place">-</span></div>
      <div class="dashbar"><b>대시</b><span class="bar"><i></i></span><kbd>${p ? 'Enter' : 'Space'}</kbd></div>
      <div class="st"></div>`;
    hudRefs.cards.push({ b, el, place: el.querySelector('.pc-place'), bar: el.querySelector('.bar i'), dash: el.querySelector('.dashbar'), score: el.querySelector('.pc-score .v'), st: el.querySelector('.st'), last: '' });
  }
  const rail = $('tk-rail');
  rail.innerHTML = '';
  hudRefs.dots = G.balls.map((b) => {
    const d = document.createElement('div');
    d.className = 'tk-dot' + (b.human ? ' human' : '');
    d.style.background = b.def.color;
    d.textContent = b.human ? `${b.pidx + 1}P` : '';
    rail.appendChild(d);
    return { b, d };
  });
  $('course-name').textContent = `${G.course.theme.emoji} ${G.course.theme.name}`;
  $('keyhint').innerHTML = G.mode === 'duo'
    ? `1P <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> 대시 <kbd>Space</kbd> · 2P <kbd>↑</kbd><kbd>←</kbd><kbd>↓</kbd><kbd>→</kbd> 대시 <kbd>Enter</kbd> · <kbd>Esc</kbd> 멈춤`
    : `<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> / 방향키 굴리기 · <kbd>Space</kbd> 대시 · <kbd>Esc</kbd> 멈춤 · <kbd>R</kbd> 다시`;
}
function standings() {
  const racing = G.balls.filter((b) => b.racing || b.state === 'survived').sort((a, b) => b.pos.z - a.pos.z);
  const outs = [...G.outOrder].reverse();
  return [...G.finishOrder, ...racing, ...outs];
}
function updateHud() {
  if (G.ui !== 'game' && G.ui !== 'pause') return;
  const t = G.state === 'intro' || G.state === 'countdown' ? ROUND_TIME : G.timeLeft;
  const sec = Math.ceil(t);
  $('t-num').textContent = sec;
  $('t-ring').style.strokeDashoffset = (276.5 * (1 - t / ROUND_TIME)).toFixed(1);
  $('timer').classList.toggle('hurry', sec <= 10 && G.state === 'race');
  const order = standings();
  for (const c of hudRefs.cards) {
    const b = c.b, pl = order.indexOf(b) + 1;
    const key = `${pl}|${b.state}|${G.scores[b.pidx]}`;
    if (key !== c.last) {
      c.last = key;
      c.place.textContent = b.state === 'out' ? '탈락' : `${pl}등`;
      c.place.classList.toggle('first', pl === 1 && b.state !== 'out');
      c.score.textContent = G.scores[b.pidx];
      c.el.classList.toggle('out', b.state === 'out');
      c.el.classList.toggle('done', b.state === 'finished' || b.state === 'survived');
      c.st.textContent = b.state === 'out' ? '💥 구멍에 빠졌어요' : b.state === 'finished' ? (b.place === 1 ? '🏆 1등 도착! +10' : `🏁 ${b.place}등 도착 · 클리어`) : b.state === 'survived' ? '⏱ 60초 버티기 클리어' : '';
    }
    const k = 1 - b.dashCD / b.def.dashCD;
    c.bar.style.width = `${Math.max(0, Math.min(1, k)) * 100}%`;
    c.dash.classList.toggle('ready', b.dashCD <= 0);
  }
  const fz = G.course.finishZ, z0 = G.course.starts[0].z;
  for (const { b, d } of hudRefs.dots) {
    const k = Math.max(0, Math.min(1, (b.pos.z - z0) / (fz - z0)));
    d.style.top = `${(k * 100).toFixed(1)}%`;
    d.classList.toggle('out', b.state === 'out');
    d.classList.toggle('done', b.state === 'finished');
  }
  G.boostFx = Math.max(0, G.boostFx - 1 / 60);
  $('speedlines').style.opacity = G.boostFx > 0 ? Math.min(1, G.boostFx * 2) : 0;
}

// ---------------- 화면 전환 ----------------
const SCREENS = { title: 'title-screen', select: 'select-screen', help: 'help-screen', pause: 'pause-screen', result: 'result-screen' };
function setUI(ui) {
  G.ui = ui;
  for (const [k, id] of Object.entries(SCREENS)) $(id).classList.toggle('hidden', k !== ui);
  $('hud').classList.toggle('hidden', !(ui === 'game' || ui === 'pause'));
  if (ui === 'title') { renderBest(); setMusicMode('menu'); }
}
function goTitle() {
  G.paused = false;
  setUI('title');
  startAttract();
  startMusic('menu'); setMusicMode('menu');
}
function renderBest() {
  const t = G.total;
  $('best-line').innerHTML = `누적 점수 · <b>우주 ${t.pts[0]}점</b> (${t.wins[0]}승) · <b>아빠 ${t.pts[1]}점</b> (${t.wins[1]}승)`;
}
function setCourse(key) {
  G.courseKey = key;
  document.querySelectorAll('[data-course]').forEach((b) => b.classList.toggle('on', b.dataset.course === key));
}

// ----- 공 고르기 -----
const SEL = { cur: [0, 1], done: [false, false], n: 1, cpu: [], busy: false };
function openSelect(mode) {
  G.mode = mode;
  SEL.n = mode === 'duo' ? 2 : 1;
  SEL.cur = [G.picks[0] ?? 0, G.picks[1] ?? (G.picks[0] === 1 ? 2 : 1)];
  SEL.done = [false, false]; SEL.cpu = []; SEL.busy = false;
  $('sel-sub').innerHTML = mode === 'duo'
    ? '<i class="pdot p1"></i>우주 <kbd>A</kbd><kbd>D</kbd> 고르기 · <kbd>Space</kbd> 결정 &nbsp;|&nbsp; <i class="pdot p2"></i>아빠 <kbd>←</kbd><kbd>→</kbd> 고르기 · <kbd>Enter</kbd> 결정'
    : '<kbd>A</kbd><kbd>D</kbd> 또는 <kbd>←</kbd><kbd>→</kbd> 고르기 · <kbd>Space</kbd> / <kbd>Enter</kbd> 결정 · 남은 공은 CPU가 골라요';
  setUI('select');
  renderSelect();
}
function renderSelect() {
  const owner = (i) => {
    for (let h = 0; h < SEL.n; h++) if (SEL.done[h] && SEL.cur[h] === i) return `p${h + 1}`;
    const k = SEL.cpu.indexOf(i); return k >= 0 ? `cpu${k}` : null;
  };
  $('ballcards').innerHTML = BALLS.map((d, i) => {
    const o = owner(i);
    const tags = [];
    for (let h = 0; h < SEL.n; h++) if (SEL.done[h] && SEL.cur[h] === i) tags.push(`<span class="tag p${h + 1}">${h + 1}P ${HUMAN_NAMES[h]}</span>`);
    const ck = SEL.cpu.indexOf(i); if (ck >= 0) tags.push(`<span class="tag cpu">CPU ${CPU_NAMES[ck]}</span>`);
    const cur = [];
    for (let h = 0; h < SEL.n; h++) if (!SEL.done[h] && SEL.cur[h] === i) cur.push(`cur${h + 1}`);
    const lab = ['속도', '무게', '조작', '대시'];
    return `<div class="bcard ${cur.join(' ')} ${o ? 'taken' : ''} ${o && o[0] === 'p' ? 'mine' : ''}" data-i="${i}" style="--c:${d.color}">
      <div class="tags">${tags.join('')}</div>
      <div class="bimg" style="background-image:${ballBg(i)}"></div>
      <h3>${d.name}</h3><p>${d.desc}</p>
      <div class="stats">${d.stats.map((s, k) => `<span>${lab[k]}</span><span class="pips">${[1, 2, 3, 4, 5].map((n) => `<i class="${n <= s ? 'on' : ''}"></i>`).join('')}</span>`).join('')}</div>
    </div>`;
  }).join('');
  $('ballcards').querySelectorAll('.bcard').forEach((el) => el.addEventListener('click', () => {
    const i = +el.dataset.i;
    const h = SEL.done.slice(0, SEL.n).indexOf(false);
    if (h < 0 || SEL.busy) return;
    SEL.cur[h] = i; selConfirm(h);
  }));
  $('sel-status').innerHTML = Array.from({ length: SEL.n }, (_, h) => `<div class="who ${SEL.done[h] ? 'ok' : ''}"><i class="pdot p${h + 1}"></i><b>${HUMAN_NAMES[h]}</b> ${SEL.done[h] ? `✔ ${BALLS[SEL.cur[h]].name}` : '고르는 중…'}</div>`).join('')
    + `<div class="who ${SEL.cpu.length === 4 - SEL.n ? 'ok' : ''}">🤖 <b>CPU</b> ${SEL.cpu.length ? SEL.cpu.map((i) => BALLS[i].name).join(' · ') : '기다리는 중…'}</div>`;
}
function selMove(h, d) {
  if (SEL.done[h] || SEL.busy) return;
  SEL.cur[h] = (SEL.cur[h] + d + 5) % 5;
  sfx('move'); renderSelect();
}
function selConfirm(h) {
  if (SEL.done[h] || SEL.busy) return;
  const other = 1 - h;
  if (SEL.n === 2 && SEL.done[other] && SEL.cur[other] === SEL.cur[h]) { sfx('wall', { v: 10 }); return; }
  SEL.done[h] = true; G.picks[h] = SEL.cur[h];
  sfx('pick');
  if (SEL.n === 2 && !SEL.done[other] && SEL.cur[other] === SEL.cur[h]) SEL.cur[other] = (SEL.cur[other] + 1) % 5;
  renderSelect();
  if (SEL.done.slice(0, SEL.n).every(Boolean)) cpuPick();
}
function selUndo() {
  if (SEL.busy) return false;
  for (let h = SEL.n - 1; h >= 0; h--) if (SEL.done[h]) { SEL.done[h] = false; sfx('click'); renderSelect(); return true; }
  return false;
}
function cpuPick() {
  SEL.busy = true;
  rollCpuPicks();
  const list = [...G.cpuPicks];
  let k = 0;
  const step = () => {
    if (G.ui !== 'select') return;
    if (k < list.length) { SEL.cpu.push(list[k++]); sfx('cpu'); renderSelect(); setTimeout(step, 380); }
    else setTimeout(() => { if (G.ui === 'select') startGame(); }, 650);
  };
  setTimeout(step, 350);
}

// ----- 결과 -----
function showResult() {
  setUI('result');
  setMusicMode('menu');
  const order = standings();
  const humans = G.balls.filter((b) => b.human);
  const out = (b) => b.state === 'out';
  const won = humans.find((b) => b === G.winner);
  let emoji, title, sub;
  if (won) { emoji = '🏆'; title = SEL.n === 2 || G.mode === 'duo' ? `${won.name} 승리!` : '1등! 승리!'; sub = `1등으로 결승선 통과 · +${POINTS}점`; sfx('win'); }
  else if (humans.every(out)) { emoji = '💥'; title = humans.length > 1 ? '둘 다 탈락!' : '탈락!'; sub = '구멍에 빠졌어요. 다시 도전!'; sfx('lose'); }
  else { emoji = '🏁'; title = '클리어!'; sub = humans.filter((b) => !out(b)).map((b) => `${b.name} ${b.state === 'finished' ? `${b.place}등 도착` : '60초 버티기'}`).join(' · '); sfx('clear'); }
  if (!won && G.winner && !humans.every(out)) sub += ` · 1등은 ${G.winner.name}`;
  $('r-emoji').textContent = emoji; $('r-title').textContent = title; $('r-sub').textContent = sub;
  $('r-rank').innerHTML = order.map((b, i) => {
    let st, cls;
    if (b.state === 'finished') { st = b === G.winner ? `1등 도착 +${POINTS}` : '도착'; cls = b === G.winner ? 'win' : 'fin'; }
    else if (b.state === 'survived') { st = '60초 생존'; cls = 'surv'; }
    else if (b.state === 'out') { st = '탈락'; cls = 'out'; }
    else { st = '달리는 중'; cls = 'run'; }
    return `<li class="${b.human ? 'me' : ''}" style="animation-delay:${i * 0.08}s"><span class="pl">${i + 1}</span><i class="bicon" style="background-image:${ballBg(BALLS.indexOf(b.def))}"></i><span class="nm">${b.name}<small>${b.def.name}</small></span><span class="stt ${cls}">${st}</span></li>`;
  }).join('');
  $('r-score').innerHTML = humans.map((b) => `<div class="sc">${b.name} ${G.scores[b.pidx]}점${b === G.winner ? `<em>+${POINTS}</em>` : ''}</div>`).join('');
  if (won) fx.confetti(won.pos.x, won.pos.y + 1, won.pos.z, 80);
}
function nextCourse() {
  const i = COURSE_ORDER.indexOf(G.courseKey);
  setCourse(COURSE_ORDER[(i + 1) % COURSE_ORDER.length]);
  rollCpuPicks();
  startGame();
}

// ----- 일시 정지 -----
function pause() {
  if (G.ui !== 'game' || G.paused) return;
  G.paused = true; setUI('pause');
  stopRolls(); G.rolls = [];
}
function resume() {
  if (!G.paused) return;
  G.paused = false; setUI('game');
  G.rolls = G.balls.map((b) => (b.human ? makeRoll() : null));
}

// ---------------- 버튼 / 키 ----------------
function wakeAudio() { initAudio(); startMusic(G.ui === 'game' ? 'race' : 'menu'); }
addEventListener('pointerdown', wakeAudio);
document.querySelectorAll('.mode').forEach((b) => b.addEventListener('click', () => { wakeAudio(); sfx('click'); openSelect(b.dataset.mode); }));
document.querySelectorAll('[data-course]').forEach((b) => b.addEventListener('click', () => { sfx('click'); setCourse(b.dataset.course); }));
$('help-btn').onclick = () => { sfx('click'); setUI('help'); };
$('help-close').onclick = () => { sfx('click'); setUI('title'); };
$('snd-btn').onclick = () => toggleMute();
$('sel-back').onclick = () => { sfx('click'); setUI('title'); };
$('pause-btn').onclick = () => pause();
$('resume-btn').onclick = () => resume();
$('restart-btn').onclick = () => restartRound();
$('repick-btn').onclick = () => { G.paused = false; goSelectFromGame(); };
$('home-btn').onclick = () => goTitle();
$('next-btn').onclick = () => nextCourse();
$('again-btn').onclick = () => { rollCpuPicks(); restartRound(); };
$('repick2-btn').onclick = () => goSelectFromGame();
$('home2-btn').onclick = () => goTitle();
function goSelectFromGame() { startAttract(); openSelect(G.mode); }
function toggleMute() {
  setMuted(!isMuted());
  $('snd-btn').textContent = isMuted() ? '🔇 소리 꺼짐' : '🔊 소리';
  if (!isMuted()) sfx('click');
}

input.onKey = (code) => {
  wakeAudio();
  if (code === 'KeyM') { toggleMute(); return true; }
  switch (G.ui) {
    case 'title':
      if (code === 'Enter' || code === 'Space' || code === 'Digit1') { sfx('click'); openSelect('solo'); return true; }
      if (code === 'Digit2') { sfx('click'); openSelect('duo'); return true; }
      if (code === 'ArrowLeft' || code === 'ArrowRight' || code === 'KeyA' || code === 'KeyD') {
        const d = code === 'ArrowLeft' || code === 'KeyA' ? -1 : 1;
        const i = COURSE_ORDER.indexOf(G.courseKey);
        setCourse(COURSE_ORDER[(i + d + 3) % 3]); sfx('move'); return true;
      }
      if (code === 'KeyH') { setUI('help'); return true; }
      return true;
    case 'help':
      if (code === 'Escape' || code === 'Enter' || code === 'Space') { setUI('title'); return true; }
      return true;
    case 'select': {
      const solo = SEL.n === 1;
      if (code === 'KeyA') selMove(0, -1);
      else if (code === 'KeyD') selMove(0, 1);
      else if (code === 'Space' || code === 'KeyW' || code === 'ShiftLeft' || code === 'KeyF') selConfirm(0);
      else if (code === 'ArrowLeft') selMove(solo ? 0 : 1, -1);
      else if (code === 'ArrowRight') selMove(solo ? 0 : 1, 1);
      else if (code === 'Enter' || code === 'ArrowUp' || code === 'ShiftRight' || code === 'NumpadEnter') selConfirm(solo ? 0 : 1);
      else if (code === 'Escape' || code === 'Backspace') { if (!selUndo()) setUI('title'); }
      return true;
    }
    case 'game':
      if (code === 'Escape' || code === 'KeyP') { pause(); return true; }
      if (code === 'KeyR') { restartRound(); return true; }
      if (G.state === 'intro' && (code === 'Space' || code === 'Enter')) { G.introT = Math.min(G.introT, 0.25); return true; }
      return false;
    case 'pause':
      if (code === 'Escape' || code === 'KeyP' || code === 'Enter' || code === 'Space') { resume(); return true; }
      if (code === 'KeyR') { restartRound(); return true; }
      if (code === 'KeyQ') { goTitle(); return true; }
      return true;
    case 'result':
      if (code === 'Enter' || code === 'Space') { nextCourse(); return true; }
      if (code === 'KeyR') { rollCpuPicks(); restartRound(); return true; }
      if (code === 'KeyB') { goSelectFromGame(); return true; }
      if (code === 'Escape') { goTitle(); return true; }
      return true;
  }
  return false;
};
addEventListener('blur', () => { if (G.ui === 'game' && G.state !== 'over') pause(); });

// ---------------- 루프 ----------------
let last = performance.now();
const trailT = { t: 0 };
function frame(now) {
  requestAnimationFrame(frame);
  const raw = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (G.world && !G.paused) {
    if (G.hitstop > 0) G.hitstop -= raw;
    else {
      let scale = 1;
      if (G.slowT > 0) { G.slowT -= raw; scale = 0.35; }
      G.acc += raw * scale;
      let n = 0;
      while (G.acc >= STEP && n < 5) { tick(STEP); G.acc -= STEP; n++; }
      if (n === 5) G.acc = 0;
    }
  }
  const alpha = G.paused ? 1 : Math.min(1, G.acc / STEP);
  for (const b of G.balls) b.sync(alpha, raw);
  if (G.course) G.course.sync(G.paused ? 0 : raw);
  // 대시 꼬리 + 구르는 소리
  trailT.t += raw;
  if (trailT.t > 0.03) {
    trailT.t = 0;
    for (const b of G.balls) if (b.root.visible && b.state !== 'out' && (b.dashT > 0 || b.vel.length() > 19)) fx.trail(b.root.position.x, b.root.position.y, b.root.position.z, b.def.color, 0.25 + b.def.r * 0.2);
  }
  G.balls.forEach((b, i) => { const r = G.rolls[i]; if (r) setRoll(r, Math.hypot(b.vel.x, b.vel.z), b.grounded && b.state !== 'out' && !G.paused); });
  if (!G.paused) fx.update(raw);
  updateCamera(raw);
  updatePops(raw);
  updateHud();
  composer.render(raw);
}

// ---------------- 시작 ----------------
async function boot() {
  // 캔버스 글씨용 한글 글꼴 미리 받기 (안 받으면 네모로 나옴)
  const KO = '구멍조심바둑판아슬다리빙글막대밀어내기블록통범퍼점프미끌길FINSH우주아빠CPU띠리뚜루삐약쌩쿵찰떡번쩍이1P2P0123456789!';
  try {
    await Promise.race([
      Promise.all([document.fonts.load('60px "Black Han Sans"', KO), document.fonts.load('34px "Jua"', KO), document.fonts.ready]),
      new Promise((r) => setTimeout(r, 3000)),
    ]);
  } catch (_) {}
  await RAPIER.init();
  document.querySelectorAll('.logo .lo').forEach((el, i) => { el.style.backgroundImage = ballBg(i === 0 ? 2 : 4); });
  setCourse('meadow');
  setUI('title');
  startAttract();
  $('loading').classList.add('hidden');
  requestAnimationFrame(frame);
}
boot().catch((e) => { console.error(e); $('loading').querySelector('p').textContent = '불러오기 실패: ' + e.message; });

// 테스트용
window.__sim = (n = 60) => { for (let i = 0; i < n; i++) tick(STEP); };
window.__dbg = { buildRound, cpuEntry, BALLS, startGame, showResult, openSelect };
