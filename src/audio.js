// 웹 오디오로 만드는 효과음 + 배경음악 (파일 없이)
let ctx = null, master = null, sfxBus = null, musicBus = null, muted = false;
let noiseBuf = null;
const rolls = [];

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = muted ? 0 : 0.8;
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
  master.connect(comp); comp.connect(ctx.destination);
  sfxBus = ctx.createGain(); sfxBus.gain.value = 0.9; sfxBus.connect(master);
  musicBus = ctx.createGain(); musicBus.gain.value = 0.2; musicBus.connect(master);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 1, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}
export const isMuted = () => muted;
export function setMuted(m) {
  muted = m;
  if (master) master.gain.setTargetAtTime(m ? 0 : 0.8, ctx.currentTime, 0.05);
}

function tone({ type = 'sine', f = 440, f2 = null, t = 0, dur = 0.2, vol = 0.3, attack = 0.005, bus = sfxBus }) {
  if (!ctx) return;
  const o = ctx.createOscillator(), g = ctx.createGain();
  const now = ctx.currentTime + t;
  o.type = type; o.frequency.setValueAtTime(f, now);
  if (f2) o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), now + dur);
  g.gain.setValueAtTime(0.0001, now);
  g.gain.exponentialRampToValueAtTime(vol, now + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
  o.connect(g); g.connect(bus);
  o.start(now); o.stop(now + dur + 0.05);
}
function noise({ t = 0, dur = 0.3, vol = 0.3, freq = 1200, q = 1, type = 'lowpass', f2 = null }) {
  if (!ctx) return;
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
  const fl = ctx.createBiquadFilter(); fl.type = type; fl.Q.value = q;
  const now = ctx.currentTime + t;
  fl.frequency.setValueAtTime(freq, now);
  if (f2) fl.frequency.exponentialRampToValueAtTime(f2, now + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, now); g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
  s.connect(fl); fl.connect(g); g.connect(sfxBus);
  s.start(now); s.stop(now + dur + 0.05);
}

export function sfx(name, opt = {}) {
  if (!ctx || muted) return;
  const v = opt.v ?? 1;
  switch (name) {
    case 'click': tone({ type: 'square', f: 660, f2: 880, dur: 0.06, vol: 0.12 }); break;
    case 'move': tone({ type: 'triangle', f: 520, f2: 640, dur: 0.06, vol: 0.12 }); break;
    case 'pick': [523, 784, 1046].forEach((f, i) => tone({ type: 'square', f, t: i * 0.05, dur: 0.12, vol: 0.13 })); break;
    case 'cpu': tone({ type: 'triangle', f: 400, f2: 600, dur: 0.1, vol: 0.12 }); break;
    case 'count': tone({ type: 'square', f: 523, dur: 0.18, vol: 0.2 }); break;
    case 'go': tone({ type: 'square', f: 784, dur: 0.12, vol: 0.2 }); tone({ type: 'square', f: 1046, t: 0.1, dur: 0.4, vol: 0.22 }); noise({ dur: 0.4, vol: 0.2, freq: 3000, f2: 400 }); break;
    case 'bump': {
      const k = Math.min(1, v / 18);
      tone({ type: 'sine', f: 220 + k * 120, f2: 70, dur: 0.18 + k * 0.15, vol: 0.2 + k * 0.4 });
      tone({ type: 'triangle', f: 900 + k * 500, f2: 400, dur: 0.08, vol: 0.1 + k * 0.15 });
      noise({ dur: 0.12 + k * 0.15, vol: 0.12 + k * 0.25, freq: 2500, f2: 300 });
      break;
    }
    case 'boing': tone({ type: 'sine', f: 300, f2: 900, dur: 0.25, vol: 0.3 }); tone({ type: 'triangle', f: 600, f2: 1400, t: 0.04, dur: 0.2, vol: 0.12 }); break;
    case 'bumper': tone({ type: 'square', f: 880, dur: 0.08, vol: 0.14 }); tone({ type: 'sine', f: 1320, t: 0.04, dur: 0.3, vol: 0.2 }); tone({ type: 'sine', f: 200, f2: 80, dur: 0.15, vol: 0.3 }); break;
    case 'whack': tone({ type: 'sawtooth', f: 200, f2: 60, dur: 0.2, vol: 0.2 }); noise({ dur: 0.25, vol: 0.35, freq: 1500, f2: 200 }); break;
    case 'wall': tone({ type: 'sine', f: 160, f2: 90, dur: 0.1, vol: Math.min(0.25, 0.05 + v * 0.01) }); break;
    case 'land': tone({ type: 'sine', f: 140, f2: 55, dur: 0.18, vol: Math.min(0.4, 0.08 + v * 0.02) }); noise({ dur: 0.12, vol: 0.1, freq: 600 }); break;
    case 'dash': noise({ dur: 0.35, vol: 0.3, freq: 500, f2: 4000, type: 'bandpass', q: 2 }); tone({ type: 'sawtooth', f: 220, f2: 660, dur: 0.18, vol: 0.08 }); break;
    case 'boost': noise({ dur: 0.5, vol: 0.22, freq: 600, f2: 3500, type: 'bandpass', q: 2 }); tone({ type: 'square', f: 440, f2: 1200, dur: 0.3, vol: 0.08 }); break;
    case 'jump': tone({ type: 'sine', f: 260, f2: 820, dur: 0.3, vol: 0.32 }); tone({ type: 'triangle', f: 520, f2: 1500, dur: 0.25, vol: 0.12 }); break;
    case 'fall':
      tone({ type: 'sine', f: 1300, f2: 180, dur: 1.1, vol: 0.22 });
      tone({ type: 'triangle', f: 1310, f2: 185, dur: 1.1, vol: 0.08 });
      noise({ t: 0.9, dur: 0.5, vol: 0.2, freq: 500, f2: 80 });
      break;
    case 'finish': [784, 988, 1175, 1568].forEach((f, i) => tone({ type: 'square', f, t: i * 0.07, dur: 0.16, vol: 0.14 })); break;
    case 'win': [523, 659, 784, 1046].forEach((f, i) => tone({ type: 'square', f, t: i * 0.11, dur: 0.22, vol: 0.16 })); tone({ type: 'triangle', f: 1046, t: 0.45, dur: 0.7, vol: 0.2 }); tone({ type: 'triangle', f: 1318, t: 0.45, dur: 0.7, vol: 0.12 }); break;
    case 'lose': [392, 330, 262, 196].forEach((f, i) => tone({ type: 'triangle', f, t: i * 0.16, dur: 0.3, vol: 0.18 })); break;
    case 'clear': [523, 659, 784, 659, 784, 1046].forEach((f, i) => tone({ type: 'square', f, t: i * 0.1, dur: 0.18, vol: 0.14 })); break;
    case 'tick': tone({ type: 'square', f: 1000, dur: 0.05, vol: 0.08 }); break;
    case 'score': [1046, 1318, 1568, 2093].forEach((f, i) => tone({ type: 'sine', f, t: i * 0.06, dur: 0.15, vol: 0.15 })); break;
  }
}

// ---- 구르는 소리 (사람 공만) ----
export function makeRoll() {
  if (!ctx) return null;
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 300; f.Q.value = 3;
  const g = ctx.createGain(); g.gain.value = 0;
  s.connect(f); f.connect(g); g.connect(sfxBus); s.start();
  const r = { s, f, g };
  rolls.push(r);
  return r;
}
export function setRoll(r, speed, on) {
  if (!r || !ctx) return;
  const t = ctx.currentTime;
  r.f.frequency.setTargetAtTime(160 + speed * 28, t, 0.06);
  r.g.gain.setTargetAtTime(on && !muted ? Math.min(0.22, speed * 0.013) : 0, t, 0.06);
}
export function stopRolls() {
  for (const r of rolls) { try { r.g.gain.setTargetAtTime(0, ctx.currentTime, 0.05); r.s.stop(ctx.currentTime + 0.3); } catch (_) {} }
  rolls.length = 0;
}

// ---- 배경 음악 (간단한 루프) ----
let musicTimer = null, step = 0, nextT = 0, musicMode = 'race';
const BASS = [0, 0, 7, 0, 5, 5, 3, 7];
const MEL = [12, 15, 19, 15, 17, 15, 12, 10, 12, 15, 19, 22, 19, 17, 15, 17];
const MEL2 = [7, 12, 14, 12, 10, 7, 5, 7, 12, 14, 15, 14, 12, 10, 7, 10];
export function startMusic(mode = 'race') {
  if (!ctx) return;
  musicMode = mode;
  if (musicTimer) return;
  nextT = ctx.currentTime + 0.1; step = 0;
  musicTimer = setInterval(() => {
    const bpm = musicMode === 'race' ? 150 : musicMode === 'hurry' ? 172 : 100;
    const sp = 60 / bpm / 2;
    while (nextT < ctx.currentTime + 0.2) {
      const root = musicMode === 'menu' ? 98 : 110;
      const bar = Math.floor(step / 8) % 4;
      const shift = [0, 0, 5, 3][bar];
      const mel = musicMode === 'menu' ? MEL2 : MEL;
      const tt = nextT - ctx.currentTime;
      if (step % 2 === 0) tone({ type: 'triangle', f: root * Math.pow(2, (BASS[(step / 2) % 8] + shift) / 12), t: tt, dur: sp * 1.6, vol: 0.5, bus: musicBus });
      if (musicMode !== 'menu' || step % 2 === 0) {
        const n = mel[step % 16] + shift;
        if ((step * 7) % 5 !== 1) tone({ type: musicMode === 'menu' ? 'triangle' : 'square', f: root * 2 * Math.pow(2, n / 12), t: tt, dur: sp * 0.8, vol: musicMode === 'menu' ? 0.2 : 0.12, bus: musicBus });
      }
      if (musicMode !== 'menu' && step % 4 === 2) {
        const s = ctx.createBufferSource(); s.buffer = noiseBuf;
        const fl = ctx.createBiquadFilter(); fl.type = 'highpass'; fl.frequency.value = 6000;
        const g = ctx.createGain(); const t0 = nextT;
        g.gain.setValueAtTime(0.25, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.06);
        s.connect(fl); fl.connect(g); g.connect(musicBus); s.start(t0); s.stop(t0 + 0.08);
      }
      if (musicMode !== 'menu' && step % 8 === 0) tone({ type: 'sine', f: 90, f2: 40, t: tt, dur: 0.18, vol: 0.6, bus: musicBus });
      nextT += sp; step++;
    }
  }, 50);
}
export function setMusicMode(m) { musicMode = m; }
export function stopMusic() { if (musicTimer) clearInterval(musicTimer); musicTimer = null; }
