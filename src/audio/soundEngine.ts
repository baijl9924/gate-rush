/**
 * 纯代码 WebAudio API 火场逃生沉浸音景合成器（零外部音频文件）：
 * - 建筑火灾声光警报（规律双鸣脉冲）
 * - 空间距离衰减的明火劈啪燃烧声
 * - 血氧偏低时的加速紧张心跳（lub-dub）
 * - 干粉灭火器高压喷射嘶嘶声
 * - 脚步声、水龙头水流、测门温轻敲/灼热嘶鸣、轰燃爆燃巨响、浓烟呛咳、119 消防车警笛！
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;

  private continuousInit = false;
  private fireGain: GainNode | null = null;
  private sprayGain: GainNode | null = null;

  private alarmTimer = 0;
  private heartTimer = 0;
  private stepTimer = 0;

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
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

  public unlock(): void {
    this.ensureContext();
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.muted) {
      this.silenceAll();
      this.cancelPA();
    }
    return this.muted;
  }

  private ensureContinuous(ctx: AudioContext): void {
    if (this.continuousInit) return;
    this.continuousInit = true;

    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99 * b0 + w * 0.08;
      b1 = 0.92 * b1 + w * 0.15;
      data[i] = (b0 + b1 + w * 0.12) * 0.5;
    }

    // 火焰轰鸣低通循环
    const fireSrc = ctx.createBufferSource();
    fireSrc.buffer = buf;
    fireSrc.loop = true;
    const fFilter = ctx.createBiquadFilter();
    fFilter.type = 'lowpass';
    fFilter.frequency.value = 340;
    const fGain = ctx.createGain();
    fGain.gain.value = 0.0001;
    fireSrc.connect(fFilter).connect(fGain).connect(ctx.destination);
    fireSrc.start();
    this.fireGain = fGain;

    // 干粉灭火器高压喷射高频白噪
    const spraySrc = ctx.createBufferSource();
    spraySrc.buffer = buf;
    spraySrc.loop = true;
    const sFilter = ctx.createBiquadFilter();
    sFilter.type = 'bandpass';
    sFilter.frequency.value = 1850;
    sFilter.Q.value = 0.65;
    const sGain = ctx.createGain();
    sGain.gain.value = 0.0001;
    spraySrc.connect(sFilter).connect(sGain).connect(ctx.destination);
    spraySrc.start();
    this.sprayGain = sGain;
  }

  private silenceAll(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.fireGain?.gain.setTargetAtTime(0.0001, now, 0.06);
    this.sprayGain?.gain.setTargetAtTime(0.0001, now, 0.05);
  }

  public syncAmbience(params: {
    active: boolean;
    alarmActive: boolean;
    nearestFireDist: number;
    oxygen: number;
    movingSpeed: number;
    crouching: boolean;
    spraying: boolean;
    dt: number;
  }): void {
    if (this.muted || !params.active) {
      this.silenceAll();
      return;
    }
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return;
    this.ensureContinuous(ctx);

    const now = ctx.currentTime;
    const dt = Math.min(0.1, Math.max(0, params.dt));

    // 1. 火焰近场空间轰鸣
    const fireProximity = Math.max(0, 1 - params.nearestFireDist / 12);
    this.fireGain?.gain.setTargetAtTime(0.004 + fireProximity * fireProximity * 0.14, now, 0.08);

    // 2. 干粉灭火器喷射声
    this.sprayGain?.gain.setTargetAtTime(params.spraying ? 0.13 : 0.0001, now, 0.04);

    // 3. 楼道消防警报声（克制清晰、营造真实紧迫感而不刺耳）
    if (params.alarmActive) {
      this.alarmTimer -= dt;
      if (this.alarmTimer <= 0) {
        this.alarmTimer = 2.4;
        this.playTone(960, 1180, 0.16, 'sawtooth', 0.028, 0);
        this.playTone(960, 1180, 0.16, 'sawtooth', 0.025, 0.24);
      }
    }

    // 4. 紧张心跳声（血氧低于 65% 时自动加速！）
    if (params.oxygen < 68) {
      const rate = 0.42 + (params.oxygen / 68) * 0.5;
      this.heartTimer -= dt;
      if (this.heartTimer <= 0) {
        this.heartTimer = rate;
        this.playTone(72, 42, 0.09, 'sine', 0.08, 0);
        this.playTone(62, 38, 0.11, 'sine', 0.06, 0.14);
      }
    }

    // 5. 脚步声
    if (params.movingSpeed > 0.5) {
      this.stepTimer -= dt;
      if (this.stepTimer <= 0) {
        this.stepTimer = params.crouching ? 0.52 : 0.36;
        this.playTone(params.crouching ? 95 : 130, 48, 0.055, 'triangle', params.crouching ? 0.024 : 0.038, 0);
      }
    }
  }

  private playTone(
    f0: number,
    f1: number,
    dur: number,
    type: OscillatorType,
    vol: number,
    delay = 0
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t0);
    if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  public playWaterSplash(): void {
    this.playTone(420, 780, 0.14, 'sine', 0.07, 0);
    this.playTone(580, 960, 0.16, 'triangle', 0.06, 0.08);
  }

  public playDoorTestCool(): void {
    this.playTone(210, 140, 0.08, 'triangle', 0.08, 0);
    this.playTone(540, 720, 0.12, 'sine', 0.065, 0.1);
  }

  public playDoorTestHot(): void {
    // 高温灼烫嘶响 + 紧急双警音
    this.playTone(1480, 620, 0.24, 'sawtooth', 0.085, 0);
    this.playTone(480, 320, 0.18, 'square', 0.06, 0.08);
  }

  public playDoorOpen(): void {
    this.playTone(180, 95, 0.22, 'sawtooth', 0.055, 0);
  }

  public playDoorSeal(): void {
    this.playTone(320, 480, 0.12, 'triangle', 0.075, 0);
    this.playTone(480, 680, 0.16, 'triangle', 0.075, 0.1);
  }

  public playBackdraft(): void {
    // 震撼轰燃爆燃冲击波！
    this.playTone(140, 28, 0.55, 'sawtooth', 0.18, 0);
    this.playTone(320, 52, 0.45, 'square', 0.12, 0.02);
  }

  public playElevatorTrap(): void {
    this.playTone(620, 140, 0.35, 'sawtooth', 0.09, 0);
    this.playTone(240, 90, 0.25, 'square', 0.08, 0.2);
  }

  public playAlarmPull(): void {
    this.playTone(1650, 900, 0.1, 'square', 0.065, 0);
    this.playTone(1040, 1420, 0.25, 'sawtooth', 0.075, 0.1);
  }

  public playPickup(): void {
    this.playTone(340, 560, 0.12, 'triangle', 0.08, 0);
  }

  public playFireExtinguished(): void {
    this.playTone(520, 880, 0.18, 'triangle', 0.09, 0);
    this.playTone(880, 1180, 0.22, 'triangle', 0.085, 0.12);
  }

  public playCough(): void {
    this.playTone(185, 110, 0.11, 'sawtooth', 0.055, 0);
    this.playTone(165, 95, 0.12, 'sawtooth', 0.05, 0.15);
  }

  public playCall119(): void {
    this.playTone(740, 980, 0.25, 'sine', 0.08, 0);
    this.playTone(980, 740, 0.25, 'sine', 0.08, 0.26);
  }

  public playWakeRoommate(): void {
    this.playTone(440, 620, 0.12, 'triangle', 0.08, 0);
    this.playTone(620, 880, 0.16, 'triangle', 0.08, 0.1);
  }

  public playDoorClose(): void {
    this.playTone(150, 65, 0.14, 'triangle', 0.09, 0);
  }

  public playBlockedDoor(): void {
    this.playTone(120, 72, 0.09, 'sawtooth', 0.08, 0);
    this.playTone(110, 64, 0.11, 'sawtooth', 0.08, 0.11);
  }

  public playPowerOutage(): void {
    // 空气开关跳闸巨响 + 电流骤降嗡鸣
    this.playTone(190, 42, 0.38, 'sawtooth', 0.14, 0);
    this.playTone(60, 26, 0.55, 'sine', 0.11, 0.04);
  }

  public playFlashlightClick(): void {
    this.playTone(1200, 680, 0.04, 'square', 0.045, 0);
  }

  public playWaveHorn(): void {
    // 远处消防车鸣笛回响！
    this.playTone(620, 860, 0.22, 'sawtooth', 0.055, 0);
    this.playTone(860, 620, 0.24, 'sawtooth', 0.055, 0.23);
  }

  public playSparkZap(): void {
    // 锂电池短路高压电火花爆裂噼啪声！
    this.playTone(1850, 420, 0.07, 'sawtooth', 0.09, 0);
    this.playTone(2200, 650, 0.06, 'square', 0.075, 0.14);
    this.playTone(1650, 320, 0.09, 'sawtooth', 0.095, 0.26);
  }

  public playIgnitionWhoosh(): void {
    // 明火瞬间爆燃蔓延的低频烈焰冲击声！
    this.playTone(190, 52, 0.42, 'sawtooth', 0.14, 0);
    this.playTone(340, 110, 0.35, 'triangle', 0.09, 0.04);
  }

  public playRescueSiren(): void {
    // 消防云梯车抵达警笛双鸣
    this.playTone(660, 940, 0.34, 'sine', 0.07, 0);
    this.playTone(940, 660, 0.36, 'sine', 0.07, 0.34);
    this.playTone(660, 940, 0.34, 'sine', 0.06, 0.72);
  }

  public playBreakerPull(): void {
    this.playTone(320, 90, 0.12, 'square', 0.11, 0);
    this.playTone(140, 50, 0.18, 'triangle', 0.09, 0.08);
  }

  public playWaterShock(): void {
    // 强电弧触电滋滋声 + 爆闪低频轰鸣
    this.playTone(2100, 320, 0.18, 'sawtooth', 0.15, 0);
    this.playTone(160, 34, 0.45, 'square', 0.14, 0.02);
    this.playTone(1700, 480, 0.22, 'sawtooth', 0.11, 0.14);
  }

  public playNeighborKnock(): void {
    this.playTone(240, 140, 0.06, 'triangle', 0.09, 0);
    this.playTone(260, 150, 0.06, 'triangle', 0.09, 0.1);
    this.playTone(540, 780, 0.16, 'sine', 0.07, 0.2);
  }

  public playCeilingWarn(): void {
    this.playTone(980, 420, 0.18, 'sawtooth', 0.07, 0);
    this.playTone(760, 360, 0.15, 'triangle', 0.06, 0.16);
  }

  public playCeilingCrash(): void {
    this.playTone(180, 40, 0.32, 'sawtooth', 0.14, 0);
    this.playTone(620, 180, 0.22, 'square', 0.08, 0.03);
  }

  public playCctvStatic(): void {
    // 监控信号受热中断瞬间的刺耳短促电流雪花噪点
    this.playTone(2400, 140, 0.14, 'sawtooth', 0.085, 0);
    this.playTone(880, 60, 0.2, 'square', 0.06, 0.06);
  }

  public playPhoneVibrate(): void {
    // 凌晨手机贴在木床板上的逼真双连震动（嗡—嗡—）+ 微信清脆提示音！
    this.playTone(138, 128, 0.14, 'sawtooth', 0.07, 0);
    this.playTone(138, 128, 0.14, 'sawtooth', 0.07, 0.19);
    this.playTone(1175, 1568, 0.085, 'sine', 0.065, 0.02);
  }

  public playWechatPing(): void {
    this.playTone(1046, 1396, 0.07, 'sine', 0.055, 0);
    this.playTone(138, 126, 0.1, 'triangle', 0.055, 0.03);
  }

  public speakEmergencyPA(text: string): void {
    if (this.muted || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'zh-CN';
      utter.rate = 1.15;
      utter.pitch = 1.02;
      utter.volume = 0.72;
      window.speechSynthesis.speak(utter);
    } catch {
      // 浏览器禁用语音合成时静默降级，纯靠 WebAudio 与视觉呈现
    }
  }

  public cancelPA(): void {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }

  public playWin(): void {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
      this.playTone(f, f, 0.24, 'triangle', 0.095, idx * 0.085);
    });
  }

  public playFail(): void {
    this.playTone(290, 140, 0.45, 'sawtooth', 0.08, 0);
    this.playTone(190, 85, 0.55, 'sine', 0.09, 0.25);
  }
}

export const soundEngine = new SoundEngine();
