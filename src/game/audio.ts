export class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private shieldOsc: OscillatorNode | null = null;
  private shieldGain: GainNode | null = null;
  private boostOsc: OscillatorNode | null = null;
  private boostGain: GainNode | null = null;
  private beatTimer = 0;
  private beatStep = 0;

  public unlock(): void {
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.createNoiseBuffer();
      this.setupLoops();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.muted && this.ctx) {
      this.setShieldHum(false);
      this.setBoostHum(false);
    }
    return this.muted;
  }

  private createNoiseBuffer(): void {
    if (!this.ctx) return;
    const len = this.ctx.sampleRate * 1.2;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buf;
  }

  private setupLoops(): void {
    if (!this.ctx) return;

    // Continuous subtle shield forcefield hum
    this.shieldOsc = this.ctx.createOscillator();
    this.shieldOsc.type = 'triangle';
    this.shieldOsc.frequency.value = 118;
    const shFilter = this.ctx.createBiquadFilter();
    shFilter.type = 'lowpass';
    shFilter.frequency.value = 420;
    this.shieldGain = this.ctx.createGain();
    this.shieldGain.gain.value = 0;
    this.shieldOsc.connect(shFilter);
    shFilter.connect(this.shieldGain);
    this.shieldGain.connect(this.ctx.destination);
    this.shieldOsc.start();

    // Continuous booster turbine drone
    this.boostOsc = this.ctx.createOscillator();
    this.boostOsc.type = 'sawtooth';
    this.boostOsc.frequency.value = 92;
    const bFilter = this.ctx.createBiquadFilter();
    bFilter.type = 'bandpass';
    bFilter.frequency.value = 340;
    bFilter.Q.value = 1.4;
    this.boostGain = this.ctx.createGain();
    this.boostGain.gain.value = 0;
    this.boostOsc.connect(bFilter);
    bFilter.connect(this.boostGain);
    this.boostGain.connect(this.ctx.destination);
    this.boostOsc.start();
  }

  public setShieldHum(active: boolean): void {
    if (!this.ctx || !this.shieldGain || !this.shieldOsc) return;
    const now = this.ctx.currentTime;
    const target = active && !this.muted ? 0.05 : 0;
    this.shieldGain.gain.setTargetAtTime(target, now, 0.04);
    this.shieldOsc.frequency.setTargetAtTime(active ? 132 : 95, now, 0.06);
  }

  public setBoostHum(active: boolean): void {
    if (!this.ctx || !this.boostGain || !this.boostOsc) return;
    const now = this.ctx.currentTime;
    const target = active && !this.muted ? 0.075 : 0;
    this.boostGain.gain.setTargetAtTime(target, now, 0.08);
    this.boostOsc.frequency.setTargetAtTime(active ? 156 : 75, now, 0.12);
  }

  public tickChaseBeat(dt: number, urgency: number, active: boolean): void {
    if (!active || this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const bpm = 118 + urgency * 34;
    const interval = 60 / bpm / 2; // eighth notes
    this.beatTimer += dt;
    if (this.beatTimer >= interval) {
      this.beatTimer -= interval;
      const step = this.beatStep % 8;
      this.beatStep++;

      const now = this.ctx.currentTime;
      if (step === 0 || step === 4 || (urgency > 0.6 && step === 6)) {
        // Low muted chase kick
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(102, now);
        osc.frequency.exponentialRampToValueAtTime(38, now + 0.09);
        gain.gain.setValueAtTime(0.065 + urgency * 0.03, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + 0.13);
      } else if ((step === 2 || step === 6) && this.noiseBuffer) {
        // Crisp hi-hat pulse
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const hp = this.ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 6200;
        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.016 + urgency * 0.014, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
        src.connect(hp);
        hp.connect(gain);
        gain.connect(this.ctx.destination);
        src.start(now);
        src.stop(now + 0.05);
      }
    }
  }

  public playFootstep(boosted: boolean): void {
    if (this.muted || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'bandpass';
    lp.frequency.value = boosted ? 440 : 280;
    lp.Q.value = 1.2;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(boosted ? 0.095 : 0.06, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    src.connect(lp);
    lp.connect(g);
    g.connect(this.ctx.destination);
    src.start(now, Math.random() * 0.5, 0.065);
  }

  public playJump(): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.14);
    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  public playAimWarning(): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    // Sharp metallic cocking / laser lock double-chirp
    [0, 0.09].forEach((offset, idx) => {
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(idx === 0 ? 920 : 1280, now + offset);
      osc.frequency.exponentialRampToValueAtTime(idx === 0 ? 1100 : 1520, now + offset + 0.06);
      g.gain.setValueAtTime(0.045, now + offset);
      g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.07);
      osc.connect(g);
      g.connect(this.ctx!.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.075);
    });
  }

  public playGunshot(distance: number): void {
    if (this.muted || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const att = Math.max(0.28, Math.min(1.0, 1 - distance / 90));

    // Punchy gunshot crack (noise burst)
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1450, now);
    bp.frequency.exponentialRampToValueAtTime(320, now + 0.18);
    bp.Q.value = 0.7;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.32 * att, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.ctx.destination);
    src.start(now, 0, 0.25);

    // Low cannon thump
    const osc = this.ctx.createOscillator();
    const og = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(180, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.12);
    og.gain.setValueAtTime(0.22 * att, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    osc.connect(og);
    og.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  public playShieldBlock(perfect: boolean): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;

    // Metallic ricochet ping
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    const startF = perfect ? 1480 : 940;
    osc.frequency.setValueAtTime(startF, now);
    osc.frequency.exponentialRampToValueAtTime(perfect ? 620 : 280, now + 0.22);
    g.gain.setValueAtTime(perfect ? 0.24 : 0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.27);

    if (perfect) {
      // Shimmer chord harmonic for perfect parry
      [1100, 1650].forEach((freq) => {
        const o2 = this.ctx!.createOscillator();
        const g2 = this.ctx!.createGain();
        o2.type = 'sine';
        o2.frequency.setValueAtTime(freq, now);
        o2.frequency.exponentialRampToValueAtTime(freq * 1.15, now + 0.28);
        g2.gain.setValueAtTime(0.09, now);
        g2.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
        o2.connect(g2);
        g2.connect(this.ctx!.destination);
        o2.start(now);
        o2.stop(now + 0.31);
      });
    }
  }

  public playShieldBreak(): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(85, now + 0.42);
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.44);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.45);
  }

  public playBoostActivate(): void {
    if (this.muted || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    // Turbine ignition whoosh
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(220, now);
    bp.frequency.exponentialRampToValueAtTime(1600, now + 0.35);
    bp.Q.value = 1.6;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.02, now);
    ng.gain.linearRampToValueAtTime(0.26, now + 0.14);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.65);
    src.connect(bp);
    bp.connect(ng);
    ng.connect(this.ctx.destination);
    src.start(now, 0, 0.7);

    // Rising power sweep
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.32);
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.42);
  }

  public playBoostReady(): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    [523.25, 659.25, 783.99].forEach((freq, i) => {
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + i * 0.08);
      g.gain.setValueAtTime(0.1, now + i * 0.08);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.08 + 0.25);
      osc.connect(g);
      g.connect(this.ctx!.destination);
      osc.start(now + i * 0.08);
      osc.stop(now + i * 0.08 + 0.26);
    });
  }

  public playHit(): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.28);
    g.gain.setValueAtTime(0.26, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.31);
  }

  public playPickup(): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    [660, 990].forEach((f, i) => {
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now + i * 0.06);
      g.gain.setValueAtTime(0.12, now + i * 0.06);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.06 + 0.2);
      osc.connect(g);
      g.connect(this.ctx!.destination);
      osc.start(now + i * 0.06);
      osc.stop(now + i * 0.06 + 0.22);
    });
  }

  public playVictory(): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    [440, 554.37, 659.25, 880].forEach((f, i) => {
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now + i * 0.1);
      g.gain.setValueAtTime(0.14, now + i * 0.1);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.1 + 0.45);
      osc.connect(g);
      g.connect(this.ctx!.destination);
      osc.start(now + i * 0.1);
      osc.stop(now + i * 0.1 + 0.48);
    });
  }

  public dispose(): void {
    try {
      this.shieldOsc?.stop();
      this.boostOsc?.stop();
      this.ctx?.close();
    } catch {
      // ignore
    }
  }
}
