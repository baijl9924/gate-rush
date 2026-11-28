import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import {
  CONFLICT_BOX,
  LANE_DEFS,
  SECURITY_UNCLE_ANIM_SEC,
} from '../config/constants';
import { LEVEL_CONFIGS } from '../config/levels';
import type { CanvasHitTarget } from './canvasRenderer';
import { GameFeelController, ParticleBurstSystem } from './gameFeel';
import {
  buildCampusCatMesh,
  buildSecurityUncleMesh,
  createEntityMeshBundle,
  type EntityMeshBundle,
} from './meshes3d';
import {
  createCongestionHazardShader,
  createGodRayShader,
  createRainRippleShader,
  createSkyDomeShader,
  createTidalLaneShader,
} from './shaders3d';
import {
  createAsphaltTexture,
  createBrickTexture,
  createBuildingFacadeTexture,
  createPlazaTexture,
  createSignTexture,
} from './textures3d';
import type { LaneId, LevelId, SimEntity, SimEvent, SimState } from '../sim/types';

export type CameraPreset = 'street' | 'diorama' | 'isometric' | 'tactical';

const SCALE = 0.1;

function simToWorldX(simX: number): number {
  return (simX - 400) * SCALE;
}

function simToWorldZ(simY: number): number {
  return (simY - 400) * SCALE;
}

interface CameraPresetConfig {
  pos: THREE.Vector3;
  target: THREE.Vector3;
  fov: number;
}

const CAMERA_PRESETS: Record<CameraPreset, CameraPresetConfig> = {
  /** 站在西南侧无遮挡高台的第一视角：直览斑马线、潮汐光轨、巍峨南门、保安亭与朝阳云海 */
  street: {
    pos: new THREE.Vector3(-12.5, 11.4, 30.5),
    target: new THREE.Vector3(2.5, 2.4, -7.5),
    fov: 50,
  },
  diorama: {
    pos: new THREE.Vector3(0, 62, 58),
    target: new THREE.Vector3(0, 0, -1),
    fov: 40,
  },
  isometric: {
    pos: new THREE.Vector3(46, 52, 48),
    target: new THREE.Vector3(0, 0, -1),
    fov: 38,
  },
  tactical: {
    pos: new THREE.Vector3(0, 82, 15),
    target: new THREE.Vector3(0, 0, 0),
    fov: 40,
  },
};

interface TrafficLampTriplet {
  red: THREE.MeshStandardMaterial;
  yellow: THREE.MeshStandardMaterial;
  green: THREE.MeshStandardMaterial;
}

/**
 * 基于 Three.js + UnrealBloomPass + 自定义 GLSL 着色器 + 第一视角手持指挥棒 + GameFeel 的 3D 沉浸渲染器。
 * 严格遵守模拟与渲染分离原则：syncAndRender(state) 只读 SimState，不修改任何模拟数据。
 */
export class ThreeSceneRenderer {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly composer: EffectComposer;
  private readonly bloomPass: UnrealBloomPass;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly raycaster = new THREE.Raycaster();

  public readonly feel = new GameFeelController();
  private readonly particles = new ParticleBurstSystem(160);

  private currentTheme: 'sunny' | 'rainy' | 'holiday' | null = null;
  private envGroup = new THREE.Group();
  private entityGroup = new THREE.Group();

  private readonly hemiLight: THREE.HemisphereLight;
  private readonly sunLight: THREE.DirectionalLight;
  private readonly rimLight: THREE.DirectionalLight;

  // 第一视角手持荧光交通指挥棒（挂在 camera 前景右下角，仅 street 现场视角显示）
  private readonly fpBatonPivot: THREE.Group;
  private readonly fpBatonGlowMat: THREE.MeshStandardMaterial;
  private batonSwingImpulse = 0;
  private batonSwingAngle = 0;

  // 动态材质与着色器句柄
  private skyDomeMat: THREE.ShaderMaterial | null = null;
  private godRayMats: THREE.ShaderMaterial[] = [];
  private ewLamps: TrafficLampTriplet[] = [];
  private nsLamps: TrafficLampTriplet[] = [];
  private gantries: THREE.Group[] = [];
  private ewStopBarMat!: THREE.MeshStandardMaterial;
  private nsStopBarMat!: THREE.MeshStandardMaterial;
  private nsStopBarMesh!: THREE.Mesh;

  private tidalShaderMat!: THREE.ShaderMaterial;
  private tidalActiveWeight = 0;
  private tidalCones: THREE.Mesh[] = [];
  private coneLift = 1;

  private congestionShaders = new Map<LaneId, { mat: THREE.ShaderMaterial; weight: number }>();
  private rainRippleMat: THREE.ShaderMaterial | null = null;
  private metroBeaconMat!: THREE.MeshStandardMaterial;
  private rainLines: THREE.LineSegments | null = null;
  private rainPositions: Float32Array | null = null;
  private ambientMotes: THREE.Points | null = null;
  private motePositions: Float32Array | null = null;
  private moteMode: 'dust' | 'leaves' = 'dust';

  private entityMeshes = new Map<string, EntityMeshBundle>();
  private catBundle: ReturnType<typeof buildCampusCatMesh> | null = null;
  private uncleBundle: ReturnType<typeof buildSecurityUncleMesh>;

  private activePresetName: CameraPreset = 'street';
  private transitionGoal: { pos: THREE.Vector3; target: THREE.Vector3 } | null = null;
  private appliedCameraOffset = new THREE.Vector3();
  private ambientMode = false;

  constructor(container: HTMLElement) {
    this.container = container;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.touchAction = 'none';
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();

    const preset = CAMERA_PRESETS.street;
    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    this.camera = new THREE.PerspectiveCamera(preset.fov, width / height, 0.35, 340);
    this.camera.position.copy(preset.pos);
    // 必须把 camera 加入 scene，挂在相机下的第一视角指挥棒才会被渲染
    this.scene.add(this.camera);

    // 构建第一视角手持荧光交通指挥棒
    const batonBuilt = this.buildFirstPersonBaton();
    this.fpBatonPivot = batonBuilt.pivot;
    this.fpBatonGlowMat = batonBuilt.glowMat;
    this.fpBatonPivot.visible = false;
    this.camera.add(this.fpBatonPivot);

    // 后处理辉光管线（仅点亮高亮度交通灯珠、潮汐光轨、刹车灯、指挥棒）
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.28, 0.42, 0.9);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.copy(preset.target);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.enablePan = false;
    this.controls.minDistance = 12;
    this.controls.maxDistance = 112;
    this.controls.minPolarAngle = 0.16;
    this.controls.maxPolarAngle = 1.46; // 允许低角度街景现场视角
    this.controls.autoRotateSpeed = 0.48;
    this.controls.addEventListener('start', () => {
      this.transitionGoal = null;
    });

    this.hemiLight = new THREE.HemisphereLight(0xfff7e6, 0x5c7f57, 0.94);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff0d0, 1.88);
    this.sunLight.position.set(42, 64, 34);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.width = 2048;
    this.sunLight.shadow.mapSize.height = 2048;
    this.sunLight.shadow.camera.near = 15;
    this.sunLight.shadow.camera.far = 170;
    const d = 48;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);

    this.rimLight = new THREE.DirectionalLight(0x93c5fd, 0.44);
    this.rimLight.position.set(-38, 28, -36);
    this.scene.add(this.rimLight);

    this.scene.add(this.envGroup);
    this.scene.add(this.entityGroup);
    this.scene.add(this.particles.mesh);

    this.uncleBundle = buildSecurityUncleMesh();
    this.uncleBundle.group.visible = false;
    this.scene.add(this.uncleBundle.group);

    this.resize();
  }

  private buildFirstPersonBaton(): {
    pivot: THREE.Group;
    glowMat: THREE.MeshStandardMaterial;
  } {
    const pivot = new THREE.Group();
    // 精准落在 1:1 及宽屏视锥右下前景内（half-width ≈ 0.96 @ z=-2.05），清晰可见且不遮挡路口核心
    pivot.position.set(0.78, -0.88, -2.05);
    pivot.rotation.set(0.28, -0.32, 0.28);

    // 黑色防滑握柄 + 金属护圈
    const handle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.052, 0.058, 0.36, 12),
      new THREE.MeshStandardMaterial({ color: 0x181c24, roughness: 0.75, metalness: 0.25 })
    );
    handle.position.y = 0.0;
    pivot.add(handle);

    const collar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.068, 0.068, 0.045, 12),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.28, metalness: 0.85 })
    );
    collar.position.y = 0.19;
    pivot.add(collar);

    // 发光荧光棒管体（颜色实时映射当前红绿灯相位，在 Bloom 下发出真实荧光）
    const glowMat = new THREE.MeshStandardMaterial({
      color: 0x16c47f,
      emissive: 0x16c47f,
      emissiveIntensity: 1.7,
      roughness: 0.22,
    });
    const wand = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.68, 12), glowMat);
    wand.position.y = 0.55;
    pivot.add(wand);

    // 顶部白光帽
    const cap = new THREE.Mesh(
      new THREE.SphereGeometry(0.046, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, emissive: 0xffffff, emissiveIntensity: 0.85 })
    );
    cap.position.y = 0.89;
    pivot.add(cap);

    return { pivot, glowMat };
  }

  public getDomElement(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  public setReduceMotion(reduce: boolean): void {
    this.feel.setReduceMotion(reduce);
    for (const entry of this.congestionShaders.values()) {
      entry.mat.uniforms.uReduceFlash.value = reduce ? 1.0 : 0.0;
    }
  }

  /**
   * 首页实时 3D 预览：以低空临场视角缓缓巡航大学南门早高峰现场。
   */
  public setAmbientPreviewMode(enabled: boolean): void {
    if (this.ambientMode === enabled) return;
    this.ambientMode = enabled;
    this.controls.autoRotate = enabled && !this.feel.reduceMotion;
    this.controls.enableZoom = !enabled;
    this.controls.enableRotate = !enabled;
    if (enabled) {
      this.activePresetName = 'street';
      this.applyResponsiveFov();
      this.transitionGoal = {
        pos: new THREE.Vector3(-17, 13.5, 32),
        target: new THREE.Vector3(4, 3.0, -9),
      };
    } else {
      this.setCameraPreset(this.activePresetName);
    }
  }

  public setCameraPreset(presetName: CameraPreset): void {
    this.activePresetName = presetName;
    const preset = CAMERA_PRESETS[presetName];
    this.applyResponsiveFov();
    this.transitionGoal = {
      pos: preset.pos.clone(),
      target: preset.target.clone(),
    };
  }

  private applyResponsiveFov(): void {
    const baseFov = CAMERA_PRESETS[this.activePresetName].fov;
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    const aspect = w / h;
    const maxBoost = this.activePresetName === 'street' ? 16 : 22;
    const portraitBoost = aspect < 0.95 ? Math.min(maxBoost, (0.95 - aspect) * 38) : 0;
    this.camera.fov = baseFov + portraitBoost;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  public resize(): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.applyResponsiveFov();
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.bloomPass.resolution.set(w, h);
  }

  public handleSimEvents(events: readonly SimEvent[], state: Readonly<SimState>): void {
    if (this.ambientMode) return;
    for (const ev of events) {
      switch (ev.type) {
        case 'SIGNAL_SWITCH':
          this.batonSwingImpulse = 1.0;
          this.feel.triggerTier('small', 'gantry');
          this.particles.emit(-15.5, 6.2, -15.5, [0x16c47f, 0xf5b700], 5, 5.5);
          break;
        case 'TIDAL_OPEN':
          this.batonSwingImpulse = 1.35;
          this.feel.triggerTier('medium', 'tidal');
          this.particles.emit(8.8, 1.0, 14.5, [0x16c47f, 0x34d399, 0xa7f3d0], 18, 9.5);
          this.particles.emit(8.8, 1.0, -14.0, [0x16c47f, 0x34d399], 10, 8.0);
          break;
        case 'BUS_PRIORITY': {
          this.batonSwingImpulse = 1.45;
          this.feel.triggerTier('medium', 'bus');
          const bus = state.entities.find((e) => e.kind === 'bus' && e.priorityGranted);
          const bx = bus ? simToWorldX(bus.pos) : 0;
          const bz = bus ? simToWorldZ(LANE_DEFS[bus.lane].fixedCoord) : 4.2;
          this.particles.emit(bx, 2.2, bz, [0xf5b700, 0x16c47f, 0xfef08a], 20, 10.5);
          break;
        }
        case 'BUS_PASSED_ONTIME':
          this.feel.triggerTier('small');
          this.particles.emit(0, 2.5, 0, [0x16c47f, 0xfef08a], 10, 8.5);
          break;
        case 'CAT_SHOOED': {
          this.batonSwingImpulse = 1.2;
          this.feel.triggerTier('medium', 'cat');
          const cx = state.cat ? simToWorldX(state.cat.x) : 0;
          const cz = state.cat ? simToWorldZ(state.cat.y) : 0;
          this.particles.emit(cx, 1.2, cz, [0xfb923c, 0xffedd5, 0xf5b700], 16, 9.0);
          break;
        }
        case 'DEADLOCK_CLEARED':
          this.batonSwingImpulse = 1.6;
          this.feel.triggerTier('large', 'uncle');
          this.particles.emit(0, 1.6, 0, [0xe5484d, 0xf5b700, 0xffffff], 30, 13.0);
          break;
        case 'GAME_FINISHED':
          this.feel.triggerTier('large');
          break;
      }
    }
  }

  public pickAtClientPos(
    clientX: number,
    clientY: number,
    state: Readonly<SimState>
  ): CanvasHitTarget {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);

    if (this.catBundle && state.cat && state.cat.phase !== 'fleeing') {
      const catHits = this.raycaster.intersectObject(this.catBundle.group, true);
      if (catHits.length > 0) return { type: 'cat' };
    }

    const busObjects: THREE.Object3D[] = [];
    for (const e of state.entities) {
      if (e.kind !== 'bus' || e.priorityGranted || e.hasPassedStopLine) continue;
      const bundle = this.entityMeshes.get(e.id);
      if (bundle) busObjects.push(bundle.group);
    }
    if (busObjects.length > 0) {
      const busHits = this.raycaster.intersectObjects(busObjects, true);
      if (busHits.length > 0) {
        const entityId = busHits[0].object.userData.entityId as string | undefined;
        if (entityId) return { type: 'bus', entityId };
      }
    }

    const envHits = this.raycaster.intersectObject(this.envGroup, true);
    for (const hit of envHits) {
      if (hit.object.userData.hitType === 'traffic_pole') {
        return { type: 'traffic_pole' };
      }
    }

    const tapX = clientX - rect.left;
    const tapY = clientY - rect.top;

    if (state.cat && state.cat.phase !== 'fleeing') {
      const p = new THREE.Vector3(simToWorldX(state.cat.x), 1.0, simToWorldZ(state.cat.y));
      p.project(this.camera);
      const sx = ((p.x + 1) / 2) * rect.width;
      const sy = ((1 - p.y) / 2) * rect.height;
      if (Math.hypot(tapX - sx, tapY - sy) <= 48) return { type: 'cat' };
    }

    for (const e of state.entities) {
      if (e.kind !== 'bus' || e.priorityGranted || e.hasPassedStopLine) continue;
      const fixed = LANE_DEFS[e.lane].fixedCoord;
      const p = new THREE.Vector3(simToWorldX(e.pos), 1.5, simToWorldZ(fixed));
      p.project(this.camera);
      const sx = ((p.x + 1) / 2) * rect.width;
      const sy = ((1 - p.y) / 2) * rect.height;
      if (Math.hypot(tapX - sx, tapY - sy) <= 54) return { type: 'bus', entityId: e.id };
    }

    return null;
  }

  private ensureThemeEnvironment(levelId: LevelId): void {
    const level = LEVEL_CONFIGS[levelId];
    if (this.currentTheme === level.theme) return;
    this.currentTheme = level.theme;

    this.disposeGroup(this.envGroup);
    this.scene.remove(this.envGroup);
    this.envGroup = new THREE.Group();
    this.scene.add(this.envGroup);
    this.ewLamps = [];
    this.nsLamps = [];
    this.gantries = [];
    this.tidalCones = [];
    this.godRayMats = [];
    this.skyDomeMat = null;
    this.congestionShaders.clear();
    this.rainRippleMat = null;

    if (this.rainLines) {
      this.scene.remove(this.rainLines);
      this.rainLines.geometry.dispose();
      (this.rainLines.material as THREE.Material).dispose();
      this.rainLines = null;
      this.rainPositions = null;
    }
    if (this.ambientMotes) {
      this.scene.remove(this.ambientMotes);
      this.ambientMotes.geometry.dispose();
      (this.ambientMotes.material as THREE.Material).dispose();
      this.ambientMotes = null;
      this.motePositions = null;
    }

    const isRainy = level.theme === 'rainy';
    const isHoliday = level.theme === 'holiday';

    // 渐变天空穹顶 + 流云 + 晨曦太阳圆盘光晕
    const skyTop = isRainy ? 0x475569 : isHoliday ? 0xc26d3a : 0x4e93d4;
    const skyHorizon = isRainy ? 0x94a3b8 : isHoliday ? 0xf8d9b2 : 0xf7e7c8;
    const sunHex = isRainy ? 0xcbd5e1 : isHoliday ? 0xffb347 : 0xfff0b5;
    const sunDir = isHoliday
      ? new THREE.Vector3(-0.48, 0.24, -0.84).normalize()
      : new THREE.Vector3(0.42, 0.28, -0.86).normalize();

    this.skyDomeMat = createSkyDomeShader(skyTop, skyHorizon, sunHex, sunDir);
    this.skyDomeMat.uniforms.uSunStrength.value = isRainy ? 0.14 : 0.52;
    const skyDome = new THREE.Mesh(new THREE.SphereGeometry(240, 28, 18), this.skyDomeMat);
    this.envGroup.add(skyDome);

    if (isRainy) {
      this.scene.fog = new THREE.FogExp2(0x8fa0b5, 0.0062);
      this.hemiLight.color.setHex(0xcbd5e1);
      this.hemiLight.groundColor.setHex(0x334155);
      this.hemiLight.intensity = 0.92;
      this.sunLight.color.setHex(0xe2e8f0);
      this.sunLight.intensity = 1.12;
      this.sunLight.position.set(28, 60, 26);
    } else if (isHoliday) {
      this.scene.fog = new THREE.FogExp2(0xf6dfbf, 0.0044);
      this.hemiLight.color.setHex(0xffe6c0);
      this.hemiLight.groundColor.setHex(0x7c5c38);
      this.hemiLight.intensity = 0.96;
      this.sunLight.color.setHex(0xffc070);
      this.sunLight.intensity = 2.0;
      this.sunLight.position.set(-44, 42, -32);
    } else {
      this.scene.fog = new THREE.FogExp2(0xf3e5cc, 0.0038);
      this.hemiLight.color.setHex(0xfff7e6);
      this.hemiLight.groundColor.setHex(0x527a52);
      this.hemiLight.intensity = 0.96;
      this.sunLight.color.setHex(0xffefc2);
      this.sunLight.intensity = 1.92;
      this.sunLight.position.set(42, 56, -24);
    }

    const outerGrassColor = isRainy ? 0x4b6e5c : isHoliday ? 0x859c52 : 0x6ba163;
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(310, 310),
      new THREE.MeshStandardMaterial({ color: outerGrassColor, roughness: 0.95 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.08;
    ground.receiveShadow = true;
    this.envGroup.add(ground);

    const plazaTex = createPlazaTexture(level.theme);
    const plazaMat = new THREE.MeshStandardMaterial({
      map: plazaTex,
      roughness: isRainy ? 0.4 : 0.85,
    });
    const northPlaza = new THREE.Mesh(new THREE.BoxGeometry(27, 0.12, 28), plazaMat);
    northPlaza.position.set(0, -0.02, -26);
    northPlaza.receiveShadow = true;
    this.envGroup.add(northPlaza);

    const southPlaza = new THREE.Mesh(new THREE.BoxGeometry(27, 0.12, 28), plazaMat);
    southPlaza.position.set(0, -0.02, 26);
    southPlaza.receiveShadow = true;
    this.envGroup.add(southPlaza);

    const sidewalkMat = new THREE.MeshStandardMaterial({
      color: isRainy ? 0xaab7c4 : 0xe5d8c0,
      roughness: isRainy ? 0.45 : 0.85,
    });
    for (const [sx, sz, sw, sd] of [
      [-26.5, -13.2, 27, 2.2],
      [26.5, -13.2, 27, 2.2],
      [-26.5, 13.2, 27, 2.2],
      [26.5, 13.2, 27, 2.2],
    ]) {
      const curb = new THREE.Mesh(new THREE.BoxGeometry(sw, 0.24, sd), sidewalkMat);
      curb.position.set(sx, 0.12, sz);
      curb.receiveShadow = true;
      curb.castShadow = true;
      this.envGroup.add(curb);
    }

    const asphaltTex = createAsphaltTexture(isRainy);
    const roadMat = new THREE.MeshStandardMaterial({
      map: asphaltTex,
      roughness: isRainy ? 0.2 : 0.84,
      metalness: isRainy ? 0.3 : 0.04,
    });

    const ewRoad = new THREE.Mesh(new THREE.PlaneGeometry(180, 24), roadMat);
    ewRoad.rotation.x = -Math.PI / 2;
    ewRoad.position.set(0, 0.02, 0);
    ewRoad.receiveShadow = true;
    this.envGroup.add(ewRoad);

    if (isRainy) {
      this.rainRippleMat = createRainRippleShader();
      const rippleLayer = new THREE.Mesh(new THREE.PlaneGeometry(96, 23.5), this.rainRippleMat);
      rippleLayer.rotation.x = -Math.PI / 2;
      rippleLayer.position.set(0, 0.036, 0);
      this.envGroup.add(rippleLayer);
    }

    const nsCorridor = new THREE.Mesh(
      new THREE.PlaneGeometry(22.4, 72),
      new THREE.MeshStandardMaterial({
        color: isRainy ? 0x475569 : 0x64748b,
        roughness: isRainy ? 0.28 : 0.88,
        metalness: isRainy ? 0.22 : 0.02,
      })
    );
    nsCorridor.rotation.x = -Math.PI / 2;
    nsCorridor.position.set(0.4, 0.01, 4);
    nsCorridor.receiveShadow = true;
    this.envGroup.add(nsCorridor);

    this.buildRoadMarkings(level.reversePedestrianFlow);
    this.buildCongestionOverlays(level.reversePedestrianFlow);
    this.buildCampusSouthGate(isRainy);
    this.buildBackgroundBuildings(isRainy);
    this.buildSecurityBooth();
    this.buildTransitPlazas();
    this.buildTreesAndLamps(level.theme);
    this.buildTrafficGantry(-15.5, -15.5, 0);
    this.buildTrafficGantry(15.5, 15.5, Math.PI);

    // 体积丁达尔晨曦光柱 & 飘浮微粒/落叶/雨幕
    if (isRainy) {
      this.buildRainSystem();
    } else {
      this.buildGodRays(isHoliday);
      this.buildAtmosphericMotes(isHoliday ? 'leaves' : 'dust');
    }
  }

  private buildGodRays(isHoliday: boolean): void {
    const colorHex = isHoliday ? 0xffc87c : 0xfff3c4;
    const opacity = isHoliday ? 0.12 : 0.1;
    const configs: Array<[number, number, number, number, number]> = [
      [-10, 14, -22, 16, 36],
      [4, 15, -18, 18, 38],
      [16, 13, -10, 14, 34],
      [-2, 12, 4, 16, 34],
    ];
    for (const [rx, ry, rz, rw, rh] of configs) {
      const mat = createGodRayShader(colorHex, opacity);
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(rw, rh), mat);
      plane.position.set(rx, ry, rz);
      plane.rotation.set(0.28, -0.32, isHoliday ? -0.34 : 0.34);
      plane.renderOrder = 8;
      this.envGroup.add(plane);
      this.godRayMats.push(mat);
    }
  }

  private buildAtmosphericMotes(mode: 'dust' | 'leaves'): void {
    this.moteMode = mode;
    const count = 110;
    const positions = new Float32Array(count * 3);
    let seed = mode === 'leaves' ? 8888 : 5555;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (rand() - 0.5) * 76;
      positions[i * 3 + 1] = 1 + rand() * 19;
      positions[i * 3 + 2] = (rand() - 0.5) * 76;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: mode === 'leaves' ? 0xf59e0b : 0xfff8dc,
      size: mode === 'leaves' ? 0.58 : 0.32,
      transparent: true,
      opacity: mode === 'leaves' ? 0.85 : 0.65,
      depthWrite: false,
    });
    this.ambientMotes = new THREE.Points(geo, mat);
    this.motePositions = positions;
    this.scene.add(this.ambientMotes);
  }

  private buildRoadMarkings(reversePed: boolean): void {
    const whiteMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
    const yellowMat = new THREE.MeshBasicMaterial({ color: 0xf5b700 });

    for (const segX of [-30, 30]) {
      for (const dz of [-0.3, 0.3]) {
        const line = new THREE.Mesh(new THREE.PlaneGeometry(33, 0.22), yellowMat);
        line.rotation.x = -Math.PI / 2;
        line.position.set(segX, 0.04, dz);
        this.envGroup.add(line);
      }
    }

    for (const z of [-6.6, 6.6]) {
      for (let x = -46; x <= 46; x += 4.2) {
        if (Math.abs(x) < 14.5) continue;
        const dash = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 0.18), whiteMat);
        dash.rotation.x = -Math.PI / 2;
        dash.position.set(x, 0.04, z);
        this.envGroup.add(dash);
      }
    }

    for (let z = -10.4; z <= 10.6; z += 2.1) {
      const stripe = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 1.05), whiteMat);
      stripe.rotation.x = -Math.PI / 2;
      stripe.position.set(-5.5, 0.045, z);
      this.envGroup.add(stripe);
    }

    const boxSize = (CONFLICT_BOX.maxX - CONFLICT_BOX.minX) * SCALE - 0.6;
    const gridMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.32,
    });
    for (const offset of [-boxSize / 2, boxSize / 2]) {
      const hBar = new THREE.Mesh(new THREE.PlaneGeometry(boxSize, 0.22), gridMat);
      hBar.rotation.x = -Math.PI / 2;
      hBar.position.set(0, 0.04, offset);
      this.envGroup.add(hBar);

      const vBar = new THREE.Mesh(new THREE.PlaneGeometry(0.22, boxSize), gridMat);
      vBar.rotation.x = -Math.PI / 2;
      vBar.position.set(offset, 0.04, 0);
      this.envGroup.add(vBar);
    }

    const ebikeStrip = new THREE.Mesh(
      new THREE.PlaneGeometry(4.8, 66),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.14 })
    );
    ebikeStrip.rotation.x = -Math.PI / 2;
    ebikeStrip.position.set(3.0, 0.03, 5);
    this.envGroup.add(ebikeStrip);

    this.tidalShaderMat = createTidalLaneShader();
    this.tidalShaderMat.uniforms.uDir.value = reversePed ? 1.0 : -1.0;
    const tidalDeck = new THREE.Mesh(new THREE.PlaneGeometry(4.8, 66), this.tidalShaderMat);
    tidalDeck.rotation.x = -Math.PI / 2;
    tidalDeck.position.set(8.8, 0.05, 5);
    this.envGroup.add(tidalDeck);

    const coneGeo = new THREE.ConeGeometry(0.42, 1.1, 8);
    const coneMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.45 });
    for (const cz of [14.8, -14.2]) {
      for (const cx of [7.3, 8.8, 10.3]) {
        const cone = new THREE.Mesh(coneGeo, coneMat);
        cone.position.set(cx, 0.55, cz);
        cone.castShadow = true;
        this.envGroup.add(cone);
        this.tidalCones.push(cone);
      }
    }

    this.ewStopBarMat = new THREE.MeshStandardMaterial({
      color: 0x16c47f,
      emissive: 0x16c47f,
      emissiveIntensity: 1.5,
    });
    this.nsStopBarMat = new THREE.MeshStandardMaterial({
      color: 0xe5484d,
      emissive: 0xe5484d,
      emissiveIntensity: 1.5,
    });

    const ebStop = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.1, 11.4), this.ewStopBarMat);
    ebStop.position.set(-13.4, 0.06, 6.0);
    this.envGroup.add(ebStop);

    const wbStop = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.1, 11.4), this.ewStopBarMat);
    wbStop.position.set(13.4, 0.06, -6.0);
    this.envGroup.add(wbStop);

    this.nsStopBarMesh = new THREE.Mesh(new THREE.BoxGeometry(21.4, 0.1, 0.55), this.nsStopBarMat);
    this.nsStopBarMesh.position.set(0.4, 0.06, reversePed ? -13.9 : 13.9);
    this.envGroup.add(this.nsStopBarMesh);
  }

  private buildCongestionOverlays(reversePed: boolean): void {
    const lanes: LaneId[] = [
      'EW_WB_DELIVERY',
      'EW_WB_CAR',
      'EW_EB_CAR',
      'EW_EB_DELIVERY',
      'NS_PED',
      'NS_EBIKE',
      'NS_TIDAL',
    ];

    for (const laneId of lanes) {
      const def = LANE_DEFS[laneId];
      const mat = createCongestionHazardShader();
      mat.uniforms.uReduceFlash.value = this.feel.reduceMotion ? 1.0 : 0.0;

      let mesh: THREE.Mesh;
      if (def.axis === 'EW') {
        mesh = new THREE.Mesh(new THREE.PlaneGeometry(26, def.width * SCALE), mat);
        mesh.rotation.x = -Math.PI / 2;
        const cx = def.defaultDir === 1 ? -26.8 : 26.8;
        mesh.position.set(cx, 0.06, simToWorldZ(def.fixedCoord));
      } else {
        const d = reversePed ? 10.5 : 24;
        mesh = new THREE.Mesh(new THREE.PlaneGeometry(def.width * SCALE, d), mat);
        mesh.rotation.x = -Math.PI / 2;
        const cz = reversePed ? -19.2 : 26.2;
        mesh.position.set(simToWorldX(def.fixedCoord), 0.06, cz);
      }
      this.envGroup.add(mesh);
      this.congestionShaders.set(laneId, { mat, weight: 0 });
    }
  }

  private buildCampusSouthGate(isRainy: boolean): void {
    const brickTex = createBrickTexture(isRainy);
    const brickMat = new THREE.MeshStandardMaterial({ map: brickTex, roughness: 0.78 });
    const stoneMat = new THREE.MeshStandardMaterial({
      color: isRainy ? 0xd5dce3 : 0xf4ece0,
      roughness: 0.65,
    });
    const roofTileMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.55,
      metalness: 0.25,
    });

    const gateZ = -24.5;
    const gateGroup = new THREE.Group();

    for (const px of [-13.2, 13.8]) {
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.4, 4.2), stoneMat);
      plinth.position.set(px, 0.7, gateZ);
      plinth.castShadow = true;
      plinth.receiveShadow = true;
      gateGroup.add(plinth);

      const tower = new THREE.Mesh(new THREE.BoxGeometry(3.4, 6.6, 3.4), brickMat);
      tower.position.set(px, 4.7, gateZ);
      tower.castShadow = true;
      tower.receiveShadow = true;
      gateGroup.add(tower);

      const cap = new THREE.Mesh(new THREE.BoxGeometry(4.3, 0.7, 4.3), stoneMat);
      cap.position.set(px, 8.3, gateZ);
      cap.castShadow = true;
      gateGroup.add(cap);
    }

    const lintel = new THREE.Mesh(new THREE.BoxGeometry(31.2, 2.0, 3.1), brickMat);
    lintel.position.set(0.3, 7.6, gateZ);
    lintel.castShadow = true;
    gateGroup.add(lintel);

    const roofLower = new THREE.Mesh(new THREE.BoxGeometry(33.2, 0.65, 3.8), roofTileMat);
    roofLower.position.set(0.3, 8.95, gateZ);
    roofLower.castShadow = true;
    gateGroup.add(roofLower);

    const roofUpper = new THREE.Mesh(new THREE.BoxGeometry(28.0, 0.85, 2.5), roofTileMat);
    roofUpper.position.set(0.3, 9.7, gateZ);
    roofUpper.castShadow = true;
    gateGroup.add(roofUpper);

    const plaqueTex = createSignTexture('南   门', {
      bg: '#881337',
      fg: '#FEF3C7',
      border: '#F59E0B',
      subtext: '大学南门交通枢纽',
      width: 512,
      height: 170,
      fontSize: 70,
    });
    const plaque = new THREE.Mesh(
      new THREE.BoxGeometry(10.0, 2.8, 0.45),
      [
        stoneMat,
        stoneMat,
        stoneMat,
        stoneMat,
        new THREE.MeshStandardMaterial({ map: plaqueTex, roughness: 0.38 }),
        new THREE.MeshStandardMaterial({ map: plaqueTex, roughness: 0.38 }),
      ]
    );
    plaque.position.set(0.3, 7.25, gateZ + 2.25);
    plaque.castShadow = true;
    gateGroup.add(plaque);

    const ironMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.5,
      metalness: 0.6,
    });
    for (const [wx, ww] of [
      [-28.5, 26],
      [29.5, 26],
    ]) {
      const lowWall = new THREE.Mesh(new THREE.BoxGeometry(ww, 1.35, 0.9), brickMat);
      lowWall.position.set(wx, 0.68, gateZ);
      lowWall.castShadow = true;
      lowWall.receiveShadow = true;
      gateGroup.add(lowWall);

      const railTop = new THREE.Mesh(new THREE.BoxGeometry(ww, 0.16, 0.25), ironMat);
      railTop.position.set(wx, 2.65, gateZ);
      gateGroup.add(railTop);
    }

    this.envGroup.add(gateGroup);
  }

  private buildBackgroundBuildings(isRainy: boolean): void {
    const facadeTex = createBuildingFacadeTexture(isRainy);
    const facadeMat = new THREE.MeshStandardMaterial({ map: facadeTex, roughness: 0.65 });
    const roofMat = new THREE.MeshStandardMaterial({
      color: isRainy ? 0x475569 : 0x64748b,
      roughness: 0.8,
    });

    // 校内教学楼群与远景图书馆，让第一视角抬头拥有丰富校园天际线层次
    for (const [bx, bz, bw, bh, bd] of [
      [-28, -42, 22, 15, 12],
      [29, -43, 24, 17, 12],
      [0, -64, 30, 21, 14],
    ]) {
      const bldg = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), facadeMat);
      bldg.position.set(bx, bh / 2, bz);
      bldg.castShadow = true;
      bldg.receiveShadow = true;
      this.envGroup.add(bldg);

      const parapet = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.8, 0.7, bd + 0.8), roofMat);
      parapet.position.set(bx, bh + 0.35, bz);
      this.envGroup.add(parapet);
    }
  }

  private buildSecurityBooth(): void {
    const bx = 20.6;
    const bz = -20.5;
    const group = new THREE.Group();

    const base = new THREE.Mesh(
      new THREE.BoxGeometry(5.6, 1.5, 4.6),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.6 })
    );
    base.position.set(bx, 0.75, bz);
    base.castShadow = true;
    base.receiveShadow = true;
    group.add(base);

    const glassBand = new THREE.Mesh(
      new THREE.BoxGeometry(5.2, 1.5, 4.2),
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 0.3,
        roughness: 0.15,
        metalness: 0.6,
      })
    );
    glassBand.position.set(bx, 2.25, bz);
    group.add(glassBand);

    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(6.6, 0.8, 5.6),
      new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.5 })
    );
    roof.position.set(bx, 3.35, bz);
    roof.castShadow = true;
    group.add(roof);

    const signTex = createSignTexture('保安亭', {
      bg: '#1E3A8A',
      fg: '#FFFFFF',
      border: '#60A5FA',
      width: 256,
      height: 84,
      fontSize: 40,
    });
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(4.4, 1.3),
      new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.4 })
    );
    sign.position.set(bx, 3.38, bz + 2.84);
    group.add(sign);

    this.envGroup.add(group);
  }

  private buildTransitPlazas(): void {
    const steelMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.4,
      metalness: 0.6,
    });

    const busX = -25.5;
    const busZ = 24.5;
    const busPad = new THREE.Mesh(
      new THREE.BoxGeometry(15.5, 0.22, 7.2),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.8 })
    );
    busPad.position.set(busX, 0.11, busZ);
    busPad.receiveShadow = true;
    this.envGroup.add(busPad);

    for (const px of [-6.2, 6.2]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 3.4, 8), steelMat);
      post.position.set(busX + px, 1.8, busZ + 1.8);
      post.castShadow = true;
      this.envGroup.add(post);
    }

    const canopy = new THREE.Mesh(
      new THREE.BoxGeometry(14.2, 0.25, 4.4),
      new THREE.MeshStandardMaterial({
        color: 0x0284c7,
        roughness: 0.25,
        metalness: 0.3,
        transparent: true,
        opacity: 0.88,
      })
    );
    canopy.position.set(busX, 3.55, busZ + 0.8);
    canopy.castShadow = true;
    this.envGroup.add(canopy);

    const bench = new THREE.Mesh(
      new THREE.BoxGeometry(8.5, 0.45, 0.9),
      new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.7 })
    );
    bench.position.set(busX, 0.55, busZ + 1.3);
    bench.castShadow = true;
    this.envGroup.add(bench);

    const busSignTex = createSignTexture('南门公交站', {
      bg: '#0369A1',
      fg: '#FFFFFF',
      subtext: '早高峰接驳线',
      width: 384,
      height: 120,
      fontSize: 48,
    });
    const busSign = new THREE.Mesh(
      new THREE.BoxGeometry(6.8, 1.9, 0.28),
      new THREE.MeshStandardMaterial({ map: busSignTex, roughness: 0.4 })
    );
    busSign.position.set(busX, 4.55, busZ + 2.4);
    this.envGroup.add(busSign);

    const subX = 25.5;
    const subZ = 24.5;
    const subPad = new THREE.Mesh(
      new THREE.BoxGeometry(16.2, 0.24, 8.2),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.8 })
    );
    subPad.position.set(subX, 0.12, subZ);
    subPad.receiveShadow = true;
    this.envGroup.add(subPad);

    const subRoof = new THREE.Mesh(
      new THREE.BoxGeometry(13.8, 0.38, 6.2),
      new THREE.MeshStandardMaterial({ color: 0x059669, roughness: 0.28, metalness: 0.35 })
    );
    subRoof.position.set(subX, 3.85, subZ);
    subRoof.castShadow = true;
    this.envGroup.add(subRoof);

    const subGlassWall = new THREE.Mesh(
      new THREE.BoxGeometry(12.8, 3.4, 5.2),
      new THREE.MeshStandardMaterial({
        color: 0xa7f3d0,
        transparent: true,
        opacity: 0.42,
        roughness: 0.15,
        metalness: 0.5,
      })
    );
    subGlassWall.position.set(subX, 1.95, subZ);
    this.envGroup.add(subGlassWall);

    const stairwell = new THREE.Mesh(
      new THREE.BoxGeometry(8.5, 0.1, 3.4),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.9 })
    );
    stairwell.position.set(subX + 1.2, 0.25, subZ);
    this.envGroup.add(stairwell);

    const pylon = new THREE.Mesh(new THREE.BoxGeometry(1.1, 6.4, 1.1), steelMat);
    pylon.position.set(subX - 7.0, 3.2, subZ - 2.2);
    pylon.castShadow = true;
    this.envGroup.add(pylon);

    this.metroBeaconMat = new THREE.MeshStandardMaterial({
      color: 0x16c47f,
      emissive: 0x16c47f,
      emissiveIntensity: 1.3,
    });
    const beacon = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.4, 1.4), this.metroBeaconMat);
    beacon.position.set(subX - 7.0, 6.7, subZ - 2.2);
    this.envGroup.add(beacon);

    const subSignTex = createSignTexture('地铁南门站 B口', {
      bg: '#047857',
      fg: '#FFFFFF',
      subtext: '大客流出站口',
      width: 420,
      height: 120,
      fontSize: 44,
    });
    const subSign = new THREE.Mesh(
      new THREE.BoxGeometry(7.8, 1.9, 0.3),
      new THREE.MeshStandardMaterial({ map: subSignTex, roughness: 0.4 })
    );
    subSign.position.set(subX, 4.9, subZ + 2.9);
    this.envGroup.add(subSign);
  }

  private buildTreesAndLamps(theme: 'sunny' | 'rainy' | 'holiday'): void {
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.9 });
    const leafColors =
      theme === 'rainy'
        ? [0x2d5a47, 0x3b725a]
        : theme === 'holiday'
          ? [0xd97706, 0xf59e0b]
          : [0x2d6a4f, 0x40916c];

    const treePositions: Array<[number, number, number]> = [
      [-33, -18, 1.15],
      [-23, -17, 0.95],
      [-36, -30, 1.25],
      [-18, -32, 1.05],
      [29, -17, 1.05],
      [35, -29, 1.2],
      [19, -33, 1.0],
      [-35, 19, 1.0],
      [-16, 33, 0.95],
      [-34, 34, 1.15],
      [17, 34, 0.95],
      [36, 18, 1.05],
      [35, 34, 1.15],
    ];

    for (let i = 0; i < treePositions.length; i++) {
      const [tx, tz, s] = treePositions[i];
      const tree = new THREE.Group();
      const trunk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.28 * s, 0.42 * s, 2.2 * s, 7),
        trunkMat
      );
      trunk.position.y = 1.1 * s;
      trunk.castShadow = true;
      tree.add(trunk);

      const foliageMat = new THREE.MeshStandardMaterial({
        color: leafColors[i % leafColors.length],
        roughness: 0.78,
        flatShading: true,
      });
      const crownLower = new THREE.Mesh(new THREE.DodecahedronGeometry(2.1 * s, 0), foliageMat);
      crownLower.position.y = 3.1 * s;
      crownLower.castShadow = true;
      crownLower.receiveShadow = true;
      tree.add(crownLower);

      const crownTop = new THREE.Mesh(new THREE.DodecahedronGeometry(1.45 * s, 0), foliageMat);
      crownTop.position.set(0.2 * s, 4.7 * s, -0.15 * s);
      crownTop.castShadow = true;
      tree.add(crownTop);

      tree.position.set(tx, 0, tz);
      this.envGroup.add(tree);
    }

    const poleMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.45,
      metalness: 0.65,
    });
    const lampMat = new THREE.MeshStandardMaterial({
      color: 0xfef3c7,
      emissive: 0xfde047,
      emissiveIntensity: theme === 'sunny' ? 0.45 : 1.55,
    });
    for (const [lx, lz, dirZ] of [
      [-26, -13.3, 1],
      [26, -13.3, 1],
      [-26, 13.3, -1],
      [26, 13.3, -1],
    ]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 6.2, 8), poleMat);
      pole.position.set(lx, 3.1, lz);
      pole.castShadow = true;
      this.envGroup.add(pole);

      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 2.0), poleMat);
      arm.position.set(lx, 6.1, lz + dirZ * 0.9);
      this.envGroup.add(arm);

      const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.22, 0.8), lampMat);
      bulb.position.set(lx, 5.95, lz + dirZ * 1.75);
      this.envGroup.add(bulb);
    }
  }

  private buildTrafficGantry(x: number, z: number, rotY: number): void {
    const group = new THREE.Group();
    group.position.set(x, 0, z);
    group.rotation.y = rotY;

    const poleMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.35,
      metalness: 0.7,
    });

    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.36, 7.2, 10), poleMat);
    mast.position.set(0, 3.6, 0);
    mast.castShadow = true;
    group.add(mast);

    const armX = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.28, 0.28), poleMat);
    armX.position.set(2.1, 6.6, 0);
    armX.castShadow = true;
    group.add(armX);

    const armZ = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 4.2), poleMat);
    armZ.position.set(0, 6.1, 2.1);
    armZ.castShadow = true;
    group.add(armZ);

    const ewTriplet = this.buildSignalBox(poleMat);
    ewTriplet.box.position.set(0, 6.1, 3.9);
    group.add(ewTriplet.box);
    this.ewLamps.push(ewTriplet.triplet);

    const nsTriplet = this.buildSignalBox(poleMat);
    nsTriplet.box.position.set(3.9, 6.6, 0);
    nsTriplet.box.rotation.y = Math.PI / 2;
    group.add(nsTriplet.box);
    this.nsLamps.push(nsTriplet.triplet);

    const hitBox = new THREE.Mesh(
      new THREE.CylinderGeometry(2.8, 2.8, 7.6, 8),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    hitBox.position.set(1.2, 3.8, 1.2);
    group.add(hitBox);

    group.traverse((obj) => {
      obj.userData.hitType = 'traffic_pole';
    });

    this.gantries.push(group);
    this.envGroup.add(group);
  }

  private buildSignalBox(poleMat: THREE.Material): {
    box: THREE.Group;
    triplet: TrafficLampTriplet;
  } {
    const box = new THREE.Group();
    const housing = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.75, 0.95), poleMat);
    housing.castShadow = true;
    box.add(housing);

    const red = new THREE.MeshStandardMaterial({
      color: 0x450a0a,
      emissive: 0xe5484d,
      emissiveIntensity: 0.1,
    });
    const yellow = new THREE.MeshStandardMaterial({
      color: 0x422006,
      emissive: 0xf5b700,
      emissiveIntensity: 0.1,
    });
    const green = new THREE.MeshStandardMaterial({
      color: 0x052e16,
      emissive: 0x16c47f,
      emissiveIntensity: 0.1,
    });

    const bulbGeo = new THREE.SphereGeometry(0.32, 12, 10);
    const items: Array<[number, THREE.MeshStandardMaterial]> = [
      [0.82, red],
      [0, yellow],
      [-0.82, green],
    ];
    for (const [by, mat] of items) {
      for (const bz of [-0.42, 0.42]) {
        const bulb = new THREE.Mesh(bulbGeo, mat);
        bulb.position.set(0, by, bz);
        box.add(bulb);
      }
    }

    return { box, triplet: { red, yellow, green } };
  }

  private buildRainSystem(): void {
    const count = 480;
    const positions = new Float32Array(count * 6);
    let seed = 4242;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let i = 0; i < count; i++) {
      const x = (rand() - 0.5) * 96;
      const y = rand() * 34;
      const z = (rand() - 0.5) * 96;
      const base = i * 6;
      positions[base] = x;
      positions[base + 1] = y;
      positions[base + 2] = z;
      positions[base + 3] = x - 0.55;
      positions[base + 4] = y - 2.2;
      positions[base + 5] = z + 0.25;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.LineBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.5,
    });
    this.rainLines = new THREE.LineSegments(geo, mat);
    this.rainPositions = positions;
    this.scene.add(this.rainLines);
  }

  public syncAndRender(state: Readonly<SimState>, visualTimeSec: number, realDt: number): void {
    this.ensureThemeEnvironment(state.levelId);
    const level = LEVEL_CONFIGS[state.levelId];

    // 先还原上一帧叠加的纯视觉相机偏移（震屏 + 第一视角呼吸）
    this.camera.position.sub(this.appliedCameraOffset);

    if (this.transitionGoal) {
      const lambda = 6.8;
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, this.transitionGoal.pos.x, lambda, realDt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, this.transitionGoal.pos.y, lambda, realDt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, this.transitionGoal.pos.z, lambda, realDt);
      this.controls.target.x = THREE.MathUtils.damp(this.controls.target.x, this.transitionGoal.target.x, lambda, realDt);
      this.controls.target.y = THREE.MathUtils.damp(this.controls.target.y, this.transitionGoal.target.y, lambda, realDt);
      this.controls.target.z = THREE.MathUtils.damp(this.controls.target.z, this.transitionGoal.target.z, lambda, realDt);
      if (this.camera.position.distanceTo(this.transitionGoal.pos) < 0.14) {
        this.transitionGoal = null;
      }
    }
    this.controls.update();

    // 震屏 + 第一视角微弱呼吸起伏
    const shake = this.feel.update(realDt);
    const isStreetActive = !this.ambientMode && this.activePresetName === 'street';
    const breathY =
      isStreetActive && !this.feel.reduceMotion ? Math.sin(visualTimeSec * 1.45) * 0.12 : 0;
    this.appliedCameraOffset.set(shake.offsetX, shake.offsetY + breathY, shake.offsetZ);
    this.camera.position.add(this.appliedCameraOffset);

    // 第一视角手持荧光指挥棒状态与挥动弹簧动画
    this.fpBatonPivot.visible = isStreetActive;
    if (isStreetActive) {
      this.batonSwingImpulse = THREE.MathUtils.damp(this.batonSwingImpulse, 0, 7.5, realDt);
      const targetSwing = Math.sin(this.batonSwingImpulse * Math.PI) * 0.72;
      this.batonSwingAngle = THREE.MathUtils.damp(this.batonSwingAngle, targetSwing, 16, realDt);
      const idleSway = this.feel.reduceMotion ? 0 : Math.sin(visualTimeSec * 1.8) * 0.04;
      this.fpBatonPivot.rotation.set(
        0.24 - this.batonSwingAngle * 0.9,
        -0.35 + idleSway,
        0.18 + this.batonSwingAngle * 0.55
      );
      const phase = state.signal.phase;
      const batonHex =
        phase === 'ALL_RED'
          ? 0xe5484d
          : phase === 'EW_YELLOW' || phase === 'NS_YELLOW'
            ? 0xf5b700
            : 0x16c47f;
      this.fpBatonGlowMat.color.setHex(batonHex);
      this.fpBatonGlowMat.emissive.setHex(batonHex);
    }

    // 天空流云与体积晨曦光柱着色器推进
    if (this.skyDomeMat) {
      this.skyDomeMat.uniforms.uTime.value = visualTimeSec;
    }
    for (const mat of this.godRayMats) {
      mat.uniforms.uTime.value = visualTimeSec;
    }

    // 飘浮晨尘 / 银杏秋叶微粒
    if (this.ambientMotes && this.motePositions) {
      const fallSpeed = this.moteMode === 'leaves' ? 2.4 : 0.35;
      const driftX = this.moteMode === 'leaves' ? 1.8 : 0.55;
      for (let i = 0; i < this.motePositions.length; i += 3) {
        this.motePositions[i] += (driftX + Math.sin(visualTimeSec + i) * 0.4) * realDt;
        this.motePositions[i + 1] -= fallSpeed * realDt;
        if (this.motePositions[i + 1] < 0.6) {
          this.motePositions[i + 1] = 19.5;
          this.motePositions[i] = ((this.motePositions[i] + 38) % 76) - 38;
        }
      }
      this.ambientMotes.geometry.attributes.position.needsUpdate = true;
    }

    this.particles.update(realDt);
    this.updateSignals(state, level.reversePedestrianFlow);

    const gantryPop = this.feel.getPopScale('gantry');
    for (const g of this.gantries) {
      g.scale.set(gantryPop.sx, gantryPop.sy, gantryPop.sz);
    }

    const tidalActive = state.tidal.activeRemaining > 0;
    this.tidalActiveWeight = THREE.MathUtils.damp(
      this.tidalActiveWeight,
      tidalActive ? 1 : 0,
      7.5,
      realDt
    );
    this.tidalShaderMat.uniforms.uTime.value = visualTimeSec;
    this.tidalShaderMat.uniforms.uActive.value = this.tidalActiveWeight;
    this.tidalShaderMat.uniforms.uDir.value = level.reversePedestrianFlow ? 1.0 : -1.0;

    this.coneLift = THREE.MathUtils.damp(this.coneLift, tidalActive ? 0 : 1, 10, realDt);
    for (const cone of this.tidalCones) {
      cone.visible = this.coneLift > 0.03;
      cone.scale.set(1, Math.max(0.05, this.coneLift), 1);
      cone.position.y = 0.55 * this.coneLift;
    }

    for (const [laneId, entry] of this.congestionShaders) {
      const count = state.laneQueueCounts[laneId];
      const warn = count >= LANE_DEFS[laneId].congestionWarnCount;
      entry.weight = THREE.MathUtils.damp(entry.weight, warn ? 1 : 0, 8, realDt);
      entry.mat.uniforms.uTime.value = visualTimeSec;
      entry.mat.uniforms.uIntensity.value = entry.weight;
    }

    const waveNear = state.nextWaveSec - state.elapsedSec < 3.6;
    if (waveNear) {
      const blink = this.feel.reduceMotion
        ? 1.5
        : 0.9 + 1.0 * (0.5 + 0.5 * Math.sin(visualTimeSec * 8));
      this.metroBeaconMat.color.setHex(0xf5b700);
      this.metroBeaconMat.emissive.setHex(0xf5b700);
      this.metroBeaconMat.emissiveIntensity = blink;
    } else {
      this.metroBeaconMat.color.setHex(0x16c47f);
      this.metroBeaconMat.emissive.setHex(0x16c47f);
      this.metroBeaconMat.emissiveIntensity = 1.1;
    }

    if (this.rainRippleMat) {
      this.rainRippleMat.uniforms.uTime.value = visualTimeSec;
    }

    const animDt = realDt * this.feel.getTimeScale();
    this.syncEntities(state.entities, visualTimeSec, animDt);
    this.syncCat(state.cat, visualTimeSec);
    this.syncSecurityUncle(state.securityUncleTimer, visualTimeSec);

    if (this.rainLines && this.rainPositions) {
      const speedY = 44 * realDt;
      const speedX = -8 * realDt;
      for (let i = 0; i < this.rainPositions.length; i += 6) {
        this.rainPositions[i] += speedX;
        this.rainPositions[i + 1] -= speedY;
        this.rainPositions[i + 3] += speedX;
        this.rainPositions[i + 4] -= speedY;
        if (this.rainPositions[i + 4] < 0) {
          const resetY = 30 + (i % 7);
          const dx = this.rainPositions[i] - this.rainPositions[i + 3];
          const dz = this.rainPositions[i + 2] - this.rainPositions[i + 5];
          this.rainPositions[i + 1] = resetY;
          this.rainPositions[i + 4] = resetY - 2.2;
          this.rainPositions[i] = ((this.rainPositions[i] + 48) % 96) - 48;
          this.rainPositions[i + 3] = this.rainPositions[i] - dx;
          this.rainPositions[i + 5] = this.rainPositions[i + 2] - dz;
        }
      }
      this.rainLines.geometry.attributes.position.needsUpdate = true;
    }

    // 正常态启用 UnrealBloomPass 电影光学辉光；减弱动态模式下直出避免闪烁
    if (this.feel.reduceMotion) {
      this.renderer.render(this.scene, this.camera);
    } else {
      this.composer.render();
    }
  }

  private updateSignals(state: Readonly<SimState>, reversePed: boolean): void {
    const phase = state.signal.phase;
    const ewGreen = phase === 'EW_GREEN';
    const ewYellow = phase === 'EW_YELLOW';
    const nsGreen = phase === 'NS_GREEN';
    const nsYellow = phase === 'NS_YELLOW';

    for (const lamp of this.ewLamps) {
      lamp.green.emissiveIntensity = ewGreen ? 2.6 : 0.05;
      lamp.yellow.emissiveIntensity = ewYellow ? 2.6 : 0.05;
      lamp.red.emissiveIntensity = !ewGreen && !ewYellow ? 2.4 : 0.05;
    }
    for (const lamp of this.nsLamps) {
      lamp.green.emissiveIntensity = nsGreen ? 2.6 : 0.05;
      lamp.yellow.emissiveIntensity = nsYellow ? 2.6 : 0.05;
      lamp.red.emissiveIntensity = !nsGreen && !nsYellow ? 2.4 : 0.05;
    }

    const ewHex = ewGreen ? 0x16c47f : ewYellow ? 0xf5b700 : 0xe5484d;
    const nsHex = nsGreen ? 0x16c47f : nsYellow ? 0xf5b700 : 0xe5484d;
    this.ewStopBarMat.color.setHex(ewHex);
    this.ewStopBarMat.emissive.setHex(ewHex);
    this.nsStopBarMat.color.setHex(nsHex);
    this.nsStopBarMat.emissive.setHex(nsHex);
    this.nsStopBarMesh.position.z = reversePed ? -13.9 : 13.9;
  }

  private syncEntities(entities: readonly SimEntity[], t: number, dt: number): void {
    const activeIds = new Set<string>();

    for (const e of entities) {
      activeIds.add(e.id);
      let bundle = this.entityMeshes.get(e.id);
      if (!bundle) {
        bundle = createEntityMeshBundle(e);
        this.entityMeshes.set(e.id, bundle);
        this.entityGroup.add(bundle.group);
      }

      const fixed = LANE_DEFS[e.lane].fixedCoord;
      const wx = e.axis === 'EW' ? simToWorldX(e.pos) : simToWorldX(fixed + e.lateralOffset);
      const wz = e.axis === 'EW' ? simToWorldZ(fixed) : simToWorldZ(e.pos);
      const rotY =
        e.axis === 'EW'
          ? e.dir === 1
            ? 0
            : Math.PI
          : e.dir === -1
            ? Math.PI / 2
            : -Math.PI / 2;

      bundle.group.position.set(wx, 0.05, wz);
      bundle.group.rotation.y = rotY;

      const accel = dt > 0.001 ? (e.speed - bundle.prevSpeed) / dt : 0;
      bundle.prevSpeed = e.speed;

      if (bundle.bodyPivot && e.kind !== 'student') {
        const targetPitch = THREE.MathUtils.clamp(-accel * 0.00055, -0.09, 0.09);
        bundle.pitchAngle = THREE.MathUtils.damp(bundle.pitchAngle, targetPitch, 10, dt);
        bundle.bodyPivot.rotation.z = -bundle.pitchAngle;
        const idleBounce = e.speed > 4 ? Math.sin(t * 22 + e.colorVariant) * 0.025 : 0;
        bundle.bodyPivot.position.y = idleBounce;
      }

      if (bundle.wheels) {
        const spin = e.speed * SCALE * dt * 2.2;
        for (const w of bundle.wheels) {
          w.rotation.z -= spin;
        }
      }

      if (bundle.brakeMat) {
        bundle.brakeMat.emissiveIntensity = e.speed < 8 || accel < -45 ? 2.5 : 0.15;
      }

      if (bundle.ebikeFrameMat) {
        bundle.ebikeFrameMat.color.setHex(e.lane === 'NS_TIDAL' ? 0x16c47f : 0x0ea5e9);
      }

      if (bundle.leftLeg && bundle.rightLeg && bundle.bodyPivot) {
        const moving = e.speed > 5;
        const targetStride = moving ? Math.sin(t * 14 + e.colorVariant) * 0.48 : 0;
        bundle.leftLeg.rotation.z = THREE.MathUtils.damp(bundle.leftLeg.rotation.z, targetStride, 14, dt);
        bundle.rightLeg.rotation.z = THREE.MathUtils.damp(bundle.rightLeg.rotation.z, -targetStride, 14, dt);
        const targetBob = moving ? Math.abs(Math.sin(t * 14 + e.colorVariant)) * 0.12 : 0;
        bundle.bodyPivot.position.y = THREE.MathUtils.damp(bundle.bodyPivot.position.y, targetBob, 14, dt);
      }

      if (bundle.lateMarker) {
        const show = e.lateMarked || e.waitTime > 12;
        bundle.lateMarker.visible = show;
        if (show) {
          bundle.lateMarker.rotation.y = t * 4;
          const mat = bundle.lateMarker.material as THREE.MeshStandardMaterial;
          const hex = e.lateMarked ? 0xe5484d : 0xf5b700;
          mat.color.setHex(hex);
          mat.emissive.setHex(hex);
        }
      }

      if (
        e.kind === 'bus' &&
        bundle.busHaloMesh &&
        bundle.busHaloMat &&
        bundle.busPriorityMesh &&
        bundle.busPriorityMat &&
        bundle.busBadge
      ) {
        const eligible = !e.priorityGranted && !e.hasPassedStopLine;
        bundle.busHaloMesh.visible = eligible;
        bundle.busPriorityMesh.visible = e.priorityGranted;
        bundle.busBadge.visible = eligible;

        if (eligible) {
          bundle.busHaloMat.uniforms.uTime.value = t;
          bundle.busBadge.position.y = 4.7 + Math.sin(t * 4.5) * 0.22;
        }
        if (e.priorityGranted) {
          bundle.busPriorityMat.uniforms.uTime.value = t;
          const pop = this.feel.getPopScale('bus');
          if (bundle.bodyPivot) bundle.bodyPivot.scale.set(pop.sx, pop.sy, pop.sz);
        }
      }
    }

    for (const [id, bundle] of this.entityMeshes) {
      if (!activeIds.has(id)) {
        this.entityGroup.remove(bundle.group);
        this.disposeObject(bundle.group);
        this.entityMeshes.delete(id);
      }
    }
  }

  private syncCat(cat: SimState['cat'], t: number): void {
    if (!cat) {
      if (this.catBundle) {
        this.scene.remove(this.catBundle.group);
        this.disposeObject(this.catBundle.group);
        this.catBundle = null;
      }
      return;
    }

    if (!this.catBundle) {
      this.catBundle = buildCampusCatMesh();
      this.scene.add(this.catBundle.group);
    }

    const wx = simToWorldX(cat.x);
    const wz = simToWorldZ(cat.y);
    const fleeing = cat.phase === 'fleeing';
    const hopY = fleeing ? Math.abs(Math.sin(t * 22)) * 1.65 : 0.05;
    this.catBundle.group.position.set(wx, hopY, wz);
    this.catBundle.group.rotation.y = cat.axis === 'EW' ? Math.PI / 2 : 0;

    if (fleeing) {
      const stretch = 1 + Math.sin(t * 22) * 0.22;
      this.catBundle.bodyPivot.scale.set(1 / Math.sqrt(stretch), stretch, 1 / Math.sqrt(stretch));
    } else {
      const pop = this.feel.getPopScale('cat');
      this.catBundle.bodyPivot.scale.set(pop.sx, pop.sy, pop.sz);
    }

    this.catBundle.tail.rotation.y = Math.sin(t * 9) * 0.45;
    const showHint = !fleeing;
    this.catBundle.ring.visible = showHint;
    this.catBundle.badge.visible = showHint;
    if (showHint) {
      this.catBundle.ringMat.uniforms.uTime.value = t;
      this.catBundle.badge.position.y = 3.25 + Math.sin(t * 5.5) * 0.18;
    }
  }

  private syncSecurityUncle(remaining: number, t: number): void {
    if (remaining <= 0) {
      this.uncleBundle.group.visible = false;
      return;
    }
    this.uncleBundle.group.visible = true;
    const progress = 1 - remaining / SECURITY_UNCLE_ANIM_SEC;
    const move = progress < 0.24 ? progress / 0.24 : progress > 0.76 ? (1 - progress) / 0.24 : 1;
    const x = 20.4 * (1 - move);
    const z = -20.0 * (1 - move);
    this.uncleBundle.group.position.set(x, 0.05 + Math.abs(Math.sin(t * 16)) * 0.35, z);
    this.uncleBundle.group.rotation.y = Math.atan2(-x, -z);
    this.uncleBundle.batonPivot.rotation.x = Math.sin(t * 20) * 0.75;
    this.uncleBundle.waveMat.uniforms.uTime.value = t;
  }

  private disposeObject(obj: THREE.Object3D): void {
    obj.traverse((child) => {
      if ((child as THREE.Mesh).geometry) {
        const geo = (child as THREE.Mesh).geometry;
        if (geo.name !== 'shared') {
          geo.dispose();
        }
      }
      const mat = (child as THREE.Mesh).material;
      if (Array.isArray(mat)) {
        mat.forEach((m) => {
          if (m.name !== 'shared') m.dispose();
        });
      } else if (mat && mat.name !== 'shared') {
        mat.dispose();
      }
    });
  }

  private disposeGroup(group: THREE.Group): void {
    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
      this.disposeObject(child);
    }
  }

  public dispose(): void {
    this.controls.dispose();
    this.particles.dispose();
    this.disposeObject(this.fpBatonPivot);
    this.disposeGroup(this.envGroup);
    this.disposeGroup(this.entityGroup);
    if (this.catBundle) this.disposeObject(this.catBundle.group);
    this.disposeObject(this.uncleBundle.group);
    if (this.rainLines) {
      this.rainLines.geometry.dispose();
      (this.rainLines.material as THREE.Material).dispose();
    }
    if (this.ambientMotes) {
      this.ambientMotes.geometry.dispose();
      (this.ambientMotes.material as THREE.Material).dispose();
    }
    this.composer.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
