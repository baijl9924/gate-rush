import {
  BRAKE_DECEL,
  COYOTE_TIME_SEC,
  CRASH_INVULN_SEC,
  CRASH_RECOVER_SPEED,
  CRASH_STUMBLE_SEC,
  CRASH_TIME_PENALTY_SEC,
  CRUISE_ACCEL,
  DESPAWN_BEHIND,
  FEVER_BONUS_SPEED,
  FEVER_COMBO_THRESHOLD,
  FIXED_DT,
  JUMP_BUFFER_SEC,
  JUMP_GRAVITY,
  JUMP_VELOCITY,
  LANE_CENTERS,
  MAX_LEAN_RAD,
  NEAR_MISS_COOLDOWN_DECAY,
  NEAR_MISS_LAT_MARGIN,
  NEAR_MISS_MIN_SPEED,
  NITRO_BONUS_SPEED,
  NITRO_DRAIN_PER_SEC,
  NITRO_GAIN_CRYSTAL,
  NITRO_GAIN_GLITCH_VAULT,
  NITRO_GAIN_NEAR_MISS,
  NITRO_GAIN_RATE_DASH,
  NITRO_MAX,
  NITRO_MIN_TO_START,
  NITRO_PASSIVE_PER_SEC,
  NITRO_START,
  PLAYER_HALF_L,
  PLAYER_HALF_W,
  PLAYER_MAX_X,
  PLAYER_MIN_X,
  RACE_TIME_LIMIT_SEC,
  RED_LIGHT_PENALTY_SEC,
  SCORE_CRYSTAL,
  SCORE_FINISH_BONUS_PER_SEC,
  SCORE_GLITCH_VAULT,
  SCORE_NEAR_MISS_BASE,
  SCORE_OBSTACLE_VAULT,
  SCORE_OK_PASS,
  SCORE_PER_METER,
  SCORE_RATE_DASH,
  SCORE_ROOT_KEY,
  SHIELD_DURATION_SEC,
  SLIP_STEER_MULTIPLIER,
  SPEEDBUMP_SLOW_FACTOR,
  STEER_ACCEL,
  STEER_DAMPING,
  STEER_MAX_VX,
  VAULT_CLEARANCE_TOLERANCE,
} from '../config/constants';
import {
  BATCH_SPECS,
  DEFAULT_INFERENCE_CONFIG,
  InferenceConfig,
  PRECISION_SPECS,
} from '../config/inferenceLab';
import { getIntensityAtProgress, getLevelConfig, LevelId } from '../config/levels';
import { normalizeSeed } from './prng';
import { computeGateSignal, createInitialGates, spawnWavesAhead } from './spawner';
import { PlayerInput, RoadEntity, SimEvent, SimState } from './types';

export const EMPTY_INPUT: PlayerInput = {
  steer: 0,
  jumpPressed: false,
  boostHeld: false,
  brakeHeld: false,
};

export function createInitialState(
  levelId: LevelId = 'greenbus',
  customSeed?: number,
  inference: InferenceConfig = DEFAULT_INFERENCE_CONFIG
): SimState {
  const level = getLevelConfig(levelId);
  const seed = normalizeSeed(customSeed ?? level.defaultSeed);
  const initialGates = createInitialGates(level.targetDistance, seed);
  const batchSpec = BATCH_SPECS[inference.batchSize];

  const initWave = spawnWavesAhead({
    playerZ: 0,
    targetDistance: level.targetDistance,
    nextWaveZ: 68,
    nextEntityId: 1,
    rngState: initialGates.rngState,
    level,
    existingEntities: [],
    gates: initialGates.gates,
    densityMultiplier: batchSpec.densityScale,
  });

  const beat = getIntensityAtProgress(level, 0);

  return {
    levelId,
    seed,
    inference: { ...inference },
    rngState: initWave.rngState,
    tick: 0,
    elapsedSec: 0,
    remainingSec: RACE_TIME_LIMIT_SEC,
    targetDistance: level.targetDistance,
    progressRatio: 0,
    beatName: beat.name,
    beatIntensity: beat.intensity,
    finished: false,
    finishedOnTime: false,
    player: {
      x: LANE_CENTERS[1],
      vx: 0,
      y: 0,
      vy: 0,
      z: 0,
      speed: 16,
      leanAngle: 0,
      pitchAngle: 0,
      nitro: NITRO_START,
      boosting: false,
      shieldTimer: 0,
      invulnTimer: 0,
      stumbleTimer: 0,
      slipTimer: 0,
      jumpBufferTimer: 0,
      coyoteTimer: COYOTE_TIME_SEC,
      combo: 0,
      maxCombo: 0,
      comboTimer: 0,
      feverActive: false,
    },
    entities: initWave.spawned,
    gates: initialGates.gates,
    nextEntityId: initWave.nextEntityId,
    nextWaveZ: initWave.nextWaveZ,
    score: 0,
    topSpeedMps: 16,
    nearMisses: 0,
    glitchCatsVaulted: 0,
    obstaclesVaulted: 0,
    crystalsCollected: 0,
    rootKeysCollected: 0,
    speculativeBoosts: 0,
    rateDashes: 0,
    crashes: 0,
    blockPenalties: 0,
    lastCallout: null,
    calloutSeq: 0,
    events: [],
  };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function setCallout(
  state: SimState,
  text: string,
  tone: 'gold' | 'cyan' | 'emerald' | 'rose',
  subtext?: string
): void {
  state.calloutSeq += 1;
  state.lastCallout = {
    id: state.calloutSeq,
    text,
    subtext,
    tone,
    ttl: 1.55,
  };
}

export function computeAutopilotInput(state: SimState): PlayerInput {
  const px = state.player.x;
  const pz = state.player.z;

  const laneRisk = [0, 0, 0, 0];
  const imminentBlock = [false, false, false, false];
  let needJump = false;

  for (const g of state.gates) {
    const gz = g.z - pz;
    if (!g.passed && gz > 0 && gz < 48 && g.currentSignal === 'red') {
      for (let l = 0; l < 4; l++) {
        if (l !== g.openLaneOnRed) laneRisk[l] += 2.2;
      }
    }
  }

  for (const e of state.entities) {
    if (e.consumed || e.smashed) continue;
    const dz = e.z - pz;
    const rearEdge = dz - e.length * 0.5;
    const frontEdge = dz + e.length * 0.5;
    if (frontEdge < -2 || rearEdge > 58) continue;

    if (e.category === 'pickup') {
      if (dz > 4 && dz < 42) laneRisk[e.lane] -= 0.7;
      continue;
    }

    const latDist = Math.abs(e.x - px);
    if (e.jumpable && latDist < 1.35 && rearEdge > 1 && rearEdge < 14) {
      needJump = true;
    }

    const dist = Math.max(0, rearEdge);
    const urgency = dist < 18 ? 20.0 : Math.pow((60 - dist) / 60, 2.2) * 4.0;
    const hazardWeight = e.jumpable ? 1.5 : 7.0;
    for (let l = 0; l < 4; l++) {
      const hitLane =
        Math.abs(LANE_CENTERS[l] - e.x) < e.width * 0.5 + 1.0 ||
        (e.targetLane !== e.lane && e.targetLane === l);
      if (hitLane) {
        laneRisk[l] += hazardWeight * urgency;
        if (!e.jumpable && frontEdge > -1.5 && rearEdge < 18) {
          imminentBlock[l] = true;
        }
      }
    }
  }

  let curLane = 0;
  let minCur = Infinity;
  for (let l = 0; l < 4; l++) {
    const d = Math.abs(LANE_CENTERS[l] - px);
    if (d < minCur) {
      minCur = d;
      curLane = l;
    }
  }

  let bestLane = curLane;
  let bestScore = Infinity;
  for (let l = 0; l < 4; l++) {
    let pathPenalty = Math.abs(l - curLane) * 0.45;
    const lo = Math.min(curLane, l);
    const hi = Math.max(curLane, l);
    for (let mid = lo + 1; mid < hi; mid++) {
      if (imminentBlock[mid]) pathPenalty += 80;
    }
    const score = laneRisk[l] + pathPenalty;
    if (score < bestScore) {
      bestScore = score;
      bestLane = l;
    }
  }

  const targetX = LANE_CENTERS[bestLane];
  const dx = targetX - px;
  const steer = Math.abs(dx) < 0.14 ? 0 : clamp(dx * 1.4, -1, 1);

  return {
    steer,
    jumpPressed: needJump,
    boostHeld: state.player.nitro > 30 && !imminentBlock[bestLane] && !needJump,
    brakeHeld: imminentBlock[curLane] && imminentBlock[bestLane],
  };
}

export function step(prev: SimState, input: PlayerInput, dt: number = FIXED_DT): SimState {
  if (prev.finished) {
    return { ...prev, events: [] };
  }

  const level = getLevelConfig(prev.levelId);
  const events: SimEvent[] = [];

  const state: SimState = {
    ...prev,
    tick: prev.tick + 1,
    elapsedSec: prev.elapsedSec + dt,
    remainingSec: prev.remainingSec - dt,
    player: { ...prev.player },
    entities: prev.entities.map((e) => ({ ...e })),
    gates: prev.gates.map((g) => ({ ...g })),
    lastCallout: prev.lastCallout
      ? { ...prev.lastCallout, ttl: prev.lastCallout.ttl - dt }
      : null,
    events,
  };

  if (state.lastCallout && state.lastCallout.ttl <= 0) {
    state.lastCallout = null;
  }

  const p = state.player;
  const precisionSpec = PRECISION_SPECS[state.inference.precision];
  const batchSpec = BATCH_SPECS[state.inference.batchSize];
  const configScoreMult = precisionSpec.scoreMultiplier * batchSpec.scoreMultiplier;
  const beat = getIntensityAtProgress(level, prev.progressRatio);
  state.beatName = beat.name;
  state.beatIntensity = beat.intensity;

  p.shieldTimer = Math.max(0, p.shieldTimer - dt);
  p.invulnTimer = Math.max(0, p.invulnTimer - dt);
  p.stumbleTimer = Math.max(0, p.stumbleTimer - dt);
  p.slipTimer = Math.max(0, p.slipTimer - dt);

  if (p.combo > 0) {
    p.comboTimer -= dt;
    if (p.comboTimer <= 0) {
      p.combo = 0;
      p.comboTimer = 0;
      p.feverActive = false;
    }
  }

  // 投机解码超频推进（Speculative Decoding）
  const wasBoosting = p.boosting;
  if (input.boostHeld && p.stumbleTimer <= 0) {
    if (p.boosting && p.nitro > 0.5) {
      p.boosting = true;
    } else if (!p.boosting && p.nitro >= NITRO_MIN_TO_START) {
      p.boosting = true;
      state.speculativeBoosts += 1;
      setCallout(state, '投机解码超频启动！', 'cyan', '小模型起草 + 并行验算 · 极速冲关');
      events.push({
        type: 'boost_start',
        label: '投机解码超频！',
        points: 0,
        x: p.x,
        y: p.y,
        z: p.z,
      });
    } else {
      p.boosting = false;
    }
  } else {
    p.boosting = false;
  }

  if (p.boosting) {
    p.nitro = Math.max(0, p.nitro - NITRO_DRAIN_PER_SEC * dt);
    if (p.nitro <= 0.1) p.boosting = false;
  } else {
    p.nitro = Math.min(NITRO_MAX, p.nitro + NITRO_PASSIVE_PER_SEC * dt);
  }
  const scaledBaseCruise = level.baseCruiseSpeed * precisionSpec.speedScale;
  if (!wasBoosting && p.boosting) {
    p.speed = Math.max(p.speed, scaledBaseCruise + 4.5);
  }

  // 纵向速度推进（量化精度越高→读取更快，Batch 并行→算力积分倍率更高）
  const progressSpeedBonus = prev.progressRatio * 3.8 + (prev.progressRatio > 0.84 ? 2.4 : 0);
  const feverBonus = p.feverActive ? FEVER_BONUS_SPEED : 0;
  const nitroBonus = p.boosting ? NITRO_BONUS_SPEED : 0;
  const shieldBonus = p.shieldTimer > 0 ? 3.2 : 0;
  let targetSpeed = scaledBaseCruise + progressSpeedBonus + feverBonus + nitroBonus + shieldBonus;

  if (p.stumbleTimer > 0) {
    targetSpeed = CRASH_RECOVER_SPEED;
  } else if (input.brakeHeld && !p.boosting) {
    targetSpeed = Math.max(13, scaledBaseCruise * 0.58);
  }

  if (p.speed < targetSpeed) {
    const accel = p.boosting ? CRUISE_ACCEL * 2.1 : CRUISE_ACCEL;
    p.speed = Math.min(targetSpeed, p.speed + accel * dt);
  } else {
    const decel = input.brakeHeld ? BRAKE_DECEL * 1.4 : BRAKE_DECEL * 0.65;
    p.speed = Math.max(targetSpeed, p.speed - decel * dt);
  }

  if (p.speed > state.topSpeedMps) {
    state.topSpeedMps = p.speed;
  }

  const prevZ = p.z;
  const dzForward = p.speed * dt;
  p.z += dzForward;
  state.score +=
    dzForward * SCORE_PER_METER * configScoreMult * (p.boosting ? 2.0 : p.feverActive ? 1.5 : 1.0);

  // 横向滚转压弯（INT4 极致量化引入轻微抓地飘逸感，模拟精度噪声权衡）
  const steerClamped = clamp(input.steer, -1, 1);
  const grip =
    level.gripMultiplier *
    precisionSpec.gripScale *
    (p.slipTimer > 0 ? SLIP_STEER_MULTIPLIER : 1.0);
  const maxVx = STEER_MAX_VX * (p.boosting ? 1.14 : 1.0);

  if (Math.abs(steerClamped) > 0.04) {
    p.vx += steerClamped * STEER_ACCEL * grip * dt;
    p.vx = clamp(p.vx, -maxVx, maxVx);
  } else {
    const damp = Math.exp(-STEER_DAMPING * grip * dt);
    p.vx *= damp;
    if (Math.abs(p.vx) < 0.05) p.vx = 0;
  }

  p.x += p.vx * dt;
  if (p.x < PLAYER_MIN_X) {
    p.x = PLAYER_MIN_X;
    if (p.vx < 0) p.vx = 0;
  } else if (p.x > PLAYER_MAX_X) {
    p.x = PLAYER_MAX_X;
    if (p.vx > 0) p.vx = 0;
  }

  const targetLean = clamp(-p.vx * 0.028, -MAX_LEAN_RAD, MAX_LEAN_RAD);
  p.leanAngle += (targetLean - p.leanAngle) * Math.min(1, dt * 13);

  // 脉冲跳跃物理
  const onGround = p.y <= 0.001 && p.vy <= 0;
  if (onGround) {
    p.coyoteTimer = COYOTE_TIME_SEC;
  } else {
    p.coyoteTimer = Math.max(0, p.coyoteTimer - dt);
  }

  if (input.jumpPressed) {
    p.jumpBufferTimer = JUMP_BUFFER_SEC;
  } else {
    p.jumpBufferTimer = Math.max(0, p.jumpBufferTimer - dt);
  }

  if (p.jumpBufferTimer > 0 && p.coyoteTimer > 0 && p.stumbleTimer <= 0) {
    p.vy = JUMP_VELOCITY;
    p.y = 0.02;
    p.jumpBufferTimer = 0;
    p.coyoteTimer = 0;
    events.push({
      type: 'jump',
      label: '脉冲跃迁',
      points: 0,
      x: p.x,
      y: p.y,
      z: p.z,
    });
  }

  const wasAirborne = p.y > 0.01;
  if (p.y > 0 || p.vy > 0) {
    p.vy -= JUMP_GRAVITY * dt;
    p.y += p.vy * dt;
    if (p.y <= 0) {
      p.y = 0;
      p.vy = 0;
      if (wasAirborne) {
        events.push({
          type: 'land',
          label: '总线回落',
          points: 0,
          x: p.x,
          y: 0,
          z: p.z,
        });
      }
    }
  }

  const targetPitch = p.y > 0 ? clamp(p.vy * 0.022, -0.14, 0.22) : p.boosting ? 0.045 : 0;
  p.pitchAngle += (targetPitch - p.pitchAngle) * Math.min(1, dt * 11);

  // API 限流闸门判定（200 OK / 429 WARN / 503 BLOCK）
  for (const gate of state.gates) {
    if (p.shieldTimer > 0 && gate.z > p.z - 5 && gate.z < p.z + 90) {
      gate.currentSignal = 'green';
    } else {
      gate.currentSignal = computeGateSignal(state.elapsedSec, gate.cycleOffset);
    }

    if (!gate.passed && prevZ < gate.z && p.z >= gate.z) {
      gate.passed = true;
      if (gate.currentSignal === 'yellow') {
        state.rateDashes += 1;
        state.score += SCORE_RATE_DASH;
        p.nitro = Math.min(NITRO_MAX, p.nitro + NITRO_GAIN_RATE_DASH);
        setCallout(state, '429 极限卡点冲关！', 'gold', `+${SCORE_RATE_DASH} 分 · 超频 +${NITRO_GAIN_RATE_DASH}%`);
        events.push({
          type: 'rate_dash',
          label: '429 卡点冲关！',
          points: SCORE_RATE_DASH,
          x: p.x,
          y: p.y,
          z: gate.z,
        });
      } else if (gate.currentSignal === 'green') {
        state.score += SCORE_OK_PASS;
        setCallout(state, '200 OK 绿波直通', 'emerald', `+${SCORE_OK_PASS} 分`);
        events.push({
          type: 'ok_pass',
          label: '200 OK 直通',
          points: SCORE_OK_PASS,
          x: p.x,
          y: p.y,
          z: gate.z,
        });
      } else {
        const gapX = LANE_CENTERS[gate.openLaneOnRed];
        const threadedGap = Math.abs(p.x - gapX) <= 1.35 || p.shieldTimer > 0 || p.invulnTimer > 0;
        if (threadedGap) {
          state.score += SCORE_OK_PASS;
          setCallout(state, '503 代理后门极速绕行！', 'cyan', `+${SCORE_OK_PASS} 分`);
          events.push({
            type: 'near_miss',
            label: '代理绕行',
            points: SCORE_OK_PASS,
            x: p.x,
            y: p.y,
            z: gate.z,
          });
        } else {
          state.blockPenalties += 1;
          state.remainingSec = Math.max(0, state.remainingSec - RED_LIGHT_PENALTY_SEC);
          p.speed = Math.max(14, p.speed * 0.72);
          p.combo = 0;
          p.feverActive = false;
          setCallout(state, '触发 503 限流拦截！', 'rose', `超时扣减 -${RED_LIGHT_PENALTY_SEC}s`);
          events.push({
            type: 'block_penalty',
            label: '503 限流拦截',
            points: 0,
            x: p.x,
            y: p.y,
            z: gate.z,
          });
        }
      }
    }
  }

  // 同车道防穿模跟车限速
  for (let i = 0; i < state.entities.length; i++) {
    const e = state.entities[i];
    if (e.category !== 'traffic' || e.smashed || e.consumed) continue;
    for (let j = 0; j < state.entities.length; j++) {
      if (i === j) continue;
      const ahead = state.entities[j];
      if (ahead.category !== 'traffic' || ahead.smashed || ahead.consumed) continue;
      if (Math.abs(ahead.x - e.x) < (ahead.width + e.width) * 0.55 && ahead.z > e.z) {
        const gap = ahead.z - e.z - (ahead.length + e.length) * 0.5;
        if (gap < 4.5 && e.speed > ahead.speed) {
          e.speed = ahead.speed;
        }
      }
    }
  }

  const surviving: RoadEntity[] = [];

  for (const e of state.entities) {
    if (e.smashed) {
      e.x += e.smashVx * dt;
      e.z += (p.speed + 12) * dt;
      e.smashVy -= 24 * dt;
      if (e.z - p.z < 90 && Math.abs(e.x) < 28) surviving.push(e);
      continue;
    }

    e.z += e.speed * dt;

    // Bug 无人机提前 0.85s 预告切线
    if (e.kind === 'bugdrone' && e.targetLane !== e.lane) {
      const distAhead = e.z - p.z;
      if (e.laneChangeTelegraph === 0 && e.laneChangeProgress === 0 && distAhead < 60 && distAhead > 20) {
        e.laneChangeTelegraph = 0.85;
      } else if (e.laneChangeTelegraph > 0) {
        e.laneChangeTelegraph = Math.max(0, e.laneChangeTelegraph - dt);
        if (e.laneChangeTelegraph === 0) e.laneChangeProgress = 0.01;
      } else if (e.laneChangeProgress > 0 && e.laneChangeProgress < 1) {
        e.laneChangeProgress = Math.min(1, e.laneChangeProgress + dt * 1.65);
        const t = e.laneChangeProgress;
        const smooth = t * t * (3 - 2 * t);
        const startX = LANE_CENTERS[e.lane];
        const endX = LANE_CENTERS[e.targetLane];
        e.x = startX + (endX - startX) * smooth;
        if (e.laneChangeProgress >= 1) {
          e.lane = e.targetLane;
          e.x = endX;
        }
      }
    }

    if (e.z < p.z - DESPAWN_BEHIND || e.consumed) continue;

    const dz = Math.abs(e.z - p.z);
    const dx = Math.abs(e.x - p.x);
    const hitZ = e.length * 0.5 + PLAYER_HALF_L;
    // 量化压缩模型体积 → 光梭横向碰撞盒变窄，直观感受 INT4 钻显存墙缝隙！
    const hitX = e.width * 0.5 + PLAYER_HALF_W * precisionSpec.hitboxScale;

    // A. 拾取 KV Cache 命中晶体 / PagedAttention 分页护盾
    if (e.category === 'pickup') {
      if (dz < hitZ + 0.85 && dx < hitX + 0.55) {
        e.consumed = true;
        if (e.kind === 'crystal') {
          state.crystalsCollected += 1;
          p.nitro = Math.min(NITRO_MAX, p.nitro + NITRO_GAIN_CRYSTAL);
          p.speed = Math.min(scaledBaseCruise + NITRO_BONUS_SPEED + 6, p.speed + 4.5);
          const pts = Math.round(SCORE_CRYSTAL * configScoreMult);
          state.score += pts;
          setCallout(state, 'KV Cache 缓存命中！', 'cyan', `免重复计算 · 超频 +${NITRO_GAIN_CRYSTAL}%`);
          events.push({
            type: 'pickup_crystal',
            label: 'KV Cache 命中',
            points: pts,
            x: e.x,
            y: 0.9,
            z: e.z,
          });
        } else {
          state.rootKeysCollected += 1;
          p.shieldTimer = Math.max(p.shieldTimer, SHIELD_DURATION_SEC);
          const pts = Math.round(SCORE_ROOT_KEY * configScoreMult);
          state.score += pts;
          setCallout(state, 'PagedAttention 显存分页盾！', 'emerald', `${SHIELD_DURATION_SEC.toFixed(0)} 秒消除碎片 · 破墙 + 绿波`);
          events.push({
            type: 'pickup_root',
            label: 'PagedAttention 护盾',
            points: pts,
            x: e.x,
            y: 0.9,
            z: e.z,
          });
        }
        continue;
      }
      surviving.push(e);
      continue;
    }

    // B. 碰撞与跃迁跳过判定
    if (dz < hitZ && dx < hitX) {
      if (e.jumpable && p.y >= e.height - VAULT_CLEARANCE_TOLERANCE) {
        if (!e.vaulted) {
          e.vaulted = true;
          if (e.kind === 'glitchcat') {
            state.glitchCatsVaulted += 1;
            p.nitro = Math.min(NITRO_MAX, p.nitro + NITRO_GAIN_GLITCH_VAULT);
            const pts = Math.round(SCORE_GLITCH_VAULT * configScoreMult);
            state.score += pts;
            incrementCombo(state, events, e);
            setCallout(state, 'Top-p 跳出复读死循环！', 'gold', `跃过全息电猫 · +${pts} 分`);
            events.push({
              type: 'glitch_vault',
              label: '跳出复读循环！',
              points: pts,
              x: e.x,
              y: p.y,
              z: e.z,
              entityKind: 'glitchcat',
            });
          } else {
            state.obstaclesVaulted += 1;
            const pts = Math.round(SCORE_OBSTACLE_VAULT * configScoreMult);
            state.score += pts;
            p.nitro = Math.min(NITRO_MAX, p.nitro + 8);
            const vLabel =
              e.kind === 'laserbar'
                ? 'FlashAttention 跨过 O(n²) 栏！'
                : '脉冲腾空跃迁！';
            setCallout(state, vLabel, 'cyan', `+${pts} 分`);
            events.push({
              type: 'obstacle_vault',
              label: vLabel,
              points: pts,
              x: e.x,
              y: p.y,
              z: e.z,
              entityKind: e.kind,
            });
          }
        }
        surviving.push(e);
        continue;
      }

      if (e.kind === 'heatzone') {
        if (!e.vaulted) {
          e.vaulted = true;
          if (!p.boosting && p.shieldTimer <= 0) {
            p.slipTimer = 1.65;
            p.speed = Math.max(15, p.speed * 0.86);
            setCallout(state, '进入 99°C 显卡过热降频区！', 'cyan', '按 Space 脉冲跃过过热区');
            events.push({
              type: 'heat_hit',
              label: '热节流抖动',
              points: 0,
              x: e.x,
              y: 0.2,
              z: e.z,
            });
          }
        }
        surviving.push(e);
        continue;
      }

      if (e.kind === 'lagstrip') {
        if (!e.vaulted) {
          e.vaulted = true;
          if (!p.boosting && p.shieldTimer <= 0) {
            p.speed = Math.max(14, p.speed * SPEEDBUMP_SLOW_FACTOR);
            setCallout(state, '踩中网络延迟抖动带！', 'gold', '起跳越过可保持满速');
            events.push({
              type: 'lag_hit',
              label: '高延迟降速',
              points: 0,
              x: e.x,
              y: 0.2,
              z: e.z,
            });
          }
        }
        surviving.push(e);
        continue;
      }

      // 超频推进撞碎语法报错激光栏 / ROOT 护盾轰飞防火墙！
      if ((p.boosting && e.kind === 'laserbar') || p.shieldTimer > 0) {
        const isShieldBlock = p.shieldTimer > 0 && e.category === 'traffic';
        e.smashed = true;
        e.smashVx = e.x >= p.x ? 14 : -14;
        e.smashVy = 11;
        state.score += 240;
        if (isShieldBlock) {
          p.shieldTimer = 0;
          p.invulnTimer = 0.8;
          setCallout(state, 'ROOT 护盾强制击穿防火墙！', 'emerald', '零降速继续狂飙！');
          events.push({
            type: 'shield_smash',
            label: 'ROOT 破墙！',
            points: 240,
            x: e.x,
            y: 1.0,
            z: e.z,
            entityKind: e.kind,
          });
        } else {
          setCallout(state, '超频粉碎语法激光栏！', 'cyan', '+240 分');
          events.push({
            type: 'barrier_smash',
            label: '粉碎激光栏',
            points: 240,
            x: e.x,
            y: 0.6,
            z: e.z,
            entityKind: e.kind,
          });
        }
        surviving.push(e);
        continue;
      }

      if (p.invulnTimer <= 0) {
        state.crashes += 1;
        p.invulnTimer = CRASH_INVULN_SEC;
        p.stumbleTimer = CRASH_STUMBLE_SEC;
        p.speed = CRASH_RECOVER_SPEED;
        p.boosting = false;
        p.combo = 0;
        p.comboTimer = 0;
        p.feverActive = false;
        state.remainingSec = Math.max(0, state.remainingSec - CRASH_TIME_PENALTY_SEC);

        if (e.category === 'hazard') {
          e.smashed = true;
          e.smashVx = e.x >= p.x ? 10 : -10;
          e.smashVy = 9;
        }

        const crashMsg =
          e.kind === 'glitchcat'
            ? '触发 while(true) 死循环！'
            : e.kind === 'firewall'
              ? '撞上红色防火墙块！'
              : e.kind === 'bugdrone'
                ? '遭遇 NullPointerException！'
                : '堆栈异常·自动热重启！';

        setCallout(state, crashMsg, 'rose', `超时扣减 -${CRASH_TIME_PENALTY_SEC}s`);
        events.push({
          type: 'crash',
          label: crashMsg,
          points: 0,
          x: p.x,
          y: 0.8,
          z: p.z,
          entityKind: e.kind,
        });
      }
      surviving.push(e);
      continue;
    }

    // C. 极限贴墙擦肩判定
    if (
      e.category === 'traffic' &&
      !e.nearMissed &&
      p.stumbleTimer <= 0 &&
      p.speed >= NEAR_MISS_MIN_SPEED &&
      dz < hitZ + 0.55 &&
      dx >= hitX &&
      dx <= hitX + NEAR_MISS_LAT_MARGIN
    ) {
      e.nearMissed = true;
      state.nearMisses += 1;
      incrementCombo(state, events, e);
    }

    surviving.push(e);
  }

  state.entities = surviving;

  const waveOut = spawnWavesAhead({
    playerZ: p.z,
    targetDistance: state.targetDistance,
    nextWaveZ: state.nextWaveZ,
    nextEntityId: state.nextEntityId,
    rngState: state.rngState,
    level,
    existingEntities: state.entities,
    gates: state.gates,
    densityMultiplier: batchSpec.densityScale,
  });
  if (waveOut.spawned.length > 0) state.entities.push(...waveOut.spawned);
  state.nextWaveZ = waveOut.nextWaveZ;
  state.nextEntityId = waveOut.nextEntityId;
  state.rngState = waveOut.rngState;

  state.progressRatio = clamp(p.z / state.targetDistance, 0, 1);

  if (p.z >= state.targetDistance) {
    state.finished = true;
    state.finishedOnTime = true;
    const bonus = Math.round(Math.max(0, state.remainingSec) * SCORE_FINISH_BONUS_PER_SEC);
    state.score += bonus;
    setCallout(state, 'HTTP 200 OK · 突破端口！', 'gold', `提前输出奖励 +${bonus} 分`);
    events.push({
      type: 'finish_win',
      label: 'HTTP 200 OK！',
      points: bonus,
      x: p.x,
      y: p.y,
      z: state.targetDistance,
    });
  } else if (state.remainingSec <= 1e-6) {
    state.remainingSec = 0;
    state.finished = true;
    state.finishedOnTime = false;
    setCallout(state, 'HTTP 504 GATEWAY TIMEOUT', 'rose', '差一点点就完成输出了…');
    events.push({
      type: 'finish_timeout',
      label: '504 请求超时！',
      points: 0,
      x: p.x,
      y: p.y,
      z: p.z,
    });
  }

  return state;
}

function incrementCombo(state: SimState, events: SimEvent[], e: RoadEntity): void {
  const p = state.player;
  p.combo += 1;
  if (p.combo > p.maxCombo) p.maxCombo = p.combo;
  p.comboTimer = NEAR_MISS_COOLDOWN_DECAY;

  const mult = Math.min(8, p.combo);
  const pts = Math.round(SCORE_NEAR_MISS_BASE * mult * (p.boosting ? 2 : 1));
  state.score += pts;
  p.nitro = Math.min(NITRO_MAX, p.nitro + NITRO_GAIN_NEAR_MISS);

  const entityTag =
    e.kind === 'firewall'
      ? '零延迟贴墙绕过！'
      : e.kind === 'bugdrone'
        ? '完美闪避 Bug 无人机！'
        : e.kind === 'gcblock'
          ? '甩开 GC 回收块！'
          : '极限光纤擦肩！';

  if (!p.feverActive && p.combo >= FEVER_COMBO_THRESHOLD) {
    p.feverActive = true;
    setCallout(state, `⚡ 算力超频共振 OVERDRIVE ×${p.combo}`, 'gold', `音画律动暴走 · 积分倍率拉满！`);
    events.push({
      type: 'fever_start',
      label: `OVERDRIVE ×${p.combo}`,
      points: pts,
      x: e.x,
      y: 1.2,
      z: e.z,
      combo: p.combo,
      entityKind: e.kind,
    });
  } else {
    setCallout(state, `${entityTag} ×${p.combo}`, 'cyan', `+${pts} 分 · 超频 +${NITRO_GAIN_NEAR_MISS}%`);
  }

  events.push({
    type: 'near_miss',
    label: entityTag,
    points: pts,
    x: e.x,
    y: 1.1,
    z: e.z,
    combo: p.combo,
    entityKind: e.kind,
  });
}
