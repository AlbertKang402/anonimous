// 복셀 파티클 (InstancedMesh 하나로 전부 그림)
import * as THREE from 'three';

const MAX = 1600;

export class FX {
  constructor(scene) {
    this.scene = scene;
    const geo = new THREE.BoxGeometry(1, 1, 1);
    this.glowMat = new THREE.MeshBasicMaterial({ toneMapped: false });
    this.solidMat = new THREE.MeshStandardMaterial({ roughness: 0.9 });
    this.glow = new THREE.InstancedMesh(geo, this.glowMat, MAX);
    this.solid = new THREE.InstancedMesh(geo, this.solidMat, MAX);
    for (const m of [this.glow, this.solid]) {
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.frustumCulled = false; m.count = 0;
      m.setColorAt(0, new THREE.Color());
      scene.add(m);
    }
    this.solid.castShadow = false;
    this.parts = [];
    this.m4 = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.s = new THREE.Vector3(); this.p = new THREE.Vector3();
    this.col = new THREE.Color();
    // 충격파 고리
    this.rings = [];
    this.ringGeo = new THREE.RingGeometry(0.8, 1, 32);
  }

  add(o) {
    if (this.parts.length >= MAX * 2 - 4) this.parts.shift();
    this.parts.push({
      x: o.x, y: o.y, z: o.z, vx: o.vx || 0, vy: o.vy || 0, vz: o.vz || 0,
      g: o.g ?? 18, drag: o.drag ?? 1.5, life: o.life ?? 0.8, age: 0, size: o.size ?? 0.3,
      color: o.color, glow: !!o.glow, rx: Math.random() * 6, ry: Math.random() * 6, spin: (Math.random() - 0.5) * 12, floor: o.floor ?? (this.floorAt ? this.floorAt(o.x, o.z) : 0), bounce: o.bounce ?? 0.3, grow: o.grow ?? 0,
    });
  }

  spark(x, y, z, color, size = 0.25) {
    this.add({ x, y, z, vx: (Math.random() - 0.5) * 2, vy: Math.random() * 2, vz: (Math.random() - 0.5) * 2, g: 2, life: 0.35, size, color, glow: true });
  }
  dust(x, y, z, color, size = 0.4) {
    this.add({ x: x + (Math.random() - 0.5) * 0.6, y, z: z + (Math.random() - 0.5) * 0.6, vx: (Math.random() - 0.5) * 2.5, vy: 1.5 + Math.random() * 2, vz: (Math.random() - 0.5) * 2.5, g: 4, drag: 2.5, life: 0.6 + Math.random() * 0.3, size: size * (0.6 + Math.random() * 0.6), color, grow: 0.8 });
  }
  burst(x, y, z, color, n = 20, speed = 8, glow = true) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, u = Math.random() * 2 - 1, r = Math.sqrt(1 - u * u);
      const sp = speed * (0.4 + Math.random() * 0.8);
      this.add({ x, y, z, vx: Math.cos(a) * r * sp, vy: Math.abs(u) * sp + 2, vz: Math.sin(a) * r * sp, g: 16, drag: 1.2, life: 0.6 + Math.random() * 0.5, size: 0.18 + Math.random() * 0.3, color, glow, bounce: 0.4 });
    }
  }
  confetti(x, y, z, n = 70) {
    const cols = [0xff4d5e, 0xffd23f, 0x37a2ff, 0x5fe07a, 0xff8ad8, 0xffffff];
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, sp = 4 + Math.random() * 9;
      this.add({ x, y, z, vx: Math.cos(a) * sp, vy: 8 + Math.random() * 10, vz: Math.sin(a) * sp, g: 9, drag: 1.4, life: 2 + Math.random(), size: 0.22 + Math.random() * 0.18, color: cols[i % cols.length], glow: i % 3 === 0, bounce: 0.1 });
    }
  }
  splash(x, z) {
    for (let i = 0; i < 40; i++) {
      const a = Math.random() * Math.PI * 2, sp = 2 + Math.random() * 5;
      this.add({ x, y: -0.6, z, vx: Math.cos(a) * sp, vy: 7 + Math.random() * 8, vz: Math.sin(a) * sp, g: 20, life: 1, size: 0.25 + Math.random() * 0.25, color: i % 2 ? 0xffffff : 0x9fe0ff, floor: -5 });
    }
    this.ring(x, -0.75, z, 0xffffff, 5);
  }
  flame(x, y, z, vx, vz) {
    this.add({ x, y, z, vx: vx + (Math.random() - 0.5), vy: 0.5 + Math.random(), vz: vz + (Math.random() - 0.5), g: -1, drag: 3, life: 0.3, size: 0.32, color: Math.random() < 0.5 ? 0xffb020 : 0xff5a1f, glow: true, grow: -0.6 });
  }
  poof(x, y, z, color, n = 26) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, sp = 2 + Math.random() * 5;
      this.add({ x, y, z, vx: Math.cos(a) * sp, vy: 2 + Math.random() * 5, vz: Math.sin(a) * sp, g: 3, drag: 2.5, life: 0.8 + Math.random() * 0.4, size: 0.5 + Math.random() * 0.5, color: i % 3 ? 0xffffff : color, grow: 0.8, floor: -99 });
    }
  }
  trail(x, y, z, color, size = 0.35) {
    this.add({ x: x + (Math.random() - 0.5) * 0.5, y: y + (Math.random() - 0.5) * 0.5, z: z + (Math.random() - 0.5) * 0.5, g: -0.5, drag: 3, life: 0.35 + Math.random() * 0.15, size, color, glow: true, grow: -0.7, floor: -99 });
  }
  ring(x, y, z, color, size = 4, life = 0.5) {
    const m = new THREE.Mesh(this.ringGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, side: THREE.DoubleSide, toneMapped: false, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.set(x, y + 0.1, z);
    this.scene.add(m);
    this.rings.push({ m, age: 0, life, size });
  }

  update(dt) {
    let gi = 0, si = 0;
    const { m4, q, e, s, p, col } = this;
    for (const pt of this.parts) {
      pt.age += dt;
      if (pt.age >= pt.life) continue;
      const d = Math.exp(-pt.drag * dt);
      pt.vx *= d; pt.vz *= d; pt.vy = pt.vy * d - pt.g * dt;
      pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.z += pt.vz * dt;
      if (pt.y < pt.floor + pt.size / 2) { pt.y = pt.floor + pt.size / 2; pt.vy = -pt.vy * pt.bounce; pt.vx *= 0.7; pt.vz *= 0.7; }
      pt.rx += pt.spin * dt; pt.ry += pt.spin * 0.7 * dt;
      const k = pt.age / pt.life;
      const sz = pt.size * Math.max(0, (1 + pt.grow * k)) * (k > 0.7 ? (1 - k) / 0.3 : 1);
      q.setFromEuler(e.set(pt.rx, pt.ry, 0));
      m4.compose(p.set(pt.x, pt.y, pt.z), q, s.set(sz, sz, sz));
      const mesh = pt.glow ? this.glow : this.solid;
      const idx = pt.glow ? gi++ : si++;
      if (idx >= MAX) continue;
      mesh.setMatrixAt(idx, m4);
      col.set(pt.color); if (pt.glow) col.multiplyScalar(3.2);
      mesh.setColorAt(idx, col);
    }
    this.parts = this.parts.filter((pt) => pt.age < pt.life);
    this.glow.count = Math.min(gi, MAX); this.solid.count = Math.min(si, MAX);
    for (const m of [this.glow, this.solid]) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
    for (const r of this.rings) {
      r.age += dt;
      const k = r.age / r.life;
      r.m.scale.setScalar(0.5 + k * r.size);
      r.m.material.opacity = 0.9 * (1 - k);
    }
    for (const r of this.rings.filter((r) => r.age >= r.life)) { this.scene.remove(r.m); r.m.material.dispose(); }
    this.rings = this.rings.filter((r) => r.age < r.life);
  }

  clear() {
    this.parts = [];
    for (const r of this.rings) { this.scene.remove(r.m); r.m.material.dispose(); }
    this.rings = [];
  }
}
