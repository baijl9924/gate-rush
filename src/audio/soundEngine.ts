/**
 * 纯代码 WebAudio API 赛博 Synthwave 音画同步合成器（零外部音频文件）：
 * - 实时暴露 beatPulse (0..1)，每一拍底鼓同步驱动 3D GPU 光纤电路板与巨型霓虹环律动！
 * - 量子涡轮推进嗡鸣 + 数据风啸 + 电弧雨声
 * - 136–156 BPM 赛博 Synthwave 节拍器 + 全套科幻粒子音效（擦肩多普勒、液冷晶体、全息电猫、防火墙告警、200 OK 胜利和弦）
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;

  private motorRunning = false;
  private motorOsc: OscillatorNode | null = null;
  private motorGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private rainGain: GainNode | null = null;

  private beatStep = 0;
  private beatAccum = 0;
  private beatPulse = 0; // 0..1 供 3D 渲染器实时读取实现音画共振！

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      try {
        this.ctx = new AudioCtx();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) this.silenceContinuous();
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  public unlock(): void {
    this.ensureContext();
  }

  public getBeatPulse(): number {
    return this.beatPulse;
  }

  private ensureContinuousNodes(ctx: AudioContext): void {
    if (this.motorRunning) return;
    this.motorRunning = true;

    const osc = ctx.createOscillator();
    const motorFilter = ctx.createBiquadFilter();
    const mGain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.value = 110;
    motorFilter.type = 'lowpass';
    motorFilter.frequency.value = 380;
    mGain.gain.value = 0.0001;
    osc.connect(motorFilter).connect(mGain).connect(ctx.destination);
    osc.start();
    this.motorOsc = osc;
    this.motorGain = mGain;

    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + w * 0.04;
      b1 = 0.985 * b1 + w * 0.06;
      b2 = 0.95 * b2 + w * 0.1;
      data[i] = (b0 + b1 + b2 + w * 0.08) * 0.45;
    }

    const windSrc = ctx.createBufferSource();
    windSrc.buffer = buf;
    windSrc.loop = true;
    const wFilter = ctx.createBiquadFilter();
    wFilter.type = 'bandpass';
    wFilter.frequency.value = 600;
    wFilter.Q.value = 0.9;
    const wGain = ctx.createGain();
    wGain.gain.value = 0.0001;
    windSrc.connect(wFilter).connect(wGain).connect(ctx.destination);
    windSrc.start();
    this.windFilter = wFilter;
    this.windGain = wGain;

    const rainSrc = ctx.createBufferSource();
    rainSrc.buffer = buf;
    rainSrc.loop = true;
    const rFilter = ctx.createBiquadFilter();
    rFilter.type = 'highpass';
    rFilter.frequency.value = 1600;
    const rGain = ctx.createGain();
    rGain.gain.value = 0.0001;
    rainSrc.connect(rFilter).connect(rGain).connect(ctx.destination);
    rainSrc.start();
    this.rainGain = rGain;
  }

  private silenceContinuous(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.motorGain?.gain.setTargetAtTime(0.0001, now, 0.06);
    this.windGain?.gain.setTargetAtTime(0.0001, now, 0.06);
    this.rainGain?.gain.setTargetAtTime(0.0001, now, 0.06);
  }

  public syncRideAudio(params: {
    active: boolean;
    speedMps: number;
    boosting: boolean;
    fever: boolean;
    urgent: boolean;
    realm: 'emerald' | 'neonrain' | 'inferno';
    dt: number;
  }): void {
    const dt = Math.min(0.1, Math.max(0, params.dt));
    // 衰减视觉律动脉冲
    this.beatPulse = Math.max(0, this.beatPulse - dt * 3.8);

    const bpm = params.urgent ? 156 : params.fever || params.boosting ? 148 : 136;
    const stepDur = 60 / bpm / 4;
    this.beatAccum += dt;
    let stepped = false;
    if (this.beatAccum >= stepDur) {
      this.beatAccum -= stepDur;
      stepped = true;
      if (this.beatStep % 4 === 0) {
        this.beatPulse = 1.0; // 静音或预览模式也同步提供 3D 音画律动脉冲！
      }
      this.beatStep = (this.beatStep + 1) % 32;
    }

    if (this.muted || !params.active) {
      this.silenceContinuous();
      return;
    }
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return;
    this.ensureContinuousNodes(ctx);

    const now = ctx.currentTime;
    const speedNorm = Math.max(0, Math.min(1.5, (params.speedMps - 10) / 30));

    // 量子光梭离子推进器低鸣
    const targetFreq = 86 + speedNorm * 175 + (params.boosting ? 95 : 0);
    this.motorOsc?.frequency.setTargetAtTime(targetFreq, now, 0.05);
    this.motorGain?.gain.setTargetAtTime(0.015 + speedNorm * 0.014, now, 0.08);

    this.windFilter?.frequency.setTargetAtTime(
      480 + speedNorm * 1050 + (params.boosting ? 600 : 0),
      now,
      0.06
    );
    this.windGain?.gain.setTargetAtTime(
      0.01 + speedNorm * 0.028 + (params.boosting ? 0.036 : 0),
      now,
      0.07
    );

    this.rainGain?.gain.setTargetAtTime(params.realm === 'neonrain' ? 0.034 : 0.0001, now, 0.12);

    if (stepped) {
      this.playBeatStep(ctx, (this.beatStep + 31) % 32, params.fever || params.boosting, params.urgent);
    }
  }

  private playBeatStep(ctx: AudioContext, step: number, intense: boolean, urgent: boolean): void {
    const now = ctx.currentTime;
    if (step % 4 === 0) {
      const kick = ctx.createOscillator();
      const kg = ctx.createGain();
      kick.type = 'sine';
      kick.frequency.setValueAtTime(145, now);
      kick.frequency.exponentialRampToValueAtTime(40, now + 0.095);
      kg.gain.setValueAtTime(intense ? 0.1 : 0.078, now);
      kg.gain.exponentialRampToValueAtTime(0.0001, now + 0.115);
      kick.connect(kg).connect(ctx.destination);
      kick.start(now);
      kick.stop(now + 0.125);
    }

    if (step % 4 === 2) {
      const hat = ctx.createOscillator();
      const hg = ctx.createGain();
      hat.type = 'square';
      hat.frequency.setValueAtTime(urgent ? 1020 : 840, now);
      hg.gain.setValueAtTime(intense ? 0.022 : 0.014, now);
      hg.gain.exponentialRampToValueAtTime(0.0001, now + 0.032);
      hat.connect(hg).connect(ctx.destination);
      hat.start(now);
      hat.stop(now + 0.04);
    }

    // D 小调赛博 Synthwave 滚动贝斯（Dm - Bb - C - Am）
    if (step % 2 === 0) {
      const bar = Math.floor(step / 8);
      const roots = [73.42, 58.27, 65.41, 110.0];
      const oct = step % 4 === 2 ? 2 : 1;
      const freq = roots[bar % 4] * oct;

      const bass = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const bg = ctx.createGain();
      bass.type = 'sawtooth';
      bass.frequency.setValueAtTime(freq, now);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(intense ? 920 : 520, now);
      bg.gain.setValueAtTime(intense ? 0.048 : 0.034, now);
      bg.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
      bass.connect(filter).connect(bg).connect(ctx.destination);
      bass.start(now);
      bass.stop(now + 0.12);
    }

    if ((intense || urgent) && step % 2 === 1) {
      const arp = [587.33, 698.46, 880.0, 1046.5, 880.0, 698.46, 659.25, 880.0];
      const note = arp[step % arp.length];
      const lead = ctx.createOscillator();
      const lg = ctx.createGain();
      lead.type = 'triangle';
      lead.frequency.setValueAtTime(note, now);
      lg.gain.setValueAtTime(0.026, now);
      lg.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
      lead.connect(lg).connect(ctx.destination);
      lead.start(now);
      lead.stop(now + 0.1);
    }
  }

  private playTone(
    freq: number,
    endFreq: number,
    dur: number,
    type: OscillatorType,
    vol: number,
    delay = 0
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + dur);
    }
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  public playNearMiss(combo: number, isFirewall = false): void {
    const pitchBoost = Math.min(10, combo) * 62;
    this.playTone(540, 160, 0.15, 'sawtooth', 0.052, 0);
    this.playTone(580 + pitchBoost, 920 + pitchBoost, 0.14, 'triangle', 0.095, 0.025);
    if (isFirewall) {
      this.playTone(170, 145, 0.2, 'sawtooth', 0.055, 0.01);
    }
  }

  public playBoostStart(): void {
    this.playTone(210, 1180, 0.34, 'sawtooth', 0.085, 0);
    this.playTone(420, 1560, 0.28, 'triangle', 0.065, 0.04);
  }

  public playJump(): void {
    this.playTone(280, 720, 0.13, 'triangle', 0.085, 0);
  }

  public playLand(): void {
    this.playTone(165, 62, 0.085, 'sine', 0.085, 0);
  }

  public playGlitchVault(): void {
    // 赛博电音喵 + 跃迁和弦
    this.playTone(760, 1180, 0.1, 'sine', 0.075, 0);
    this.playTone(1180, 680, 0.12, 'triangle', 0.07, 0.09);
    this.playTone(980, 1480, 0.18, 'triangle', 0.08, 0.11);
  }

  public playPickupCrystal(): void {
    this.playTone(680, 1020, 0.09, 'triangle', 0.09, 0);
    this.playTone(1020, 1540, 0.16, 'triangle', 0.095, 0.07);
  }

  public playPickupRoot(): void {
    this.playTone(523, 659, 0.09, 'triangle', 0.09, 0);
    this.playTone(659, 784, 0.09, 'triangle', 0.09, 0.07);
    this.playTone(784, 1175, 0.2, 'triangle', 0.1, 0.14);
  }

  public playFeverStart(): void {
    [587.33, 739.99, 880, 1174.66].forEach((f, idx) => {
      this.playTone(f, f * 1.03, 0.16, 'sawtooth', 0.065, idx * 0.05);
    });
  }

  public playCrash(): void {
    this.playTone(980, 190, 0.26, 'sawtooth', 0.08, 0);
    this.playTone(125, 36, 0.28, 'square', 0.12, 0.02);
  }

  public playSmash(): void {
    this.playTone(300, 780, 0.15, 'square', 0.07, 0);
    this.playTone(600, 1240, 0.14, 'triangle', 0.08, 0.05);
  }

  public playBlockPenalty(): void {
    this.playTone(440, 320, 0.14, 'square', 0.065, 0);
    this.playTone(320, 220, 0.18, 'square', 0.065, 0.14);
  }

  public playFinishWin(): void {
    [587.33, 739.99, 880, 1174.66, 1479.98].forEach((f, idx) => {
      this.playTone(f, f, 0.24, 'triangle', 0.1, idx * 0.07);
    });
  }

  public playFinishTimeout(): void {
    for (let i = 0; i < 3; i++) {
      this.playTone(420, 210, 0.18, 'sawtooth', 0.075, i * 0.2);
    }
  }
}

export const soundEngine = new SoundEngine();
