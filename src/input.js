// 키보드: 1P = W A S D + Space(대시), 2P = 방향키 + Enter(대시)
export const KEYMAP = [
  { up: ['KeyW'], down: ['KeyS'], left: ['KeyA'], right: ['KeyD'], dash: ['Space', 'ShiftLeft', 'KeyF'] },
  { up: ['ArrowUp'], down: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'], dash: ['Enter', 'NumpadEnter', 'ShiftRight', 'Slash', 'Numpad0'] },
];
const ALL = new Set(KEYMAP.flatMap((k) => Object.values(k).flat()));

export class Input {
  constructor() {
    this.down = new Set();
    this.dashQ = [false, false];
    this.onKey = null; // (code, e) => true 면 UI가 먹음
    addEventListener('keydown', (e) => {
      if (e.repeat) { if (ALL.has(e.code)) e.preventDefault(); return; }
      if (this.onKey && this.onKey(e.code, e)) { e.preventDefault(); return; }
      this.down.add(e.code);
      KEYMAP.forEach((k, s) => { if (k.dash.includes(e.code)) this.dashQ[s] = true; });
      if (ALL.has(e.code)) e.preventDefault();
    });
    addEventListener('keyup', (e) => this.down.delete(e.code));
    addEventListener('blur', () => this.down.clear());
  }
  has(list) { return list.some((c) => this.down.has(c)); }
  // merge: 혼자 할 때는 두 키 묶음 모두 1P
  dir(slot, merge) {
    const sets = merge ? KEYMAP : [KEYMAP[slot]];
    let x = 0, z = 0;
    for (const k of sets) {
      if (this.has(k.left)) x -= 1;
      if (this.has(k.right)) x += 1;
      if (this.has(k.up)) z -= 1;
      if (this.has(k.down)) z += 1;
    }
    x = Math.max(-1, Math.min(1, x)); z = Math.max(-1, Math.min(1, z));
    const l = Math.hypot(x, z);
    return l > 0 ? { x: x / l, z: z / l } : { x: 0, z: 0 };
  }
  takeDash(slot, merge) {
    let d = this.dashQ[slot];
    if (merge) d = d || this.dashQ[1 - slot];
    this.dashQ[slot] = false; if (merge) this.dashQ[1 - slot] = false;
    return d;
  }
  clear() { this.dashQ = [false, false]; }
}
