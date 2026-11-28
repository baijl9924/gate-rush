import {
  INTERSECTION_SPACING,
  LANE_CENTERS,
  LANE_COUNT,
  SPAWN_AHEAD_MAX,
} from '../config/constants';
import { getIntensityAtProgress, LevelConfig } from '../config/levels';
import { nextRandom, nextRandomInt, nextRandomRange } from './prng';
import { EntityKind, IntersectionGate, RoadEntity, SignalColor } from './types';

interface EntitySpec {
  category: 'traffic' | 'hazard' | 'pickup';
  width: number;
  length: number;
  height: number;
  jumpable: boolean;
  speedMin: number;
  speedMax: number;
}

export const ENTITY_SPECS: Record<EntityKind, EntitySpec> = {
  firewall: {
    category: 'traffic',
    width: 2.52,
    length: 9.2,
    height: 3.4,
    jumpable: false,
    speedMin: 10.5,
    speedMax: 13.8,
  },
  memleak: {
    category: 'traffic',
    width: 2.02,
    length: 4.5,
    height: 1.75,
    jumpable: false,
    speedMin: 12.5,
    speedMax: 16.5,
  },
  gcblock: {
    category: 'traffic',
    width: 2.08,
    length: 4.8,
    height: 1.85,
    jumpable: false,
    speedMin: 14.0,
    speedMax: 18.2,
  },
  bugdrone: {
    category: 'traffic',
    width: 1.24,
    length: 2.35,
    height: 1.65,
    jumpable: false,
    speedMin: 15.5,
    speedMax: 20.5,
  },
  glitchcat: {
    category: 'hazard',
    width: 1.18,
    length: 1.25,
    height: 0.65,
    jumpable: true,
    speedMin: 0,
    speedMax: 0,
  },
  laserbar: {
    category: 'hazard',
    width: 1.85,
    length: 0.9,
    height: 0.82,
    jumpable: true,
    speedMin: 0,
    speedMax: 0,
  },
  lagstrip: {
    category: 'hazard',
    width: 2.85,
    length: 1.1,
    height: 0.36,
    jumpable: true,
    speedMin: 0,
    speedMax: 0,
  },
  heatzone: {
    category: 'hazard',
    width: 2.55,
    length: 3.8,
    height: 0.16,
    jumpable: true,
    speedMin: 0,
    speedMax: 0,
  },
  ddos: {
    category: 'hazard',
    width: 1.55,
    length: 1.9,
    height: 0.92,
    jumpable: true,
    speedMin: 3.2,
    speedMax: 4.6,
  },
  crystal: {
    category: 'pickup',
    width: 1.35,
    length: 1.35,
    height: 1.4,
    jumpable: false,
    speedMin: 0,
    speedMax: 0,
  },
  rootkey: {
    category: 'pickup',
    width: 1.35,
    length: 1.35,
    height: 1.4,
    jumpable: false,
    speedMin: 0,
    speedMax: 0,
  },
};

export function createInitialGates(
  targetDistance: number,
  rngState: number
): { gates: IntersectionGate[]; rngState: number } {
  const gates: IntersectionGate[] = [];
  let rng = rngState;
  let id = 1;
  for (let z = INTERSECTION_SPACING; z < targetDistance - 180; z += INTERSECTION_SPACING) {
    const rOffset = nextRandomRange(rng, 0, 11.5);
    rng = rOffset.nextState;
    const rOpen = nextRandomInt(rng, 0, LANE_COUNT);
    rng = rOpen.nextState;
    gates.push({
      id: id++,
      z,
      cycleOffset: rOffset.value,
      currentSignal: computeGateSignal(0, rOffset.value),
      passed: false,
      openLaneOnRed: rOpen.value,
    });
  }
  return { gates, rngState: rng };
}

/**
 * API 限流安全闸门周期（11.5 秒）：
 * 0.0 - 5.5s: 200 OK (green) | 5.5 - 8.2s: 429 WARN (yellow, 极限冲卡!) | 8.2 - 11.5s: 503 BLOCK (red, 穿后门!)
 */
export function computeGateSignal(elapsedSec: number, cycleOffset: number): SignalColor {
  const t = (elapsedSec + cycleOffset) % 11.5;
  if (t < 5.5) return 'green';
  if (t < 8.2) return 'yellow';
  return 'red';
}

function pickTrafficKind(level: LevelConfig, rngState: number): { kind: EntityKind; nextState: number } {
  const r = nextRandom(rngState);
  const v = r.value;
  const droneCut = level.droneRate;
  const fwCut = droneCut + level.firewallRate;
  const gcCut = fwCut + level.gcRate;
  if (v < droneCut) return { kind: 'bugdrone', nextState: r.nextState };
  if (v < fwCut) return { kind: 'firewall', nextState: r.nextState };
  if (v < gcCut) return { kind: 'gcblock', nextState: r.nextState };
  return { kind: 'memleak', nextState: r.nextState };
}

function pickHazardKind(level: LevelConfig, rngState: number): { kind: EntityKind; nextState: number } {
  let rng = rngState;
  const r = nextRandom(rng);
  rng = r.nextState;
  let acc = level.glitchCatChance;
  if (r.value < acc) return { kind: 'glitchcat', nextState: rng };
  acc += level.heatZoneChance;
  if (r.value < acc) return { kind: 'heatzone', nextState: rng };
  acc += level.ddosChance;
  if (r.value < acc) return { kind: 'ddos', nextState: rng };
  const r2 = nextRandom(rng);
  rng = r2.nextState;
  return { kind: r2.value < 0.52 ? 'lagstrip' : 'laserbar', nextState: rng };
}

function makeEntity(
  id: number,
  kind: EntityKind,
  lane: number,
  z: number,
  rngState: number
): { entity: RoadEntity; nextState: number } {
  const spec = ENTITY_SPECS[kind];
  const rSpd = nextRandomRange(rngState, spec.speedMin, spec.speedMax);
  const rCol = nextRandomInt(rSpd.nextState, 0, 5);

  const entity: RoadEntity = {
    id,
    kind,
    category: spec.category,
    lane,
    targetLane: lane,
    laneChangeTelegraph: 0,
    laneChangeProgress: 0,
    x: LANE_CENTERS[lane],
    z,
    speed: rSpd.value,
    width: spec.width,
    length: spec.length,
    height: spec.height,
    jumpable: spec.jumpable,
    colorIndex: rCol.value,
    nearMissed: false,
    vaulted: false,
    consumed: false,
    smashed: false,
    smashVx: 0,
    smashVy: 0,
  };
  return { entity, nextState: rCol.nextState };
}

export function spawnWavesAhead(params: {
  playerZ: number;
  targetDistance: number;
  nextWaveZ: number;
  nextEntityId: number;
  rngState: number;
  level: LevelConfig;
  existingEntities: RoadEntity[];
  gates: IntersectionGate[];
  densityMultiplier?: number;
}): {
  spawned: RoadEntity[];
  nextWaveZ: number;
  nextEntityId: number;
  rngState: number;
} {
  const { playerZ, targetDistance, level, gates } = params;
  const densityMult = params.densityMultiplier ?? 1.0;
  let { nextWaveZ, nextEntityId, rngState } = params;
  const spawned: RoadEntity[] = [];

  const horizonZ = Math.min(targetDistance - 48, playerZ + SPAWN_AHEAD_MAX);

  while (nextWaveZ <= horizonZ) {
    const progress = Math.max(0, Math.min(1, nextWaveZ / targetDistance));
    const beat = getIntensityAtProgress(level, progress);
    const nearGate = gates.some((g) => Math.abs(g.z - nextWaveZ) < 16);

    const rSafe = nextRandomInt(rngState, 0, LANE_COUNT);
    rngState = rSafe.nextState;
    const openLane = rSafe.value;
    const otherLanes = [0, 1, 2, 3].filter((l) => l !== openLane);

    const rCount = nextRandom(rngState);
    rngState = rCount.nextState;
    let blockCount = 1;
    if (beat.intensity >= 0.78) {
      blockCount = rCount.value < 0.52 ? 3 : 2;
    } else if (beat.intensity >= 0.5) {
      blockCount = rCount.value < 0.25 ? 3 : rCount.value < 0.78 ? 2 : 1;
    } else {
      blockCount = rCount.value < 0.4 ? 2 : 1;
    }

    for (let i = otherLanes.length - 1; i > 0; i--) {
      const rSwap = nextRandomInt(rngState, 0, i + 1);
      rngState = rSwap.nextState;
      const tmp = otherLanes[i];
      otherLanes[i] = otherLanes[rSwap.value];
      otherLanes[rSwap.value] = tmp;
    }

    const usedLanes = new Set<number>();

    for (let i = 0; i < blockCount; i++) {
      const lane = otherLanes[i];
      const rKind = pickTrafficKind(level, rngState);
      rngState = rKind.nextState;
      const rJitter = nextRandomRange(rngState, -5.5, 5.5);
      rngState = rJitter.nextState;
      const spawnZ = nextWaveZ + rJitter.value;

      const overlaps =
        params.existingEntities.some(
          (e) => e.lane === lane && Math.abs(e.z - spawnZ) < e.length + 11
        ) ||
        spawned.some((e) => e.lane === lane && Math.abs(e.z - spawnZ) < e.length + 11);

      if (!overlaps) {
        const created = makeEntity(nextEntityId++, rKind.kind, lane, spawnZ, rngState);
        rngState = created.nextState;
        if (created.entity.kind === 'bugdrone' && nextWaveZ > 220) {
          const rShift = nextRandom(rngState);
          rngState = rShift.nextState;
          if (rShift.value < level.droneLaneChangeChance) {
            const cands = [lane - 1, lane + 1].filter(
              (l) => l >= 0 && l < LANE_COUNT && l !== openLane
            );
            if (cands.length > 0) {
              const rPick = nextRandomInt(rngState, 0, cands.length);
              rngState = rPick.nextState;
              created.entity.targetLane = cands[rPick.value];
            }
          }
        }
        spawned.push(created.entity);
        usedLanes.add(lane);
      }
    }

    if (!nearGate) {
      const rFeat = nextRandom(rngState);
      rngState = rFeat.nextState;
      if (rFeat.value < level.pickupChance) {
        const rType = nextRandom(rngState);
        rngState = rType.nextState;
        const pKind: EntityKind = rType.value < 0.78 ? 'crystal' : 'rootkey';
        const created = makeEntity(nextEntityId++, pKind, openLane, nextWaveZ + 4, rngState);
        rngState = created.nextState;
        spawned.push(created.entity);
      } else if (rFeat.value < level.pickupChance + 0.38) {
        const freeLanes = [0, 1, 2, 3].filter((l) => !usedLanes.has(l));
        if (freeLanes.length > 0) {
          const rLPick = nextRandomInt(rngState, 0, freeLanes.length);
          rngState = rLPick.nextState;
          const hLane = freeLanes[rLPick.value];
          const rHKind = pickHazardKind(level, rngState);
          rngState = rHKind.nextState;
          const finalKind: EntityKind =
            nextWaveZ >= 95 && nextWaveZ <= 165 ? 'glitchcat' : rHKind.kind;
          const created = makeEntity(nextEntityId++, finalKind, hLane, nextWaveZ + 2, rngState);
          rngState = created.nextState;
          spawned.push(created.entity);
        }
      }
    }

    const gapSpan = level.waveMaxGapMeters - level.waveMinGapMeters;
    const baseGap = level.waveMaxGapMeters - beat.intensity * gapSpan * 0.78;
    const rGap = nextRandomRange(rngState, 0.85, 1.15);
    rngState = rGap.nextState;
    const stepMeters = Math.max(19, (baseGap / (level.trafficDensity * densityMult)) * rGap.value);
    nextWaveZ += stepMeters;
  }

  return { spawned, nextWaveZ, nextEntityId, rngState };
}
