// 공 5종 + 공 하나(물리 몸, 그림, 조작)
import * as THREE from 'three';
import { T, isGround } from './course.js';

// stats: [속도, 무게, 조작, 대시] (1~5)
export const BALLS = [
  { id: 'zip', name: '쌩쌩이', color: '#ff4d5e', r: 0.75, mass: 1.0, accel: 30, maxSpd: 15.5, grip: 1.0, dashPow: 13, dashCD: 2.4, rest: 0.45, kb: 1.0, pattern: 'stripes', stats: [5, 1, 3, 3], desc: '작고 가벼워서 제일 빨라요. 대신 잘 날아가요!' },
  { id: 'tonk', name: '쿵쿵이', color: '#8a63ff', r: 1.18, mass: 3.4, accel: 25, maxSpd: 12.6, grip: 0.95, dashPow: 11, dashCD: 2.8, rest: 0.3, kb: 1.3, pattern: 'bowling', stats: [2, 5, 2, 2], desc: '크고 무거워요. 쿵! 부딪히면 상대가 날아가요.' },
  { id: 'boing', name: '통통이', color: '#ffc23d', r: 0.95, mass: 1.5, accel: 27, maxSpd: 14, grip: 1.0, dashPow: 12, dashCD: 2.4, rest: 0.95, kb: 1.65, pattern: 'beach', stats: [3, 2, 3, 3], desc: '탱탱해서 부딪히면 엄청 튕겨 내요!' },
  { id: 'mochi', name: '찰떡이', color: '#3fd27a', r: 0.9, mass: 1.8, accel: 34, maxSpd: 13.6, grip: 1.9, dashPow: 12, dashCD: 2.4, rest: 0.2, kb: 1.0, pattern: 'dots', stats: [3, 3, 5, 3], desc: '방향을 휙휙 바꿔요. 구멍 앞에서 딱 멈춰요.' },
  { id: 'bolt', name: '번쩍이', color: '#37a2ff', r: 0.85, mass: 1.3, accel: 28, maxSpd: 14.6, grip: 1.1, dashPow: 15, dashCD: 1.2, rest: 0.5, kb: 1.15, pattern: 'bolt', stats: [4, 2, 3, 5], desc: '대시가 세고 자주 쓸 수 있어요.' },
];

// 공 무늬 (정거원통 그림)
export function paintBall(def, w = 256, h = 128) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const g = cv.getContext('2d');
  g.fillStyle = def.color; g.fillRect(0, 0, w, h);
  const sx = w / 256, sy = h / 128;
  g.save(); g.scale(sx, sy);
  switch (def.pattern) {
    case 'stripes':
      g.fillStyle = '#ffffff'; g.fillRect(0, 54, 256, 20);
      g.fillStyle = '#1d1f2b'; g.fillRect(0, 60, 256, 8);
      g.fillStyle = 'rgba(255,255,255,.9)';
      for (let k = 0; k < 4; k++) { g.beginPath(); g.moveTo(k * 64 + 8, 0); g.lineTo(k * 64 + 24, 0); g.lineTo(k * 64 + 44, 52); g.lineTo(k * 64 + 28, 52); g.fill(); }
      break;
    case 'bowling': {
      const gr = g.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, '#5a3fd6'); gr.addColorStop(0.5, def.color); gr.addColorStop(1, '#4a32b8');
      g.fillStyle = gr; g.fillRect(0, 0, 256, 128);
      g.fillStyle = '#ffd23f'; g.fillRect(0, 60, 256, 8);
      g.fillStyle = '#1d1f2b';
      for (const [x, y, r] of [[60, 34, 9], [84, 30, 9], [72, 48, 10], [188, 90, 9], [212, 94, 9]]) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); }
      break;
    }
    case 'beach': {
      const cols = [def.color, '#ffffff', '#ff6a3d', '#ffffff', '#37a2ff', '#ffffff'];
      for (let k = 0; k < 6; k++) { g.fillStyle = cols[k]; g.fillRect(k * 256 / 6, 0, 256 / 6 + 1, 128); }
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, 256, 14); g.fillRect(0, 114, 256, 14);
      break;
    }
    case 'dots':
      g.fillStyle = '#ffffff';
      for (let r = 0; r < 5; r++) for (let k = 0; k < 8; k++) { g.beginPath(); g.arc(k * 32 + (r % 2) * 16 + 8, 14 + r * 25, 7, 0, Math.PI * 2); g.fill(); }
      break;
    case 'bolt':
      g.fillStyle = '#ffffff';
      g.beginPath(); g.moveTo(0, 52);
      for (let k = 0; k <= 8; k++) g.lineTo(k * 32, k % 2 ? 76 : 52);
      for (let k = 8; k >= 0; k--) g.lineTo(k * 32, (k % 2 ? 76 : 52) + 12);
      g.fill();
      g.fillStyle = '#ffe14d';
      for (const [x, y] of [[40, 22], [150, 18], [220, 30], [90, 104], [190, 108]]) star(g, x, y, 9);
      break;
  }
  g.restore();
  return cv;
}
function star(g, x, y, r) {
  g.beginPath();
  for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, rr = k % 2 ? r * 0.45 : r; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  g.fill();
}

// 이름표
function labelTex(text, color, human) {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 72;
  const g = cv.getContext('2d');
  g.font = `${human ? 34 : 28}px "Jua", "Apple SD Gothic Neo", sans-serif`;
  const tw = g.measureText(text).width + 32, x = (256 - tw) / 2;
  g.fillStyle = '#1d1f2b'; roundRect(g, x + 3, 9, tw, 50, 18); g.fill();
  g.fillStyle = human ? color : '#fffdf5'; roundRect(g, x, 6, tw, 50, 18); g.fill();
  g.lineWidth = 4; g.strokeStyle = '#1d1f2b'; g.stroke();
  g.fillStyle = human ? '#fff' : '#1d1f2b'; g.textAlign = 'center'; g.textBaseline = 'middle';
  if (human) { g.lineWidth = 5; g.strokeStyle = '#1d1f2b'; g.strokeText(text, 128, 32); }
  g.fillText(text, 128, 32);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function roundRect(g, x, y, w, h, r) { g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, r) : g.rect(x, y, w, h); }

const sphereGeo = new THREE.SphereGeometry(1, 40, 28);
const ringGeo = new THREE.RingGeometry(1.2, 1.55, 40);

export class Ball {
  constructor(ctx, def, idx, info) {
    this.ctx = ctx; this.def = def; this.idx = idx;
    this.human = !!info.human; this.pidx = info.pidx ?? -1; this.name = info.name;
    this.state = 'racing';
    this.dir = { x: 0, z: 0 }; this.wantDash = false;
    this.dashCD = 0.6; this.dashT = 0; this.jumpCD = 0; this.boostCD = 0;
    this.squash = 0; this.flash = 0; this.outT = 0; this.lastHit = null; this.finishTime = 0; this.dustT = 0;
    this.pos = new THREE.Vector3(); this.prev = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.pv = new THREE.Vector3();
    this.grounded = false; this.surface = T.FLOOR; this.airT = 0;
    this.color = new THREE.Color(def.color);

    this.root = new THREE.Group();
    this.squashG = new THREE.Group(); this.root.add(this.squashG);
    const tex = new THREE.CanvasTexture(paintBall(def)); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    this.mat = new THREE.MeshPhysicalMaterial({ map: tex, roughness: 0.3, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.12, emissive: this.color, emissiveIntensity: 0 });
    this.mesh = new THREE.Mesh(sphereGeo, this.mat);
    this.mesh.scale.setScalar(def.r); this.mesh.castShadow = true;
    this.squashG.add(this.mesh);

    const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTex(info.label, def.color, this.human), depthTest: false, transparent: true }));
    label.scale.set(this.human ? 4.4 : 3.6, this.human ? 1.24 : 1.0, 1);
    label.renderOrder = 10;
    label.position.y = def.r + 1.3;
    this.label = label; this.root.add(label);

    this.ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: this.color.clone().multiplyScalar(this.human ? 1.8 : 1.0), transparent: true, opacity: this.human ? 0.9 : 0.5, toneMapped: false, depthWrite: false }));
    this.ring.rotation.x = -Math.PI / 2; this.ring.scale.setScalar(def.r);
    ctx.scene.add(this.root); ctx.scene.add(this.ring);
  }

  spawn(x, z, y) {
    const R = this.ctx.R, d = this.def;
    this.body = this.ctx.world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(x, y + d.r + 0.05, z).setLinearDamping(0.12).setAngularDamping(0.3).setCcdEnabled(true).setCanSleep(false));
    const vol = (4 / 3) * Math.PI * d.r ** 3;
    this.col = this.ctx.world.createCollider(R.ColliderDesc.ball(d.r).setDensity(d.mass / vol).setFriction(0.5).setRestitution(d.rest).setActiveEvents(R.ActiveEvents.COLLISION_EVENTS), this.body);
    this.pos.set(x, y + d.r, z); this.prev.copy(this.pos);
  }

  get racing() { return this.state === 'racing'; }
  get dashReady() { return this.dashCD <= 0; }

  addVel(x, y, z) {
    if (!this.body) return;
    const m = this.body.mass();
    this.body.applyImpulse({ x: x * m, y: y * m, z: z * m }, true);
  }

  // 물리 한 걸음 전: 조작 적용
  preStep(dt) {
    const b = this.body; if (!b) return;
    const t = b.translation(), v = b.linvel(), d = this.def, c = this.ctx.course;
    this.pv.set(v.x, v.y, v.z);
    this.dashCD = Math.max(0, this.dashCD - dt); this.dashT -= dt; this.jumpCD -= dt; this.boostCD -= dt;
    const lvl = c.levelAt(t.z), ty = c.typeAt(t.x, t.z), r = d.r;
    this.grounded = isGround(ty) && t.y - r < lvl + 0.35 && t.y - r > lvl - 0.8;
    this.airT = this.grounded ? 0 : this.airT + dt;
    this.surface = ty;
    if (this.state !== 'racing' && this.state !== 'finished') return;

    let dx = this.dir.x, dz = this.dir.z;
    if (this.state === 'finished') dx = dz = 0;
    let nvx = v.x, nvy = v.y, nvz = v.z;
    const ice = ty === T.ICE;
    const len = Math.hypot(dx, dz);
    if (len > 0.05) {
      const ux = dx / len, uz = dz / len, thr = Math.min(1, len);
      const along = v.x * ux + v.z * uz;
      const px = v.x - along * ux, pz = v.z - along * uz;
      const target = d.maxSpd * thr;
      const k = this.grounded ? (ice ? 0.32 : 1) : 0.3;
      const acc = d.accel * k * dt;
      const gain = along < target ? Math.min(target - along, acc * (along < 0 ? d.grip * 1.5 : 1)) : 0;
      nvx += ux * gain; nvz += uz * gain;
      const pl = Math.hypot(px, pz);
      if (pl > 0.001) { const cut = Math.min(pl, acc * 0.9 * d.grip); nvx -= (px / pl) * cut; nvz -= (pz / pl) * cut; }
    } else if (this.grounded) {
      const f = Math.exp(-(ice ? 0.12 : 1.1 * d.grip) * dt);
      nvx *= f; nvz *= f;
    }

    // 대시
    if (this.wantDash && this.dashCD <= 0 && this.state === 'racing' && this.ctx.canDash()) {
      let ux = dx, uz = dz, l = Math.hypot(ux, uz);
      if (l < 0.1) { ux = nvx; uz = nvz; l = Math.hypot(ux, uz); if (l < 0.6) { ux = 0; uz = 1; l = 1; } }
      ux /= l; uz /= l;
      const base = Math.max(0, nvx * ux + nvz * uz);
      nvx = ux * (base + d.dashPow); nvz = uz * (base + d.dashPow); nvy = Math.max(nvy, 2.2);
      this.dashCD = d.dashCD; this.dashT = 0.4; this.flash = 1;
      this.ctx.emit('dash', this, { x: ux, z: uz });
    }
    this.wantDash = false;

    // 바닥 타일 효과
    if (this.grounded && ty === T.BOOST && this.boostCD <= 0) { nvz = Math.max(nvz, 25); this.boostCD = 0.7; this.flash = 0.7; this.ctx.emit('boost', this); }
    if (this.grounded && ty === T.JUMP && this.jumpCD <= 0) { nvy = 10.5; nvz = Math.max(nvz, 14.5); this.jumpCD = 0.7; this.squash = 1; this.ctx.emit('jump', this); }

    const hs = Math.hypot(nvx, nvz);
    if (hs > 34) { nvx *= 34 / hs; nvz *= 34 / hs; }
    b.setLinvel({ x: nvx, y: nvy, z: nvz }, true);
    if (this.grounded) { const av = b.angvel(); b.setAngvel({ x: nvz / r, y: av.y * 0.9, z: -nvx / r }, true); }
  }

  // 물리 한 걸음 뒤: 결승/탈락 확인
  postStep(dt) {
    const b = this.body; if (!b) return;
    const t = b.translation(), v = b.linvel(), c = this.ctx.course;
    this.prev.copy(this.pos); this.pos.set(t.x, t.y, t.z); this.vel.set(v.x, v.y, v.z);
    if (this.state === 'racing') {
      if (t.z >= c.finishZ) this.ctx.emit('finish', this);
      else if (t.y < c.levelAt(t.z) - 2.4) this.ctx.emit('out', this);
      else if (this.grounded) {
        const sp = Math.hypot(v.x, v.z);
        this.dustT -= dt * sp;
        if (this.dustT < 0) { this.dustT = 6; this.ctx.emit('roll', this, { sp }); }
      }
    }
    if (this.state === 'out') {
      this.outT += dt;
      if (this.outT > 1.6) this.remove();
    }
  }

  remove() {
    if (this.body) { this.ctx.emit('removed', this); this.ctx.world.removeRigidBody(this.body); this.body = null; }
    this.root.visible = false; this.ring.visible = false;
  }

  sync(alpha, dt) {
    if (!this.root.visible) return;
    this.root.position.lerpVectors(this.prev, this.pos, alpha);
    if (this.body) { const q = this.body.rotation(); this.mesh.quaternion.set(q.x, q.y, q.z, q.w); }
    this.squash = Math.max(0, this.squash - dt * 5);
    const s = Math.sin(this.squash * Math.PI) * this.squash;
    this.squashG.scale.set(1 + s * 0.28, 1 - s * 0.32, 1 + s * 0.28);
    this.flash = Math.max(0, this.flash - dt * 3);
    this.mat.emissiveIntensity = this.flash * 1.6 + (this.dashT > 0 ? 1.1 : 0);
    const c = this.ctx.course, p = this.root.position;
    const lvl = c.levelAt(p.z), ty = c.typeAt(p.x, p.z);
    const h = p.y - this.def.r - lvl;
    const show = isGround(ty) && h > -0.5 && h < 6 && this.state !== 'out';
    this.ring.visible = show;
    if (show) {
      this.ring.position.set(p.x, lvl + 0.05, p.z);
      const k = Math.max(0.4, 1 - h * 0.12) * (this.human ? 1 + Math.sin(performance.now() * 0.008) * 0.08 : 1);
      this.ring.scale.setScalar(this.def.r * k);
    }
    this.label.material.opacity = this.state === 'out' ? Math.max(0, 1 - this.outT * 1.5) : 1;
  }

  dispose() {
    this.remove();
    this.ctx.scene.remove(this.root); this.ctx.scene.remove(this.ring);
    this.mat.map.dispose(); this.mat.dispose();
    this.label.material.map.dispose(); this.label.material.dispose();
    this.ring.material.dispose();
  }
}
