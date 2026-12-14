/** Синтезированные звуки (WebAudio) — без внешних файлов. */
export class Sfx {
  private ctx: AudioContext | null = null;
  private noise: AudioBuffer | null = null;
  private master: GainNode | null = null;
  muted = false;

  init() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") void this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);
    const len = this.ctx.sampleRate;
    this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }

  private tone(type: OscillatorType, f0: number, f1: number, dur: number, vol: number, delay = 0) {
    if (!this.ctx || !this.master || this.muted) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private hiss(dur: number, vol: number, f0: number, f1: number, q = 1, delay = 0) {
    if (!this.ctx || !this.master || !this.noise || this.muted) return;
    const t = this.ctx.currentTime + delay;
    const s = this.ctx.createBufferSource();
    s.buffer = this.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = "bandpass";
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f).connect(g).connect(this.master);
    s.start(t, Math.random() * 0.5);
    s.stop(t + dur + 0.02);
  }

  shoot() {
    this.tone("sawtooth", 1100, 140, 0.11, 0.12);
    this.tone("square", 2200, 400, 0.05, 0.05);
    this.hiss(0.08, 0.18, 6000, 1500, 0.8);
  }
  hit() {
    this.tone("triangle", 900, 600, 0.04, 0.1);
  }
  crit() {
    this.tone("triangle", 1500, 1900, 0.09, 0.14);
  }
  kill() {
    this.hiss(0.35, 0.35, 2500, 300, 0.7);
    this.tone("sine", 300, 70, 0.25, 0.2);
  }
  hurt() {
    this.tone("sine", 150, 50, 0.3, 0.45);
    this.hiss(0.2, 0.25, 800, 200, 0.5);
  }
  shock() {
    this.tone("sawtooth", 90, 600, 0.5, 0.25);
    this.tone("square", 1800, 60, 0.7, 0.14);
    this.hiss(0.7, 0.35, 5000, 200, 0.4);
  }
  reload() {
    this.tone("square", 500, 300, 0.05, 0.1);
    this.tone("square", 700, 900, 0.06, 0.1, 0.9);
    this.tone("sine", 200, 800, 0.8, 0.06, 0.1);
  }
  empty() {
    this.tone("square", 300, 250, 0.05, 0.08);
  }
  enemyShot() {
    this.hiss(0.25, 0.22, 700, 1800, 2);
  }
  slam() {
    this.tone("sine", 120, 35, 0.5, 0.5);
    this.hiss(0.5, 0.4, 1500, 100, 0.6);
  }
  spawn() {
    this.hiss(0.4, 0.12, 400, 1500, 1.5);
  }
  pickup() {
    this.tone("sine", 600, 1200, 0.15, 0.15);
    this.tone("sine", 900, 1600, 0.15, 0.12, 0.08);
  }
  wave() {
    this.tone("sawtooth", 220, 220, 0.5, 0.15);
    this.tone("sawtooth", 330, 330, 0.5, 0.12, 0.15);
    this.tone("sawtooth", 440, 440, 0.7, 0.12, 0.3);
  }
  boss() {
    this.tone("sawtooth", 80, 60, 1.4, 0.3);
    this.tone("square", 120, 90, 1.4, 0.15);
  }
  jump() {
    this.hiss(0.12, 0.08, 500, 900, 1);
  }
  step() {
    this.hiss(0.09, 0.07, 1200, 500, 1);
  }
  over() {
    this.tone("sawtooth", 300, 40, 1.4, 0.3);
  }
}
