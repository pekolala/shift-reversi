/**
 * Web Audio API による軽量シンセ効果音（外部音声ファイル不要）
 */

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.enabled = true;
  }

  ensureContext() {
    if (!this.enabled) return null;
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  playTone(freq, duration = 0.09, type = 'sine', gainVal = 0.08, delay = 0) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.01);
  }

  playPlace() {
    this.playTone(260, 0.07, 'triangle', 0.11);
    this.playTone(520, 0.05, 'sine', 0.05, 0.02);
  }

  playFlip(count = 1) {
    const steps = Math.min(count, 6);
    for (let i = 0; i < steps; i++) {
      this.playTone(380 + i * 55, 0.06, 'sine', 0.06, i * 0.035);
    }
  }

  playShift() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.22);
    gain.gain.setValueAtTime(0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  playCascade(count = 1) {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    const limit = Math.min(notes.length, Math.max(2, count));
    for (let i = 0; i < limit; i++) {
      this.playTone(notes[i], 0.14, 'triangle', 0.08, i * 0.06);
    }
  }

  playPass() {
    this.playTone(240, 0.12, 'sine', 0.07);
    this.playTone(190, 0.16, 'sine', 0.06, 0.09);
  }

  playGameOver() {
    [440, 554.37, 659.25, 880].forEach((freq, idx) => {
      this.playTone(freq, 0.22, 'triangle', 0.08, idx * 0.09);
    });
  }
}

export const soundEngine = new SoundEngine();
