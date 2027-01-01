/**
 * Reusable Procedural Foley Audio Synthesizer (AlpenCore SDK).
 * Zero external audio files — generates differentiated physical impacts (rubber,
 * steel, timber, granite, snow, pulse core), pickup chimes, damage thuds, and
 * subtle UI confirmations using Web Audio API. Gracefully no-ops in Node/headless.
 */
import { getMaterial, type PhysicalMaterialId } from './materials';

const CHIME_SCALE = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66];

export class FoleySynth {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private muted = false;
  private lastImpactTime = 0;
  private voiceCounter = 0;

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(mute: boolean): void {
    this.muted = mute;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(mute ? 0 : 0.36, this.ctx.currentTime, 0.03);
    }
  }

  toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  get isReady(): boolean {
    return this.ctx !== null && this.ctx.state === 'running';
  }

  unlock(): void {
    if (typeof window === 'undefined') return;
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      const ctx = new AudioCtx();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.36;
      master.connect(ctx.destination);
      this.masterGain = master;

      // Deterministic pseudo-random noise buffer (0.4s) for zero external dependencies
      const len = Math.floor(ctx.sampleRate * 0.4);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      let s = 0x1337beef;
      for (let i = 0; i < len; i++) {
        s = (s * 1664525 + 1013904223) >>> 0;
        data[i] = (s / 0xffffffff) * 2 - 1;
      }
      this.noiseBuf = buf;
    } catch {
      // Blocked / headless environment safely ignored
    }
  }

  /**
   * Plays a velocity-scaled physical collision sound differentiated by material.
   * `intensity`: 0..1 normalized impact speed.
   */
  playImpact(materialId: PhysicalMaterialId, intensity = 0.6): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    // Rate-limit dense pile collisions so Web Audio stays crisp and low-CPU
    if (now - this.lastImpactTime < 0.032) return;
    this.lastImpactTime = now;

    const clamped = Math.max(0.08, Math.min(1, Number.isFinite(intensity) ? intensity : 0.5));
    const mat = getMaterial(materialId);
    const prof = mat.audio;

    // Slight deterministic pitch spread so repeated impacts sound organic
    this.voiceCounter = (this.voiceCounter + 1) % 11;
    const pitchJitter = 0.94 + (this.voiceCounter / 11) * 0.14;
    const toneVol = (1 - prof.noiseMix * 0.72) * clamped * 0.28;

    if (toneVol > 0.01) {
      const osc = this.ctx.createOscillator();
      osc.type = prof.waveform;
      const f0 = prof.baseFreqHz * pitchJitter * (0.9 + clamped * 0.28);
      osc.frequency.setValueAtTime(f0, now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, f0 * 0.58), now + prof.decaySec);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(toneVol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + prof.decaySec);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + prof.decaySec + 0.02);

      // Subtle upper harmonic gives metallic/wooden realism without expensive convolution
      if (prof.harmonicRatio > 1.25 && clamped > 0.25) {
        const over = this.ctx.createOscillator();
        over.type = 'sine';
        over.frequency.setValueAtTime(f0 * prof.harmonicRatio, now);
        const og = this.ctx.createGain();
        og.gain.setValueAtTime(toneVol * 0.32, now);
        og.gain.exponentialRampToValueAtTime(0.001, now + prof.decaySec * 0.72);
        over.connect(og);
        og.connect(this.masterGain);
        over.start(now);
        over.stop(now + prof.decaySec * 0.75);
      }
    }

    if (prof.noiseMix > 0.05 && this.noiseBuf) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = prof.noiseFreqHz * pitchJitter;
      filter.Q.value = prof.noiseQ;

      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(prof.noiseMix * clamped * 0.24, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + prof.decaySec * 0.85);

      src.connect(filter);
      filter.connect(ng);
      ng.connect(this.masterGain);
      src.start(now);
      src.stop(now + prof.decaySec);
    }
  }

  playPickup(combo = 1): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const idx = Math.max(0, Math.min(CHIME_SCALE.length - 1, combo - 1));
    const base = CHIME_SCALE[idx];

    [1, 1.5].forEach((ratio, i) => {
      const osc = this.ctx!.createOscillator();
      osc.type = i === 0 ? 'triangle' : 'sine';
      const t = now + i * 0.04;
      osc.frequency.setValueAtTime(base * ratio, t);
      const gain = this.ctx!.createGain();
      gain.gain.setValueAtTime(i === 0 ? 0.16 : 0.08, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(t);
      osc.stop(t + 0.24);
    });
  }

  playDamage(): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(165, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.24);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 520;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.28);
  }

  playUiTick(): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.exponentialRampToValueAtTime(660, now + 0.045);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  dispose(): void {
    try {
      void this.ctx?.close();
    } catch {
      // ignore
    }
    this.ctx = null;
    this.masterGain = null;
    this.noiseBuf = null;
  }
}
