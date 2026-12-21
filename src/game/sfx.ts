// Procedural sound effects (WebAudio). No background music by design.
type Wave = OscillatorType;

class SfxEngine {
  ctx: AudioContext | null = null;
  master: GainNode | null = null;
  muted = false;
  volume = 0.7;
  last: Record<string, number> = {};
  listener = { x: 48, y: 48 };
  noiseBuf: AudioBuffer | null = null;
  budget = 0;
  budgetT = 0;

  init() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") void this.ctx.resume();
      return;
    }
    try {
      const AC = (window.AudioContext || (window as any).webkitAudioContext) as typeof AudioContext;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : this.volume;
      const comp = this.ctx.createDynamicsCompressor();
      this.master.connect(comp);
      comp.connect(this.ctx.destination);
      const len = this.ctx.sampleRate;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    } catch {
      this.ctx = null;
    }
  }
  setMuted(m: boolean) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : this.volume;
  }
  private tone(f: number, dur: number, type: Wave, vol: number, slide = 0, delay = 0) {
    const c = this.ctx!;
    const t = c.currentTime + delay;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, slide), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(this.master!);
    o.start(t);
    o.stop(t + dur + 0.02);
  }
  private noise(dur: number, freq: number, ftype: BiquadFilterType, vol: number, q = 1, delay = 0, sweep = 0) {
    const c = this.ctx!;
    const t = c.currentTime + delay;
    const s = c.createBufferSource();
    s.buffer = this.noiseBuf;
    s.loop = true;
    const f = c.createBiquadFilter();
    f.type = ftype;
    f.frequency.setValueAtTime(freq, t);
    if (sweep) f.frequency.exponentialRampToValueAtTime(Math.max(40, sweep), t + dur);
    f.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f);
    f.connect(g);
    g.connect(this.master!);
    s.start(t, Math.random() * 0.5);
    s.stop(t + dur + 0.02);
  }

  /** Play positional sound. x,y in tile coords (optional) */
  play(name: string, x?: number, y?: number, vol = 1) {
    if (!this.ctx || this.muted || !this.master) return;
    const now = this.ctx.currentTime;
    if (now - this.budgetT > 0.1) {
      this.budgetT = now;
      this.budget = 0;
    }
    if (this.budget > 14) return;
    const gap = MIN_GAP[name] ?? 0.05;
    if (this.last[name] && now - this.last[name] < gap) return;
    if (x !== undefined && y !== undefined) {
      const d = Math.hypot(x - this.listener.x, y - this.listener.y);
      vol *= Math.max(0, 1 - d / 46);
      if (vol < 0.06) return;
    }
    this.last[name] = now;
    this.budget++;
    const v = vol;
    switch (name) {
      case "click": this.tone(640, 0.06, "triangle", 0.12 * v, 480); break;
      case "select": this.tone(520, 0.05, "sine", 0.1 * v, 700); break;
      case "error": this.tone(150, 0.18, "square", 0.1 * v, 100); break;
      case "move": this.tone(300, 0.07, "triangle", 0.1 * v, 380); this.tone(450, 0.06, "triangle", 0.07 * v, 400, 0.06); break;
      case "attackcmd": this.tone(220, 0.12, "sawtooth", 0.1 * v, 330); this.tone(330, 0.12, "sawtooth", 0.08 * v, 440, 0.07); break;
      case "build": this.noise(0.07, 1400, "bandpass", 0.35 * v, 2); this.tone(170, 0.09, "triangle", 0.3 * v, 90); break;
      case "placed": this.noise(0.12, 500, "lowpass", 0.5 * v); this.tone(110, 0.2, "sine", 0.3 * v, 60); break;
      case "complete": this.tone(660, 0.18, "triangle", 0.2 * v); this.tone(990, 0.3, "triangle", 0.18 * v, 0, 0.1); break;
      case "chop": this.noise(0.06, 900, "lowpass", 0.5 * v, 1); this.tone(280, 0.07, "triangle", 0.25 * v, 140); break;
      case "mine": this.noise(0.04, 3500, "highpass", 0.4 * v); this.tone(1700, 0.08, "square", 0.07 * v, 1200); break;
      case "farm": this.noise(0.18, 600, "lowpass", 0.18 * v, 1, 0, 300); break;
      case "berry": this.noise(0.1, 1800, "bandpass", 0.12 * v, 1); break;
      case "drop": this.tone(900, 0.07, "sine", 0.12 * v, 1200); this.tone(1350, 0.09, "sine", 0.1 * v, 0, 0.05); break;
      case "gold": this.tone(1400, 0.15, "sine", 0.14 * v); this.tone(2100, 0.2, "sine", 0.1 * v, 0, 0.04); break;
      case "sword": this.noise(0.09, 2600, "bandpass", 0.4 * v, 3); this.tone(780, 0.1, "square", 0.06 * v, 520); break;
      case "hit": this.noise(0.07, 400, "lowpass", 0.5 * v); this.tone(120, 0.08, "sine", 0.25 * v, 70); break;
      case "arrow": this.noise(0.14, 3200, "highpass", 0.14 * v, 1, 0, 1400); break;
      case "bolt": this.tone(170, 0.15, "sawtooth", 0.14 * v, 90); this.noise(0.12, 2500, "highpass", 0.14 * v); break;
      case "ballista": this.tone(240, 0.28, "sawtooth", 0.28 * v, 50); this.noise(0.15, 1800, "bandpass", 0.3 * v, 2); break;
      case "catapult": this.tone(95, 0.35, "sawtooth", 0.3 * v, 40); this.noise(0.25, 350, "lowpass", 0.4 * v); break;
      case "stoneimpact": this.noise(0.4, 280, "lowpass", 0.8 * v, 1, 0, 90); this.tone(70, 0.3, "sine", 0.5 * v, 35); break;
      case "cannon": this.noise(0.6, 500, "lowpass", 1.0 * v, 1, 0, 70); this.tone(65, 0.5, "sine", 0.7 * v, 28); break;
      case "ram": this.tone(60, 0.3, "sine", 0.7 * v, 30); this.noise(0.2, 250, "lowpass", 0.7 * v); this.noise(0.1, 900, "bandpass", 0.3 * v, 2); break;
      case "oil": this.noise(0.7, 2200, "highpass", 0.25 * v, 1, 0, 6000); this.tone(300, 0.5, "sawtooth", 0.05 * v, 150); break;
      case "gate": this.tone(110, 0.7, "sawtooth", 0.12 * v, 70); this.noise(0.6, 300, "bandpass", 0.12 * v, 4); break;
      case "destroy": this.noise(1.1, 420, "lowpass", 1.1 * v, 1, 0, 60); this.tone(55, 0.9, "sine", 0.7 * v, 25); break;
      case "death": this.tone(240, 0.22, "triangle", 0.12 * v, 90); break;
      case "heal": this.tone(720, 0.12, "sine", 0.1 * v); this.tone(960, 0.12, "sine", 0.1 * v, 0, 0.07); this.tone(1200, 0.16, "sine", 0.08 * v, 0, 0.14); break;
      case "alert": this.tone(196, 0.5, "sawtooth", 0.18 * v, 180); this.tone(294, 0.5, "sawtooth", 0.12 * v, 270, 0.0); this.tone(196, 0.5, "sawtooth", 0.18 * v, 180, 0.55); break;
      case "beacon": this.tone(330, 0.6, "triangle", 0.2 * v, 440); this.tone(440, 0.6, "triangle", 0.15 * v, 550, 0.3); break;
      case "ageup": [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.35, "triangle", 0.16 * v, 0, i * 0.12)); break;
      case "victory": [523, 659, 784, 1046, 1318].forEach((f, i) => this.tone(f, 0.4, "triangle", 0.18 * v, 0, i * 0.14)); break;
      case "defeat": [392, 330, 262, 196].forEach((f, i) => this.tone(f, 0.5, "sawtooth", 0.12 * v, f * 0.9, i * 0.22)); break;
      case "lightning": this.noise(0.5, 6000, "highpass", 0.9 * v, 1, 0, 800); this.tone(70, 0.5, "sawtooth", 0.4 * v, 30); break;
      case "trap": this.noise(0.12, 2000, "bandpass", 0.5 * v, 2); this.tone(220, 0.15, "square", 0.2 * v, 80); break;
      case "ability": this.tone(392, 0.2, "triangle", 0.2 * v, 784); this.tone(587, 0.3, "triangle", 0.15 * v, 1174, 0.1); break;
      case "train": this.tone(880, 0.12, "triangle", 0.14 * v); this.tone(1175, 0.2, "triangle", 0.12 * v, 0, 0.09); break;
      case "garrison": this.tone(200, 0.1, "triangle", 0.12 * v, 150); break;
      case "trade": this.tone(1000, 0.08, "sine", 0.12 * v); this.tone(1500, 0.1, "sine", 0.1 * v, 0, 0.06); break;
    }
  }
}

const MIN_GAP: Record<string, number> = {
  chop: 0.14, mine: 0.14, farm: 0.4, berry: 0.3, sword: 0.07, hit: 0.07, arrow: 0.06, bolt: 0.12, build: 0.1, drop: 0.12, gold: 0.12,
  death: 0.1, move: 0.12, select: 0.04, destroy: 0.3, stoneimpact: 0.15, cannon: 0.2, ram: 0.2, heal: 0.25, oil: 0.3, gate: 0.4, alert: 3, beacon: 3, catapult: 0.3, ballista: 0.3,
};

export const sfx = new SfxEngine();
