import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { DISPLAY_TOKS_SCALE, ROAD_WIDTH } from '../config/constants';
import { getLevelConfig, LevelId } from '../config/levels';
import { SimState } from '../sim/types';
import { GameFeelController, ParticleBurstSystem } from './gameFeel';
import {
  ChaseShuttleRig,
  CockpitRig,
  createChaseShuttleMesh,
  createOutputPortalMesh,
  createRateLimitGateMesh,
  createRoadEntityMesh,
  createShuttleCockpit,
  RoadEntityMesh,
  SignalGantryRig,
} from './meshes3d';
import {
  createCyberSkyShader,
  createFiberBusShader,
  createGodRayShader,
  createSpeedLinesShader,
} from './shaders3d';
import {
  createShuttleVisorCanvas,
  createVramTowerTexture,
  ShuttleVisorCanvas,
} from './textures3d';

export type CameraMode = 'fpv' | 'chase';

interface PropInstance {
  group: THREE.Group;
  baseZ: number;
  loopLen: number;
  rotors: THREE.Object3D[];
}

/**
 * 《光速 Token：算力突围 · TOKEN RUSH 3D》音频律动赛博 3D 渲染引擎：
 * - 每一拍 Synthwave 底鼓通过 beatPulse 实时驱动：PCB 光纤总线波纹、跨道霓虹巨拱、天空量子核心日环、光梭全息频谱！
 * - 第一视角双翼赛博光梭驾驶舱 + 一键追尾三角光梭视角（V）
 * - UnrealBloomPass 赛博霓虹辉光 + 480 道电弧数据雨 / 飘浮算力光粒 / 过热火星
 */
export class ThreeTokenRenderer {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly composer: EffectComposer;
  private readonly bloomPass: UnrealBloomPass;

  private readonly roadMat: THREE.ShaderMaterial;
  private readonly skyMat: THREE.ShaderMaterial;
  private readonly speedLinesMat: THREE.ShaderMaterial;
  private readonly godRayMats: THREE.ShaderMaterial[] = [];
  private readonly godRayGroup = new THREE.Group();
  private readonly sunLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly fog: THREE.Fog;

  // 第一视角光梭驾驶舱 + 追尾光梭 + 终点 200 OK 量子星门
  private readonly visor: ShuttleVisorCanvas;
  private readonly cockpit: CockpitRig;
  private readonly chaseShuttle: ChaseShuttleRig;
  private readonly outputPortal: { group: THREE.Group; spinRing: THREE.Object3D };

  // 无限循环沿街 VRAM 显存巨塔 + 跨道律动霓虹拱门
  private readonly corridorProps: PropInstance[] = [];
  private readonly archNeonMats: THREE.MeshStandardMaterial[] = [];

  private readonly entityMeshes = new Map<number, RoadEntityMesh>();
  private readonly gateRigs = new Map<number, SignalGantryRig>();

  // 数据雨丝 / 悬浮光子火星 / 对象池粒子爆发
  private readonly rainLines: THREE.LineSegments;
  private readonly rainGeo: THREE.BufferGeometry;
  private readonly rainMat: THREE.LineBasicMaterial;
  private readonly ambientMotes: THREE.Points;
  private readonly ambientMotesGeo: THREE.BufferGeometry;
  private readonly ambientMotesMat: THREE.PointsMaterial;
  private readonly particles: ParticleBurstSystem;

  public readonly feel = new GameFeelController();
  private cameraMode: CameraMode = 'fpv';
  private currentLevelId: LevelId = 'greenbus';
  private currentFov = 72;
  private dangerFlash = 0;
  private elapsedVisual = 0;
  private reduceMotion = false;
  private disposed = false;

  private readonly resizeObserver: ResizeObserver;

  constructor(container: HTMLElement) {
    this.container = container;
    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.fog = new THREE.Fog(0x051c1d, 44, 168);
    this.scene.fog = this.fog;

    this.camera = new THREE.PerspectiveCamera(72, width / height, 0.15, 340);
    this.scene.add(this.camera);

    // 赛博冷暖补光
    this.hemiLight = new THREE.HemisphereLight(0x67e8f9, 0x0b1220, 1.15);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xa3e635, 1.55);
    this.sunLight.position.set(18, 38, -50);
    this.scene.add(this.sunLight);

    // 赛博星河 + 律动量子核心穹顶
    this.skyMat = createCyberSkyShader('#030b12', '#08332c', '#76b900');
    const skyDome = new THREE.Mesh(new THREE.SphereGeometry(250, 28, 18), this.skyMat);
    this.scene.add(skyDome);

    // 量子全息光柱
    for (let i = 0; i < 4; i++) {
      const m = createGodRayShader(0x22d3ee, 0.085);
      this.godRayMats.push(m);
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(16, 48), m);
      plane.position.set(-14 + i * 10, 19, -46 - i * 24);
      plane.rotation.z = -0.22;
      this.godRayGroup.add(plane);
    }
    this.scene.add(this.godRayGroup);

    // 音频律动 4 通道 GPU 光纤电路总线 + 两侧无限虚拟网格深渊
    this.roadMat = createFiberBusShader();
    const roadMesh = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_WIDTH, 200, 1, 1), this.roadMat);
    roadMesh.rotation.x = -Math.PI / 2;
    roadMesh.position.set(0, 0, -76);
    this.scene.add(roadMesh);

    const floorVoidMat = new THREE.MeshStandardMaterial({
      color: 0x050a14,
      roughness: 0.35,
      metalness: 0.7,
    });
    for (const side of [-1, 1]) {
      const flank = new THREE.Mesh(new THREE.PlaneGeometry(60, 200), floorVoidMat);
      flank.rotation.x = -Math.PI / 2;
      flank.position.set(side * (ROAD_WIDTH * 0.5 + 30), -0.08, -76);
      this.scene.add(flank);
    }

    // 沿通道无限高速循环：VRAM 显存巨塔 + 跨道律动霓虹巨拱 + GPU 散热转子
    this.buildCyberCorridor();

    // 第一视角双翼赛博光梭驾驶舱（挂在主相机正下方）
    this.visor = createShuttleVisorCanvas();
    this.cockpit = createShuttleCockpit(this.visor);
    this.camera.add(this.cockpit.root);

    // 第一视角放射状量子速度线叠加层
    this.speedLinesMat = createSpeedLinesShader();
    const speedQuad = new THREE.Mesh(new THREE.PlaneGeometry(1.75, 1.25), this.speedLinesMat);
    speedQuad.position.set(0, 0, -0.52);
    speedQuad.renderOrder = 999;
    speedQuad.frustumCulled = false;
    this.camera.add(speedQuad);

    // 追尾第三视角三角赛博光梭
    this.chaseShuttle = createChaseShuttleMesh();
    this.chaseShuttle.root.visible = false;
    this.scene.add(this.chaseShuttle.root);

    // 终点 HTTP 200 OK 量子输出端口
    this.outputPortal = createOutputPortalMesh();
    this.outputPortal.group.visible = false;
    this.scene.add(this.outputPortal.group);

    // 480 道赛博电弧数据雨丝（第 2 关激活）
    const rainCount = 480;
    const rainPositions = new Float32Array(rainCount * 6);
    for (let i = 0; i < rainCount; i++) {
      const rx = (Math.random() - 0.5) * 34;
      const ry = Math.random() * 18;
      const rz = -Math.random() * 88;
      rainPositions[i * 6] = rx;
      rainPositions[i * 6 + 1] = ry;
      rainPositions[i * 6 + 2] = rz;
      rainPositions[i * 6 + 3] = rx - 0.14;
      rainPositions[i * 6 + 4] = ry - 1.2;
      rainPositions[i * 6 + 5] = rz + 1.2;
    }
    this.rainGeo = new THREE.BufferGeometry();
    this.rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
    this.rainMat = new THREE.LineBasicMaterial({
      color: 0xe879f9,
      transparent: true,
      opacity: 0.58,
    });
    this.rainLines = new THREE.LineSegments(this.rainGeo, this.rainMat);
    this.rainLines.visible = false;
    this.scene.add(this.rainLines);

    // 悬浮光子比特 / 过热熔炉火星
    const moteCount = 150;
    const motePos = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i++) {
      motePos[i * 3] = (Math.random() - 0.5) * 28;
      motePos[i * 3 + 1] = 0.5 + Math.random() * 11;
      motePos[i * 3 + 2] = -Math.random() * 96;
    }
    this.ambientMotesGeo = new THREE.BufferGeometry();
    this.ambientMotesGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
    this.ambientMotesMat = new THREE.PointsMaterial({
      color: 0x76b900,
      size: 0.24,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
    });
    this.ambientMotes = new THREE.Points(this.ambientMotesGeo, this.ambientMotesMat);
    this.scene.add(this.ambientMotes);

    // 对象池粒子爆发系统
    this.particles = new ParticleBurstSystem(200);
    this.scene.add(this.particles.mesh);

    // 赛博霓虹光学 Bloom 管线
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.52, 0.45, 0.76);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    this.feel.maxOffset.set(0.32, 0.24, 0.16);
    this.applyLevelTheme('greenbus');

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);
  }

  private buildCyberCorridor(): void {
    const texCyan = createVramTowerTexture('#22d3ee');
    const texGreen = createVramTowerTexture('#76b900');
    const pillarMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.25,
      metalness: 0.8,
    });

    const loopLen = 192;
    const count = 8;
    const stepZ = loopLen / count;

    for (let i = 0; i < count; i++) {
      const baseZ = -i * stepZ;
      const g = new THREE.Group();
      const rotors: THREE.Object3D[] = [];

      // 跨 4 车道巨型赛博霓虹拱门（每一拍底鼓同步脉动！）
      const archNeonMat = new THREE.MeshStandardMaterial({
        color: 0x76b900,
        emissive: 0x76b900,
        emissiveIntensity: 1.5,
        roughness: 0.2,
      });
      this.archNeonMats.push(archNeonMat);

      for (const side of [-1, 1]) {
        // 拱门立柱
        const col = new THREE.Mesh(new THREE.BoxGeometry(0.42, 9.2, 0.48), pillarMat);
        col.position.set(side * (ROAD_WIDTH * 0.5 + 1.25), 4.6, 0);
        g.add(col);

        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.14, 8.8, 0.54), archNeonMat);
        strip.position.set(side * (ROAD_WIDTH * 0.5 + 1.02), 4.6, 0);
        g.add(strip);

        // 巨型 VRAM 显存高塔
        const h = 15 + ((i * 7 + (side > 0 ? 4 : 0)) % 12);
        const w = 8 + (i % 3) * 2;
        const tMat = new THREE.MeshStandardMaterial({
          map: (i + (side > 0 ? 1 : 0)) % 2 === 0 ? texCyan : texGreen,
          roughness: 0.45,
          metalness: 0.4,
        });
        const tower = new THREE.Mesh(new THREE.BoxGeometry(w, h, 11), tMat);
        tower.position.set(side * (ROAD_WIDTH * 0.5 + 9.5 + w * 0.5), h * 0.5, -4);
        g.add(tower);

        // 沿途旋转悬浮 GPU 冷却转子环
        if (i % 2 === 0) {
          const rotor = new THREE.Mesh(new THREE.TorusGeometry(2.1, 0.14, 8, 6), archNeonMat);
          rotor.position.set(side * (ROAD_WIDTH * 0.5 + 5.2), 5.2, 6);
          rotor.rotation.y = side * 0.35;
          g.add(rotor);
          rotors.push(rotor);
        }
      }

      // 顶部跨道横梁霓虹灯带
      const topBar = new THREE.Mesh(new THREE.BoxGeometry(ROAD_WIDTH + 2.8, 0.28, 0.42), pillarMat);
      topBar.position.set(0, 9.2, 0);
      g.add(topBar);

      const topNeon = new THREE.Mesh(new THREE.BoxGeometry(ROAD_WIDTH + 2.1, 0.14, 0.48), archNeonMat);
      topNeon.position.set(0, 9.0, 0);
      g.add(topNeon);

      this.scene.add(g);
      this.corridorProps.push({ group: g, baseZ, loopLen, rotors });
    }
  }

  public setCameraMode(mode: CameraMode): void {
    this.cameraMode = mode;
    this.cockpit.root.visible = mode === 'fpv';
    this.chaseShuttle.root.visible = mode === 'chase';
  }

  public getCameraMode(): CameraMode {
    return this.cameraMode;
  }

  public setReduceMotion(reduce: boolean): void {
    this.reduceMotion = reduce;
    this.feel.setReduceMotion(reduce);
  }

  public applyLevelTheme(levelId: LevelId): void {
    this.currentLevelId = levelId;
    const level = getLevelConfig(levelId);

    this.skyMat.uniforms.uTopColor.value.set(level.theme.skyTop);
    this.skyMat.uniforms.uBottomColor.value.set(level.theme.skyBottom);
    this.skyMat.uniforms.uAccentColor.value.set(level.theme.accentHex);

    this.fog.color.set(level.theme.fogColor);
    this.roadMat.uniforms.uRoadTint.value.setHex(level.theme.roadTint);
    this.roadMat.uniforms.uGridColor.value.setHex(level.theme.gridHex);
    this.roadMat.uniforms.uSecondaryColor.value.setHex(level.theme.secondaryHex);
    this.roadMat.uniforms.uRainIntensity.value = level.realm === 'neonrain' ? 0.95 : 0.0;
    this.roadMat.uniforms.uFinishDist.value = level.targetDistance;

    for (const mat of this.archNeonMats) {
      mat.color.set(level.theme.accentHex);
      mat.emissive.set(level.theme.accentHex);
    }

    if (level.realm === 'neonrain') {
      this.sunLight.color.setHex(0xe879f9);
      this.hemiLight.color.setHex(0x38bdf8);
      this.godRayGroup.visible = false;
      this.rainLines.visible = true;
      this.rainMat.color.setHex(0xe879f9);
      this.ambientMotes.visible = false;
    } else if (level.realm === 'inferno') {
      this.sunLight.color.setHex(0xfb923c);
      this.hemiLight.color.setHex(0xf59e0b);
      this.godRayGroup.visible = true;
      this.godRayMats.forEach((m) => {
        m.uniforms.uColor.value.setHex(0xfb923c);
        m.uniforms.uOpacity.value = 0.095;
      });
      this.rainLines.visible = false;
      this.ambientMotes.visible = true;
      this.ambientMotesMat.color.setHex(0xfb923c);
      this.ambientMotesMat.size = 0.3;
    } else {
      this.sunLight.color.setHex(0xa3e635);
      this.hemiLight.color.setHex(0x67e8f9);
      this.godRayGroup.visible = true;
      this.godRayMats.forEach((m) => {
        m.uniforms.uColor.value.setHex(0x22d3ee);
        m.uniforms.uOpacity.value = 0.085;
      });
      this.rainLines.visible = false;
      this.ambientMotes.visible = true;
      this.ambientMotesMat.color.setHex(0x76b900);
      this.ambientMotesMat.size = 0.24;
    }
  }

  public triggerEvents(state: SimState): void {
    for (const ev of state.events) {
      const worldRelZ = -(ev.z - state.player.z);
      if (ev.type === 'near_miss') {
        this.feel.triggerTier('small');
        this.feel.triggerHitStop(0.032, 0.35);
        this.particles.emit(ev.x, 1.1, worldRelZ, [0x22d3ee, 0x76b900, 0xffffff], 14, 11);
      } else if (ev.type === 'fever_start') {
        this.feel.triggerTier('medium');
        this.particles.emit(state.player.x, 1.4, -2.5, [0x76b900, 0x22d3ee, 0xe879f9], 26, 13);
      } else if (ev.type === 'boost_start') {
        this.feel.addTrauma(0.24);
        this.particles.emit(state.player.x, 0.7, -1.2, [0x22d3ee, 0x76b900], 16, 12);
      } else if (ev.type === 'glitch_vault' || ev.type === 'obstacle_vault') {
        this.feel.addTrauma(0.18);
        this.particles.emit(ev.x, 0.8, worldRelZ, [0xfbbf24, 0xf97316, 0xffffff], 18, 10);
      } else if (ev.type === 'pickup_crystal') {
        this.feel.addTrauma(0.16);
        this.particles.emit(ev.x, 1.0, worldRelZ, [0x22d3ee, 0x67e8f9, 0xffffff], 18, 10);
      } else if (ev.type === 'pickup_root') {
        this.feel.triggerTier('small');
        this.particles.emit(ev.x, 1.0, worldRelZ, [0x76b900, 0x34d399, 0xfacc15], 22, 11);
      } else if (ev.type === 'rate_dash') {
        this.feel.triggerTier('medium');
        this.particles.emit(state.player.x, 1.8, -2, [0xfacc15, 0x22d3ee], 22, 12);
      } else if (ev.type === 'shield_smash' || ev.type === 'barrier_smash') {
        this.feel.triggerTier('medium');
        this.particles.emit(ev.x, 0.9, worldRelZ, [0x76b900, 0xff2244, 0x22d3ee], 24, 14);
      } else if (ev.type === 'crash' || ev.type === 'block_penalty') {
        this.feel.triggerTier('large');
        this.dangerFlash = this.reduceMotion ? 0.25 : 0.95;
        this.particles.emit(state.player.x, 0.9, -1.5, [0xff2244, 0xf97316, 0xe879f9], 32, 14);
      } else if (ev.type === 'lag_hit' || ev.type === 'heat_hit') {
        this.feel.addTrauma(0.32);
        const cols = ev.type === 'heat_hit' ? [0xf97316, 0xef4444] : [0xfacc15, 0xffffff];
        this.particles.emit(state.player.x, 0.4, -1.5, cols, 14, 9);
      } else if (ev.type === 'land') {
        this.feel.addTrauma(0.12);
      }
    }
  }

  public render(state: SimState, realDt: number, beatPulse = 0): void {
    if (this.disposed) return;

    if (state.levelId !== this.currentLevelId) {
      this.applyLevelTheme(state.levelId);
    }

    const dt = Math.min(0.05, Math.max(0.001, realDt));
    this.elapsedVisual += dt;
    this.dangerFlash = Math.max(0, this.dangerFlash - dt * 2.6);

    const p = state.player;
    const shake = this.feel.update(dt);
    const toks = p.speed * DISPLAY_TOKS_SCALE;
    const boostGlow = p.boosting ? 1.0 : p.feverActive ? 0.62 : 0.0;
    const visualBeat = this.reduceMotion ? beatPulse * 0.25 : beatPulse;

    // 1. 驱动音频律动 Shader Uniforms
    this.roadMat.uniforms.uTime.value = this.elapsedVisual;
    this.roadMat.uniforms.uScrollZ.value = p.z;
    this.roadMat.uniforms.uBeatPulse.value = visualBeat;
    this.roadMat.uniforms.uBoostIntensity.value = boostGlow;
    this.roadMat.uniforms.uFinishDist.value = state.targetDistance;

    this.skyMat.uniforms.uTime.value = this.elapsedVisual;
    this.skyMat.uniforms.uBeatPulse.value = visualBeat;

    for (const m of this.godRayMats) {
      m.uniforms.uTime.value = this.elapsedVisual;
    }

    // 跨道巨型霓虹拱门随底鼓同步闪烁脉动！
    const archIntensity = 1.25 + visualBeat * 1.45 + boostGlow * 0.65;
    for (const mat of this.archNeonMats) {
      mat.emissiveIntensity = archIntensity;
    }

    // 2. 沿街 VRAM 巨塔 + 霓虹拱门 + 冷却转子循环推进
    for (const prop of this.corridorProps) {
      let relZ = (prop.baseZ + p.z) % prop.loopLen;
      if (relZ > 22) relZ -= prop.loopLen;
      if (relZ < -(prop.loopLen - 22)) relZ += prop.loopLen;
      prop.group.position.z = relZ;
      for (const rotor of prop.rotors) {
        rotor.rotation.z += dt * (1.8 + visualBeat * 2.5);
      }
    }

    // 3. 终点「HTTP 200 OK」量子输出端口
    const distToFinish = state.targetDistance - p.z;
    if (distToFinish < 260 && distToFinish > -35) {
      this.outputPortal.group.visible = true;
      this.outputPortal.group.position.set(0, 0, -distToFinish);
      this.outputPortal.spinRing.rotation.z += dt * 1.8;
    } else {
      this.outputPortal.group.visible = false;
    }

    // 4. API 限流安全闸门龙门架
    const activeGateIds = new Set<number>();
    for (const gate of state.gates) {
      const distAhead = gate.z - p.z;
      if (distAhead < -24 || distAhead > 170) continue;
      activeGateIds.add(gate.id);

      let rig = this.gateRigs.get(gate.id);
      if (!rig) {
        rig = createRateLimitGateMesh(gate.openLaneOnRed);
        this.scene.add(rig.group);
        this.gateRigs.set(gate.id, rig);
      }
      rig.group.position.set(0, 0, -distAhead);
      rig.redMat.emissiveIntensity = gate.currentSignal === 'red' ? 2.8 : 0.08;
      rig.yellowMat.emissiveIntensity = gate.currentSignal === 'yellow' ? 2.8 : 0.08;
      rig.greenMat.emissiveIntensity = gate.currentSignal === 'green' ? 2.8 : 0.08;
      rig.redBlockers.visible = gate.currentSignal === 'red';
      rig.gapMarker.visible = gate.currentSignal === 'red';
    }
    for (const [id, rig] of this.gateRigs) {
      if (!activeGateIds.has(id)) {
        this.scene.remove(rig.group);
        this.disposeObject(rig.group);
        this.gateRigs.delete(id);
      }
    }

    // 5. 同步全部赛博障碍物与能量晶体
    const aliveIds = new Set<number>();
    for (const e of state.entities) {
      const relZ = -(e.z - p.z);
      if (relZ < -175 || relZ > 26) continue;
      aliveIds.add(e.id);

      let mesh = this.entityMeshes.get(e.id);
      if (!mesh) {
        mesh = createRoadEntityMesh(e);
        this.scene.add(mesh.group);
        this.entityMeshes.set(e.id, mesh);
      }

      if (e.smashed) {
        mesh.group.position.set(e.x, Math.max(0.2, mesh.group.position.y + e.smashVy * dt), relZ);
        mesh.group.rotation.x += dt * 8;
        mesh.group.rotation.z += dt * 10;
      } else {
        mesh.group.position.set(e.x, 0, relZ);
        if (e.kind === 'bugdrone') {
          const shiftingDir = Math.sign(e.targetLane - e.lane);
          if (e.laneChangeTelegraph > 0 && shiftingDir !== 0) {
            const blinkOn = Math.sin(this.elapsedVisual * 24) > 0;
            if (mesh.blinkerLeft) {
              (mesh.blinkerLeft.material as THREE.MeshStandardMaterial).emissiveIntensity =
                shiftingDir < 0 && blinkOn ? 3.5 : 0;
            }
            if (mesh.blinkerRight) {
              (mesh.blinkerRight.material as THREE.MeshStandardMaterial).emissiveIntensity =
                shiftingDir > 0 && blinkOn ? 3.5 : 0;
            }
            if (mesh.telegraphPlane && mesh.telegraphMat) {
              mesh.telegraphPlane.visible = true;
              mesh.telegraphPlane.position.x = shiftingDir * 1.65;
              mesh.telegraphMat.uniforms.uTime.value = this.elapsedVisual;
              mesh.telegraphMat.uniforms.uDir.value = shiftingDir;
            }
          } else {
            if (mesh.telegraphPlane) mesh.telegraphPlane.visible = false;
            if (mesh.blinkerLeft) {
              (mesh.blinkerLeft.material as THREE.MeshStandardMaterial).emissiveIntensity = 0;
            }
            if (mesh.blinkerRight) {
              (mesh.blinkerRight.material as THREE.MeshStandardMaterial).emissiveIntensity = 0;
            }
          }
          mesh.group.rotation.z =
            e.laneChangeProgress > 0 && e.laneChangeProgress < 1 ? -shiftingDir * 0.28 : 0;
        }
      }

      if (mesh.spinTarget) {
        if (e.kind === 'glitchcat') {
          mesh.spinTarget.rotation.z = 0.5 + Math.sin(this.elapsedVisual * 5.5 + e.id) * 0.34;
        } else if (e.kind === 'bugdrone') {
          mesh.spinTarget.rotation.z += dt * 6.0;
        } else if (e.kind === 'memleak' || e.kind === 'gcblock') {
          mesh.spinTarget.rotation.y += dt * 2.4;
          mesh.spinTarget.rotation.x += dt * 1.5;
        } else {
          mesh.spinTarget.rotation.y += dt * 3.0;
          if (e.category === 'pickup') {
            mesh.spinTarget.position.y = 1.1 + Math.sin(this.elapsedVisual * 4.2 + e.id) * 0.18;
          }
        }
      }
    }

    for (const [id, mesh] of this.entityMeshes) {
      if (!aliveIds.has(id)) {
        this.scene.remove(mesh.group);
        this.disposeObject(mesh.group);
        this.entityMeshes.delete(id);
      }
    }

    // 6. 更新第一视角赛博光梭双翼与实时全息仪表盘
    this.visor.update(toks, p.nitro, p.boosting, p.feverActive, p.shieldTimer > 0, visualBeat);
    const hoverBob = this.reduceMotion ? 0 : Math.sin(this.elapsedVisual * 7) * 0.008;
    this.cockpit.root.position.set(
      0,
      -0.64 + hoverBob - (p.y > 0 ? 0.025 : 0),
      -1.16 + (p.boosting ? 0.05 : 0)
    );
    this.cockpit.bankPivot.rotation.z = p.leanAngle * 0.78;
    this.cockpit.bankPivot.rotation.y = p.leanAngle * 0.45;
    this.cockpit.shieldAuraMesh.visible = p.shieldTimer > 0;
    this.cockpit.shieldAuraMesh.rotation.z += dt * 1.6;

    const plasmaHex = p.boosting
      ? 0x22d3ee
      : p.shieldTimer > 0
        ? 0x34d399
        : p.feverActive
          ? 0xf59e0b
          : 0x76b900;
    this.cockpit.plasmaMat.color.setHex(plasmaHex);
    this.cockpit.plasmaMat.emissive.setHex(plasmaHex);
    this.cockpit.plasmaMat.emissiveIntensity =
      (p.boosting ? 2.9 : p.feverActive ? 2.2 : 1.45) + visualBeat * 0.75;

    // 7. 更新追尾光梭
    if (this.cameraMode === 'chase') {
      this.chaseShuttle.root.position.set(p.x, p.y + hoverBob * 2.5, 0);
      this.chaseShuttle.root.rotation.z = p.leanAngle * 1.35;
      this.chaseShuttle.root.rotation.x = p.pitchAngle * 0.9;
      this.chaseShuttle.coreRing.rotation.z += dt * (4 + boostGlow * 8);
      for (const f of this.chaseShuttle.thrusters) {
        const len = 0.7 + boostGlow * 0.95 + Math.sin(this.elapsedVisual * 50) * 0.2;
        f.scale.set(1, 1, len);
      }
      this.chaseShuttle.shieldDome.visible = p.shieldTimer > 0;
      this.chaseShuttle.shieldDome.rotation.y += dt * 2.4;
      const blinkHide = p.invulnTimer > 0 && Math.floor(this.elapsedVisual * 14) % 2 === 0;
      this.chaseShuttle.root.visible = !blinkHide;
    }

    // 8. 摄像机动态 FOV 拉升 + 滚转压弯
    const isPortrait = this.camera.aspect < 0.85;
    const baseFov = isPortrait ? 78 : 70;
    const speedFovKick = Math.max(0, (p.speed - 22) * 0.72) + (p.boosting ? 10.5 : 0);
    const targetFov = Math.min(95, baseFov + (this.reduceMotion ? speedFovKick * 0.3 : speedFovKick));
    if (Math.abs(targetFov - this.currentFov) > 0.05) {
      this.currentFov += (targetFov - this.currentFov) * Math.min(1, dt * 8.5);
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }

    if (this.cameraMode === 'fpv') {
      this.camera.position.set(p.x + shake.offsetX, 1.56 + p.y + shake.offsetY, 0.05 + shake.offsetZ);
      this.camera.rotation.order = 'YXZ';
      this.camera.rotation.set(
        -0.052 + p.pitchAngle * 0.72,
        -p.vx * 0.012,
        this.reduceMotion ? p.leanAngle * 0.3 : p.leanAngle * 0.88
      );
    } else {
      this.camera.position.set(
        p.x * 0.86 + shake.offsetX,
        3.6 + p.y * 0.65 + shake.offsetY,
        5.55 + (p.boosting ? 0.7 : 0) + shake.offsetZ
      );
      this.camera.lookAt(p.x * 0.75, 1.35 + p.y * 0.4, -18);
      this.camera.rotation.z += this.reduceMotion ? 0 : p.leanAngle * 0.34;
    }

    // 9. 更新量子放射速度线 Shader
    const speedLineStrength = this.reduceMotion
      ? 0
      : Math.max(0, Math.min(1, (p.speed - 24) / 16 + (p.boosting ? 0.48 : 0) + (p.feverActive ? 0.25 : 0)));
    this.speedLinesMat.uniforms.uTime.value = this.elapsedVisual;
    this.speedLinesMat.uniforms.uIntensity.value = speedLineStrength;
    this.speedLinesMat.uniforms.uColor.value.setHex(
      p.boosting ? 0x22d3ee : p.feverActive ? 0xf59e0b : 0x76b900
    );
    this.speedLinesMat.uniforms.uDangerFlash.value = this.dangerFlash;

    // 10. 推进电弧数据雨 / 悬浮光子火星 / 粒子爆发
    if (this.rainLines.visible) {
      const pos = this.rainGeo.attributes.position as THREE.BufferAttribute;
      const arr = pos.array as Float32Array;
      for (let i = 0; i < arr.length; i += 6) {
        arr[i] -= 1.6 * dt;
        arr[i + 1] -= 26 * dt;
        arr[i + 2] += p.speed * 1.18 * dt;
        if (arr[i + 1] < 0 || arr[i + 2] > 6) {
          arr[i] = p.x + (Math.random() - 0.5) * 32;
          arr[i + 1] = 10 + Math.random() * 10;
          arr[i + 2] = -Math.random() * 88;
        }
        arr[i + 3] = arr[i] - 0.14;
        arr[i + 4] = arr[i + 1] - 1.2;
        arr[i + 5] = arr[i + 2] + 1.2;
      }
      pos.needsUpdate = true;
    }

    if (this.ambientMotes.visible) {
      const pos = this.ambientMotesGeo.attributes.position as THREE.BufferAttribute;
      const arr = pos.array as Float32Array;
      const isInferno = this.currentLevelId === 'overheat';
      for (let i = 0; i < arr.length; i += 3) {
        arr[i] += Math.sin(this.elapsedVisual * 2.2 + i) * (isInferno ? 1.8 : 0.45) * dt;
        arr[i + 1] += (isInferno ? 1.4 : -0.2) * dt; // 熔炉火星向上升腾！
        arr[i + 2] += p.speed * 0.92 * dt;
        if (arr[i + 1] < 0.2 || arr[i + 1] > 13 || arr[i + 2] > 5) {
          arr[i] = p.x + (Math.random() - 0.5) * 26;
          arr[i + 1] = isInferno ? 0.5 + Math.random() * 3 : 3 + Math.random() * 8;
          arr[i + 2] = -Math.random() * 94;
        }
      }
      pos.needsUpdate = true;
    }

    this.particles.update(dt);

    if (this.reduceMotion) {
      this.renderer.render(this.scene, this.camera);
    } else {
      this.composer.render();
    }
  }

  private handleResize(): void {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.composer.setSize(width, height);
    this.bloomPass.resolution.set(width, height);
  }

  private disposeObject(obj: THREE.Object3D): void {
    obj.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        if (mesh.geometry && mesh.geometry.name !== 'shared') mesh.geometry.dispose();
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          if (m && m.name !== 'shared') m.dispose();
        }
      }
    });
  }

  public dispose(): void {
    this.disposed = true;
    this.resizeObserver.disconnect();
    this.particles.dispose();
    this.rainGeo.dispose();
    this.ambientMotesGeo.dispose();
    this.ambientMotesMat.dispose();
    this.visor.texture.dispose();
    this.composer.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
