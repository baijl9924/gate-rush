/**
 * 沉浸式火场音频引擎（真实神经网络情感中文角色配音 + 物理空间声学滤镜 + WebAudio 实景环境音）：
 * - 彻底摒弃生硬机械的浏览器原生 speechSynthesis！
 * - 12 条多角色情感配音（4 位不同声线：楼道应急广播 / 惊慌喘息室友 / 隔门求救 403 邻居 / 户外消防云梯队 / 严肃教官）
 * - 真实 WebAudio 物理声学链：
 *   - intercom：带通 1350Hz + 140ms 混凝土楼道混响延迟（真实走廊喇叭广播感！）
 *   - muffled_door：720Hz 低通滤波（真实隔着厚木门呼救的闷声！）
 *   - megaphone：1550Hz 扩音器带通 + 190ms 室外操场回声
 *   - direct：贴耳直录清澈人声
 */

export type VoiceClipId =
  | 'pa_corridor'
  | 'pa_hot_door'
  | 'pa_shelter'
  | 'pa_mystery'
  | 'roommate_wake'
  | 'roommate_wake_ready'
  | 'roommate_wake_hot'
  | 'roommate_corridor_notowel'
  | 'roommate_crouch'
  | 'roommate_breaker'
  | 'roommate_stairwell'
  | 'roommate_low_o2_warn'
  | 'roommate_low_o2_critical'
  | 'neighbor_403_help'
  | 'neighbor_403_saved'
  | 'firefighter_win'
  | 'firefighter_ladder'
  | 'fail_debrief_warn'
  | 'ending_he01_escape'
  | 'ending_he02_ladder'
  | 'ending_be01_smoke'
  | 'ending_be02_backdraft'
  | 'ending_be03_electric'
  | 'ending_be04_elevator'
  | 'ending_be05_burn';

export type VoiceAcousticMode =
  | 'direct'
  | 'urgent_roommate'
  | 'intercom'
  | 'muffled_door'
  | 'megaphone'
  | 'telephone';

export interface VoicePlaybackCallbacks {
  onStart?: (durationSec: number) => void;
  onEnd?: () => void;
}

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;

  private continuousInit = false;
  private fireGain: GainNode | null = null;
  private sprayGain: GainNode | null = null;
  private tinnitusGain: GainNode | null = null;

  private readonly voiceCache = new Map<VoiceClipId, AudioBuffer>();
  private readonly voicePending = new Map<VoiceClipId, Promise<AudioBuffer | null>>();
  private activeVoiceSrc: AudioBufferSourceNode | null = null;
  private activeVoiceId: VoiceClipId | null = null;
  private activeVoiceOnEnd: (() => void) | null = null;
  private voicePlayGen = 0;
  private voiceRate = 1.0;
  private preloaded = false;

  private alarmTimer = 0;
  private heartTimer = 0;
  private stepTimer = 0;
  private crackleTimer = 0;
  private lastFireTarget = -1;
  private lastSprayTarget = -1;
  private lastTinnitusTarget = -1;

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
    const ctx = this.ensureContext();
    if (ctx && !this.preloaded) {
      this.preloaded = true;
      // 舍友已全面统一由实时 Qwen3-Omni-Flash(Ryan) 单声线发声，仅预加载楼道广播开场 PA，彻底避免静态旧语音冲突与冗余拉取
      const coreClips: VoiceClipId[] = ['pa_corridor', 'pa_mystery'];
      for (const id of coreClips) {
        void this.loadVoiceBuffer(ctx, id);
      }
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.muted) {
      this.silenceAll();
      this.stopVoice();
    }
    return this.muted;
  }

  private async loadVoiceBuffer(ctx: AudioContext, id: VoiceClipId): Promise<AudioBuffer | null> {
    const cached = this.voiceCache.get(id);
    if (cached) return cached;
    const inflight = this.voicePending.get(id);
    if (inflight) return inflight;

    const base = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
    const url = `${base.replace(/\/$/, '')}/audio/voice/${id}.mp3`;

    const promise = fetch(url)
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .then((ab) => (ab ? ctx.decodeAudioData(ab.slice(0)) : null))
      .then((buf) => {
        if (buf) this.voiceCache.set(id, buf);
        this.voicePending.delete(id);
        return buf;
      })
      .catch(() => {
        this.voicePending.delete(id);
        return null;
      });

    this.voicePending.set(id, promise);
    return promise;
  }

  public getVoiceRate(): number {
    return this.voiceRate;
  }

  public setVoiceRate(rate: number): number {
    this.voiceRate = Math.max(0.9, Math.min(1.35, Number(rate.toFixed(2))));
    if (this.activeVoiceSrc) {
      try {
        this.activeVoiceSrc.playbackRate.value = this.voiceRate;
      } catch {
        // 忽略已结束音源
      }
    }
    return this.voiceRate;
  }

  public stopVoice(): void {
    // 递增代际号：确保所有在途 decodeAudioData / loadVoiceBuffer 过期回包被严格丢弃，杜绝滞后串音！
    this.voicePlayGen += 1;
    const prevOnEnd = this.activeVoiceOnEnd;
    this.activeVoiceOnEnd = null;
    if (this.activeVoiceSrc) {
      try {
        this.activeVoiceSrc.onended = null;
        this.activeVoiceSrc.stop();
        this.activeVoiceSrc.disconnect();
      } catch {
        // 已自然播放结束
      }
      this.activeVoiceSrc = null;
      this.activeVoiceId = null;
    }
    prevOnEnd?.();
  }

  public stopVoiceIf(ids: VoiceClipId[]): void {
    if (this.activeVoiceId && ids.includes(this.activeVoiceId)) {
      this.stopVoice();
    }
  }

  private routeVoiceSource(
    ctx: AudioContext,
    buf: AudioBuffer,
    mode: VoiceAcousticMode,
    volume: number,
    clipId: VoiceClipId | null,
    rateBoost = 1.0,
    callbacks?: VoicePlaybackCallbacks
  ): void {
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const effectiveRate = Math.max(0.9, Math.min(1.38, this.voiceRate * rateBoost));
    src.playbackRate.value = effectiveRate;

    const outGain = ctx.createGain();
    outGain.gain.value = volume;

    if (mode === 'urgent_roommate') {
      // 贴耳火场急喊声学链：滤掉浑浊低频 + 2.8kHz 人声穿透激励 + 温和压缩，在警铃和火声中依然清晰急迫不破音
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 185;
      const presence = ctx.createBiquadFilter();
      presence.type = 'peaking';
      presence.frequency.value = 2750;
      presence.Q.value = 1.05;
      presence.gain.value = 3.4;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.knee.value = 10;
      comp.ratio.value = 3.8;
      comp.attack.value = 0.003;
      comp.release.value = 0.09;
      src.connect(hp).connect(presence).connect(comp).connect(outGain);
    } else if (mode === 'intercom' || mode === 'megaphone') {
      // 真实楼道应急广播/消防扩音喇叭物理带通 + 空间延迟回声！
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = mode === 'intercom' ? 1380 : 1520;
      bp.Q.value = mode === 'intercom' ? 0.95 : 0.85;

      const boost = ctx.createGain();
      boost.gain.value = 1.45;

      const delay = ctx.createDelay(0.4);
      delay.delayTime.value = mode === 'intercom' ? 0.135 : 0.185;
      const wetGain = ctx.createGain();
      wetGain.gain.value = mode === 'intercom' ? 0.28 : 0.24;

      src.connect(bp).connect(boost);
      boost.connect(outGain);
      boost.connect(delay).connect(wetGain).connect(outGain);
    } else if (mode === 'telephone') {
      // 真实 119 电话听筒语音频段（340Hz–3150Hz 带通 + 清晰度增益）
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 340;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 3150;
      const boost = ctx.createGain();
      boost.gain.value = 1.18;
      src.connect(hp).connect(lp).connect(boost).connect(outGain);
    } else if (mode === 'muffled_door') {
      // 隔着厚实木门呼救的真实低通闷声
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 740;
      lp.Q.value = 0.85;
      src.connect(lp).connect(outGain);
    } else {
      src.connect(outGain);
    }

    outGain.connect(ctx.destination);
    this.activeVoiceSrc = src;
    this.activeVoiceId = clipId;
    this.activeVoiceOnEnd = callbacks?.onEnd ?? null;
    src.onended = () => {
      if (this.activeVoiceSrc === src) {
        this.activeVoiceSrc = null;
        this.activeVoiceId = null;
        const endCb = this.activeVoiceOnEnd;
        this.activeVoiceOnEnd = null;
        endCb?.();
      }
    };
    const durationSec = buf.duration / effectiveRate;
    src.start(0);
    callbacks?.onStart?.(durationSec);
  }

  /**
   * 播放服务端动态生成的实时神经语音 WAV Base64（Qwen3-Omni-Flash 角色情感演播 / Qwen3-TTS-Flash）
   */
  public playDynamicWavBase64(
    base64Wav: string,
    mode: VoiceAcousticMode = 'direct',
    volume = 0.98,
    interrupt = true,
    rateBoost = 1.08,
    callbacks?: VoicePlaybackCallbacks
  ): void {
    if (this.muted || !base64Wav) {
      callbacks?.onEnd?.();
      return;
    }
    const ctx = this.ensureContext();
    if (!ctx) {
      callbacks?.onEnd?.();
      return;
    }

    if (interrupt) {
      this.stopVoice();
    } else if (this.activeVoiceSrc) {
      callbacks?.onEnd?.();
      return;
    }
    const myGen = ++this.voicePlayGen;

    try {
      const bin = atob(base64Wav);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      void ctx
        .decodeAudioData(bytes.buffer.slice(0))
        .then((buf) => {
          if (this.muted || !this.ctx || myGen !== this.voicePlayGen) return;
          if (!interrupt && this.activeVoiceSrc) return;
          this.routeVoiceSource(this.ctx, buf, mode, volume, null, rateBoost, callbacks);
        })
        .catch(() => {
          if (myGen === this.voicePlayGen) callbacks?.onEnd?.();
        });
    } catch {
      if (myGen === this.voicePlayGen) callbacks?.onEnd?.();
    }
  }

  /**
   * 播放情感中文角色配音，并通过真实物理声学滤镜（走廊广播回声/木门闷声/户外消防喇叭/电话听筒）塑造强沉浸临场感！
   */
  public playVoice(
    id: VoiceClipId,
    mode: VoiceAcousticMode = 'direct',
    volume = 0.92,
    interrupt = true,
    rateBoost = 1.0,
    callbacks?: VoicePlaybackCallbacks
  ): void {
    if (this.muted) {
      callbacks?.onEnd?.();
      return;
    }
    const ctx = this.ensureContext();
    if (!ctx) {
      callbacks?.onEnd?.();
      return;
    }

    if (interrupt) {
      this.stopVoice();
    } else if (this.activeVoiceSrc) {
      callbacks?.onEnd?.();
      return;
    }
    const myGen = ++this.voicePlayGen;

    void this.loadVoiceBuffer(ctx, id).then((buf) => {
      if (!buf || this.muted || !this.ctx || myGen !== this.voicePlayGen) {
        if (myGen === this.voicePlayGen) callbacks?.onEnd?.();
        return;
      }
      if (!interrupt && this.activeVoiceSrc) {
        callbacks?.onEnd?.();
        return;
      }
      this.routeVoiceSource(this.ctx, buf, mode, volume, id, rateBoost, callbacks);
    });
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

    // 火焰低频呼啸轰鸣
    const fireSrc = ctx.createBufferSource();
    fireSrc.buffer = buf;
    fireSrc.loop = true;
    const fFilter = ctx.createBiquadFilter();
    fFilter.type = 'lowpass';
    fFilter.frequency.value = 380;
    const fGain = ctx.createGain();
    fGain.gain.value = 0.0001;
    fireSrc.connect(fFilter).connect(fGain).connect(ctx.destination);
    fireSrc.start();
    this.fireGain = fGain;

    // 干粉灭火器高压喷射声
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

    // 真实缺氧耳鸣高频正弦波（血氧低于 42% 时悄然浮现，模拟真实昏迷前耳鸣眩晕感！）
    const tinOsc = ctx.createOscillator();
    tinOsc.type = 'sine';
    tinOsc.frequency.value = 2680;
    const tinGain = ctx.createGain();
    tinGain.gain.value = 0.0001;
    tinOsc.connect(tinGain).connect(ctx.destination);
    tinOsc.start();
    this.tinnitusGain = tinGain;
  }

  private silenceAll(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.lastFireTarget !== 0.0001) {
      this.lastFireTarget = 0.0001;
      this.fireGain?.gain.setTargetAtTime(0.0001, now, 0.06);
    }
    if (this.lastSprayTarget !== 0.0001) {
      this.lastSprayTarget = 0.0001;
      this.sprayGain?.gain.setTargetAtTime(0.0001, now, 0.05);
    }
    if (this.lastTinnitusTarget !== 0.0001) {
      this.lastTinnitusTarget = 0.0001;
      this.tinnitusGain?.gain.setTargetAtTime(0.0001, now, 0.08);
    }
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
    /** 侧边通话/AI 指令期间背景环境音压低倍率（默认 1.0，通话时 0.42 保留火场压迫感） */
    volumeScale?: number;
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
    const vs = Math.max(0.15, Math.min(1, params.volumeScale ?? 1));

    // 1. 火焰近场空间轰鸣 + 真实噼啪木屑电瓶爆裂声（仅目标增益明显变化时提交 AudioParam，避免 60Hz 冗余事件堆积）
    const fireProximity = Math.max(0, 1 - params.nearestFireDist / 13);
    const nextFireGain = (0.005 + fireProximity * fireProximity * 0.16) * vs;
    if (Math.abs(nextFireGain - this.lastFireTarget) > 0.003) {
      this.lastFireTarget = nextFireGain;
      this.fireGain?.gain.setTargetAtTime(nextFireGain, now, 0.08);
    }
    if (fireProximity > 0.25) {
      this.crackleTimer -= dt;
      if (this.crackleTimer <= 0) {
        this.crackleTimer = 0.14 + Math.random() * 0.32;
        this.playTone(1400 + Math.random() * 900, 320, 0.025, 'sawtooth', fireProximity * 0.035 * vs, 0);
      }
    }

    // 2. 干粉灭火器喷射声（状态变化时触发，零每帧 AudioParam 抖动）
    const nextSprayGain = params.spraying ? 0.14 * vs : 0.0001;
    if (Math.abs(nextSprayGain - this.lastSprayTarget) > 0.002) {
      this.lastSprayTarget = nextSprayGain;
      this.sprayGain?.gain.setTargetAtTime(nextSprayGain, now, 0.04);
    }

    // 3. 楼道消防声光警报（克制压迫而不刺耳）
    if (params.alarmActive) {
      this.alarmTimer -= dt;
      if (this.alarmTimer <= 0) {
        this.alarmTimer = 2.6;
        this.playTone(940, 1160, 0.15, 'sawtooth', 0.022 * vs, 0);
        this.playTone(940, 1160, 0.15, 'sawtooth', 0.02 * vs, 0.22);
      }
    }

    // 4. 紧张心跳声 + 真实缺氧高频耳鸣（血氧低于 68% 心跳加速，低于 42% 伴随渐强高频耳鸣！）
    if (params.oxygen < 68) {
      const rate = 0.42 + (params.oxygen / 68) * 0.5;
      this.heartTimer -= dt;
      if (this.heartTimer <= 0) {
        this.heartTimer = rate;
        const lowBoost = params.oxygen < 36 ? 1.45 : 1.0;
        this.playTone(72, 42, 0.09, 'sine', 0.085 * lowBoost * vs, 0);
        this.playTone(62, 38, 0.11, 'sine', 0.065 * lowBoost * vs, 0.14);
      }
    }
    const tinVol = params.oxygen < 42 ? Math.pow((42 - params.oxygen) / 42, 1.4) * 0.024 * vs : 0.0001;
    if (Math.abs(tinVol - this.lastTinnitusTarget) > 0.0008) {
      this.lastTinnitusTarget = tinVol;
      this.tinnitusGain?.gain.setTargetAtTime(tinVol, now, 0.12);
    }

    // 5. 脚步声
    if (params.movingSpeed > 0.5) {
      this.stepTimer -= dt;
      if (this.stepTimer <= 0) {
        this.stepTimer = params.crouching ? 0.48 : 0.34;
        this.playTone(params.crouching ? 95 : 135, 48, 0.055, 'triangle', params.crouching ? 0.026 : 0.042, 0);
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
    // 仅播放拍醒动作提示音；舍友林远人声统一交由实时 AI 急喊（Qwen3-Omni-Flash Ryan）单声线输出，杜绝与旧静态 MP3 撞音重复！
    this.playTone(440, 620, 0.1, 'triangle', 0.06, 0);
  }

  public playDoorClose(): void {
    this.playTone(150, 65, 0.14, 'triangle', 0.09, 0);
  }

  public playBlockedDoor(): void {
    this.playTone(120, 72, 0.09, 'sawtooth', 0.08, 0);
    this.playTone(110, 64, 0.11, 'sawtooth', 0.08, 0.11);
  }

  public playPowerOutage(): void {
    this.playTone(190, 42, 0.38, 'sawtooth', 0.14, 0);
    this.playTone(60, 26, 0.55, 'sine', 0.11, 0.04);
  }

  public playFlashlightClick(): void {
    this.playTone(1200, 680, 0.04, 'square', 0.045, 0);
  }

  public playWaveHorn(): void {
    this.playTone(620, 860, 0.22, 'sawtooth', 0.055, 0);
    this.playTone(860, 620, 0.24, 'sawtooth', 0.055, 0.23);
  }

  public playSparkZap(): void {
    this.playTone(1850, 420, 0.07, 'sawtooth', 0.09, 0);
    this.playTone(2200, 650, 0.06, 'square', 0.075, 0.14);
    this.playTone(1650, 320, 0.09, 'sawtooth', 0.095, 0.26);
  }

  public playIgnitionWhoosh(): void {
    this.playTone(190, 52, 0.42, 'sawtooth', 0.14, 0);
    this.playTone(340, 110, 0.35, 'triangle', 0.09, 0.04);
  }

  public playRescueSiren(): void {
    this.playTone(660, 940, 0.34, 'sine', 0.07, 0);
    this.playTone(940, 660, 0.36, 'sine', 0.07, 0.34);
    this.playTone(660, 940, 0.34, 'sine', 0.06, 0.72);
  }

  public playBreakerPull(): void {
    this.playTone(320, 90, 0.12, 'square', 0.11, 0);
    this.playTone(140, 50, 0.18, 'triangle', 0.09, 0.08);
  }

  /** 打开红色玻璃消防器材箱锁扣与金属铰链声 */
  public playCabinetOpen(): void {
    this.playTone(980, 520, 0.05, 'square', 0.075, 0);
    this.playTone(420, 290, 0.14, 'triangle', 0.065, 0.05);
  }

  /** 推开铝合金阳台推拉玻璃窗滑轨与夜风声 */
  public playWindowSlide(): void {
    this.playTone(360, 210, 0.22, 'triangle', 0.06, 0);
    this.playTone(540, 320, 0.16, 'sine', 0.04, 0.06);
  }

  public playWaterShock(): void {
    this.playTone(2100, 320, 0.18, 'sawtooth', 0.15, 0);
    this.playTone(160, 34, 0.45, 'square', 0.14, 0.02);
    this.playTone(1700, 480, 0.22, 'sawtooth', 0.11, 0.14);
  }

  public playNeighborKnock(): void {
    this.playTone(240, 140, 0.06, 'triangle', 0.09, 0);
    this.playTone(260, 150, 0.06, 'triangle', 0.09, 0.1);
    this.playVoice('neighbor_403_saved', 'muffled_door', 0.95, true);
  }

  public playNeighborHelpPlea(): void {
    this.playTone(220, 130, 0.06, 'triangle', 0.08, 0);
    this.playTone(230, 135, 0.06, 'triangle', 0.08, 0.12);
    this.playTone(220, 130, 0.06, 'triangle', 0.08, 0.24);
    this.playVoice('neighbor_403_help', 'muffled_door', 0.92, false);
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
    this.playTone(2400, 140, 0.14, 'sawtooth', 0.085, 0);
    this.playTone(880, 60, 0.2, 'square', 0.06, 0.06);
  }

  /** 2.39:1 电影级消防科普短片开场：IMAX 低频史诗重击（Sub-Bass Drop）+ 冷峻警示泛音 */
  public playCinemaBoom(): void {
    this.playTone(58, 24, 1.45, 'sine', 0.2, 0);
    this.playTone(116, 48, 0.85, 'triangle', 0.11, 0.02);
    this.playTone(523.25, 493.88, 1.15, 'sine', 0.032, 0.16);
  }

  /** 字符串科普片头：干脆的终端字符解码咔哒脉冲 */
  public playKineticTick(): void {
    this.playTone(1320, 880, 0.022, 'square', 0.024, 0);
  }

  /** 字符串科普片头：章节转场低沉数据脉冲 */
  public playDataPulse(accent = false): void {
    this.playTone(accent ? 220 : 148, accent ? 110 : 74, 0.26, 'triangle', 0.08, 0);
    this.playTone(accent ? 880 : 660, accent ? 660 : 520, 0.12, 'sine', 0.04, 0.03);
  }

  public playPhoneVibrate(): void {
    this.playTone(138, 128, 0.14, 'sawtooth', 0.07, 0);
    this.playTone(138, 128, 0.14, 'sawtooth', 0.07, 0.19);
    this.playTone(1175, 1568, 0.085, 'sine', 0.065, 0.02);
  }

  public playWechatPing(): void {
    this.playTone(1046, 1396, 0.07, 'sine', 0.055, 0);
    this.playTone(138, 126, 0.1, 'triangle', 0.055, 0.03);
  }

  public playFaintCollapse(): void {
    // 真实昏迷前高频耳鸣 + 重沉加速心跳 + 双腿失力闷响！
    this.playTone(2720, 2450, 2.2, 'sine', 0.028, 0);
    this.playTone(74, 38, 0.16, 'sine', 0.13, 0.05);
    this.playTone(62, 34, 0.18, 'sine', 0.11, 0.24);
    this.playTone(68, 36, 0.2, 'sine', 0.12, 0.78);
    this.playTone(56, 30, 0.22, 'sine', 0.095, 1.02);
  }

  public playFaintBlackout(): void {
    // 身体重重砸在瓷砖地板的闷响 + 逐渐远去的微弱心跳与静默！
    this.playTone(115, 34, 0.28, 'triangle', 0.15, 0);
    this.playTone(2480, 1800, 1.5, 'sine', 0.02, 0.05);
    this.playTone(54, 28, 0.26, 'sine', 0.075, 0.45);
    this.playTone(46, 24, 0.32, 'sine', 0.045, 1.25);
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
