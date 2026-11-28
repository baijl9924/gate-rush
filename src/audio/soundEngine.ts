import type { LevelId, SimEvent } from '../sim/types';

/**
 * 零外部音频资源的纯 WebAudio 合成音效 + 身临其境校园环境音景引擎：
 * - 事件音效：哨声、上课铃、校巴喇叭、猫叫、潮汐流光、切灯提示；
 * - 持续环境音景：晨风与清晨鸟鸣（第1关）/ 雨滴淅沥与偶发闷雷（第2关）/ 秋风与轻盈校园噪底（第3关）；
 * - 拥堵催促喇叭：东西主路排长队时偶发克制短鸣，还原早八校门口真实听觉压迫感。
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;

  // 环境音景节点
  private ambientSource: AudioBufferSourceNode | null = null;
  private ambientFilter: BiquadFilterNode | null = null;
  private ambientGain: GainNode | null = null;
  private ambientTheme: 'sunny' | 'rainy' | 'holiday' | null = null;
  private ambientRunning = false;
  private lastBirdTime = 0;
  private lastCongestionHornTime = 0;

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(mute: boolean): void {
    this.muted = mute;
    this.syncAmbientVolume();
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    this.syncAmbientVolume();
    return this.muted;
  }

  public unlock(): void {
    if (typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {
        // 忽略移动端尚未交互前的 resume 拒绝
      });
    }
  }

  private getContext(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx) this.unlock();
    if (!this.ctx || this.ctx.state !== 'running') return null;
    return this.ctx;
  }

  /**
   * 同步场景环境音景（开局自动渐变淡入，暂停/静音或结束柔和淡出）。
   */
  public syncAmbience(
    levelId: LevelId,
    active: boolean,
    ewCongested = false
  ): void {
    const theme = levelId === 'rainy' ? 'rainy' : levelId === 'holiday' ? 'holiday' : 'sunny';
    this.ambientRunning = active;

    if (!active || this.muted) {
      this.syncAmbientVolume();
      return;
    }

    const ctx = this.getContext();
    if (!ctx) return;

    if (!this.ambientSource || !this.ambientFilter || !this.ambientGain) {
      this.setupAmbientLoop(ctx);
    }

    if (this.ambientTheme !== theme && this.ambientFilter) {
      this.ambientTheme = theme;
      const now = ctx.currentTime;
      if (theme === 'rainy') {
        // 雨滴淅沥中高频白噪滤波
        this.ambientFilter.type = 'bandpass';
        this.ambientFilter.frequency.setTargetAtTime(1450, now, 0.25);
        this.ambientFilter.Q.setTargetAtTime(0.65, now, 0.25);
      } else if (theme === 'holiday') {
        // 秋风轻拂中低频
        this.ambientFilter.type = 'lowpass';
        this.ambientFilter.frequency.setTargetAtTime(520, now, 0.25);
        this.ambientFilter.Q.setTargetAtTime(0.9, now, 0.25);
      } else {
        // 暖阳早高峰轻风 + 远景城市低噪
        this.ambientFilter.type = 'lowpass';
        this.ambientFilter.frequency.setTargetAtTime(420, now, 0.25);
        this.ambientFilter.Q.setTargetAtTime(0.8, now, 0.25);
      }
    }

    this.syncAmbientVolume();

    // 周期性环境细节点缀：晴朗清晨鸟鸣 / 拥堵时社会车辆短按喇叭
    const now = ctx.currentTime;
    if (theme === 'sunny' && now - this.lastBirdTime > 6.5) {
      this.lastBirdTime = now;
      this.playMorningBirdChirp(ctx);
    }
    if (ewCongested && now - this.lastCongestionHornTime > 4.2) {
      this.lastCongestionHornTime = now;
      this.playShortTrafficHonk(ctx);
    }
  }

  private setupAmbientLoop(ctx: AudioContext): void {
    const duration = 3.0;
    const length = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);

    // 粉红噪声近似（比白噪温润得多，适合晨风与雨声）
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let seed = 202608;
    for (let i = 0; i < length; i++) {
      seed = (seed * 16807) % 2147483647;
      const white = ((seed - 1) / 2147483646) * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.95 * b2 + white * 0.048;
      data[i] = (b0 + b1 + b2 + white * 0.04) * 0.55;
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 460;

    const gain = ctx.createGain();
    gain.gain.value = 0.0001;

    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start();

    this.ambientSource = src;
    this.ambientFilter = filter;
    this.ambientGain = gain;
  }

  private syncAmbientVolume(): void {
    if (!this.ctx || !this.ambientGain) return;
    const now = this.ctx.currentTime;
    const target =
      !this.ambientRunning || this.muted
        ? 0.0001
        : this.ambientTheme === 'rainy'
          ? 0.085
          : 0.038;
    this.ambientGain.gain.setTargetAtTime(target, now, 0.22);
  }

  private playMorningBirdChirp(ctx: AudioContext): void {
    const now = ctx.currentTime;
    [0, 0.14].forEach((offset, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const base = i === 0 ? 2480 : 2820;
      osc.frequency.setValueAtTime(base, now + offset);
      osc.frequency.exponentialRampToValueAtTime(base * 1.24, now + offset + 0.055);
      osc.frequency.exponentialRampToValueAtTime(base * 0.94, now + offset + 0.1);
      gain.gain.setValueAtTime(0.018, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + offset + 0.11);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.12);
    });
  }

  private playShortTrafficHonk(ctx: AudioContext): void {
    const now = ctx.currentTime;
    for (const freq of [392, 493.88]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.025, now);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.14);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.15);
    }
  }

  public playEvents(events: readonly SimEvent[]): void {
    for (const ev of events) {
      switch (ev.type) {
        case 'SIGNAL_SWITCH':
          this.playSignalClick();
          break;
        case 'TIDAL_OPEN':
          this.playTidalSwoosh();
          break;
        case 'BUS_APPROACH':
          this.playBusHorn();
          break;
        case 'BUS_PRIORITY':
          this.playBusGreenWave();
          break;
        case 'BUS_PASSED_ONTIME':
          this.playSuccessChime();
          break;
        case 'CAT_APPEAR':
          this.playMeow(false);
          break;
        case 'CAT_SHOOED':
          this.playMeow(true);
          break;
        case 'DEADLOCK_CLEARED':
          this.playWhistle();
          break;
        case 'GAME_FINISHED':
          this.playSchoolBell();
          break;
        case 'SUBWAY_WAVE':
          this.playSubwayChime();
          break;
      }
    }
  }

  public playSignalClick(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.exponentialRampToValueAtTime(920, now + 0.06);
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  public playTidalSwoosh(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.055);
      gain.gain.setValueAtTime(0.095, now + idx * 0.055);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.055 + 0.14);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + idx * 0.055);
      osc.stop(now + idx * 0.055 + 0.15);
    });
  }

  public playBusHorn(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    for (const offset of [0, 0.16]) {
      for (const freq of [311, 392]) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, now + offset);
        gain.gain.setValueAtTime(0.04, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.11);
        osc.connect(gain).connect(ctx.destination);
        osc.start(now + offset);
        osc.stop(now + offset + 0.12);
      }
    }
  }

  public playBusGreenWave(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const freqs = [587.33, 880, 1174.66];
    freqs.forEach((f, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now + i * 0.06);
      gain.gain.setValueAtTime(0.105, now + i * 0.06);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.06 + 0.18);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + i * 0.06);
      osc.stop(now + i * 0.06 + 0.2);
    });
  }

  public playSuccessChime(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.setValueAtTime(1174.66, now + 0.08);
    gain.gain.setValueAtTime(0.075, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.23);
  }

  public playMeow(fleeing: boolean): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    if (fleeing) {
      osc.frequency.setValueAtTime(680, now);
      osc.frequency.exponentialRampToValueAtTime(1060, now + 0.08);
      osc.frequency.exponentialRampToValueAtTime(520, now + 0.22);
    } else {
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(760, now + 0.12);
      osc.frequency.exponentialRampToValueAtTime(460, now + 0.3);
    }
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (fleeing ? 0.24 : 0.32));
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.34);
  }

  public playWhistle(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(2650, now);
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(28, now);
    lfoGain.gain.setValueAtTime(130, now);

    lfo.connect(lfoGain).connect(osc.frequency);
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.setValueAtTime(0.11, now + 0.32);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);

    osc.connect(gain).connect(ctx.destination);
    lfo.start(now);
    osc.start(now);
    lfo.stop(now + 0.5);
    osc.stop(now + 0.5);
  }

  public playSchoolBell(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const melody = [659.25, 523.25, 587.33, 392.0, 392.0, 587.33, 659.25, 523.25];
    melody.forEach((freq, i) => {
      const start = now + i * 0.16;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.11, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.28);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.3);
    });
  }

  public playSubwayChime(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [523.25, 659.25].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.12);
      gain.gain.setValueAtTime(0.065, now + idx * 0.12);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.12 + 0.18);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + idx * 0.12);
      osc.stop(now + idx * 0.12 + 0.2);
    });
  }
}

export const soundEngine = new SoundEngine();
