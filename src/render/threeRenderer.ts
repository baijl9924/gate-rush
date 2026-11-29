import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { CEILING_HEIGHT } from '../config/constants';
import { CinematicSfxCue, SampledCinematicFrame, Vec3 } from '../config/cinematics';
import { getFloorElevation } from '../sim/collision';
import { SimState } from '../sim/types';
import { GameFeelController, ParticleBurstSystem } from './gameFeel';
import {
  buildDormArchitecture,
  CompanionRig,
  createCompanionMesh,
  createDoorMesh,
  createFallingHazardMesh,
  createFireMesh,
  createFirstPersonHandsRig,
  createInteractableMesh,
  DoorRig,
  FallingHazardRig,
  FireRig,
  FirstPersonHandsRig,
  InteractableRig,
} from './meshes3d';
import {
  createChokeVignetteShader,
  createSmokeCeilingShader,
  createVolumetricSmokePuffShader,
} from './shaders3d';

/**
 * 《3 分钟宿舍火场浓烟逃生 3D · SMOKE ESCAPE 3D》第一人称渲染引擎：
 * - 实时分层下沉 GLSL 浓烟天花板（直立被烟吞没，按 C 弯腰低姿立刻看清贴地绿色安全出口指示灯！）
 * - 动态闪烁应急红灯 + 火焰橙红墙面光影 + 干粉灭火器白色干粉喷射粒子云 + 轰燃冲击波
 * - 第一人称 3D 双手（左手湿毛巾 / 右手干粉灭火器 / 前伸手背试门温）
 */
export class ThreeEscapeRenderer {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly viewmodelScene: THREE.Scene;
  private readonly viewmodelCamera: THREE.PerspectiveCamera;
  private readonly composer: EffectComposer;
  private readonly bloomPass: UnrealBloomPass;

  private readonly hemiLight: THREE.HemisphereLight;
  private readonly dormLamp: THREE.PointLight;
  private readonly flashlight: THREE.SpotLight;
  private readonly flashlightTarget: THREE.Object3D;
  private readonly flashlightCone: THREE.Mesh;
  private readonly envRT: THREE.WebGLRenderTarget;
  private readonly strobeLights: THREE.PointLight[] = [];
  private readonly strobeBulbs: THREE.MeshStandardMaterial[];
  private readonly rescueLight: THREE.PointLight;
  private readonly truckRedBeacon: THREE.PointLight;
  private readonly truckBlueBeacon: THREE.PointLight;
  private readonly balconyGlassLeft: THREE.Mesh;
  private readonly balconyGlassRight: THREE.Mesh;
  private readonly faucetWaterStream: THREE.Mesh;
  private readonly deskLampShadeMat: THREE.MeshStandardMaterial;
  private readonly rescueTruckGroup: THREE.Group;
  private faucetFlowTimer = 0;

  private readonly smokeCeilingMesh: THREE.Mesh;
  private readonly smokeCeilingMat: THREE.ShaderMaterial;
  private readonly smokePuffsMesh: THREE.InstancedMesh;
  private readonly smokePuffsMat: THREE.ShaderMaterial;
  private readonly smokePuffMeta: Array<{
    baseX: number;
    baseZ: number;
    yOffset: number;
    scale: number;
    driftSpeed: number;
    isPlume: boolean;
    phase: number;
  }> = [];
  private readonly smokeDummy = new THREE.Object3D();
  private readonly chokeMat: THREE.ShaderMaterial;
  private readonly hands: FirstPersonHandsRig;
  private readonly companionRig: CompanionRig;
  private readonly hazardRig: FallingHazardRig;
  private readonly particles: ParticleBurstSystem;

  private readonly doorRigs = new Map<string, DoorRig>();
  private readonly fireRigs = new Map<string, FireRig>();
  private readonly interactableRigs = new Map<string, InteractableRig>();
  private loadedScenarioKey = '';

  public readonly feel = new GameFeelController();
  private dangerPulse = 0;
  private elapsedVisual = 0;
  private bobClock = 0;
  private reduceMotion = false;
  private readonly lowQuality: boolean;
  private disposed = false;

  private readonly resizeObserver: ResizeObserver;

  constructor(container: HTMLElement, onTextureProgress?: (pct: number) => void) {
    this.container = container;
    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    this.lowQuality =
      typeof window !== 'undefined' &&
      (Boolean(window.matchMedia?.('(pointer: coarse)').matches) ||
        Math.min(window.innerWidth, window.innerHeight) < 640);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.lowQuality,
      powerPreference: this.lowQuality ? 'default' : 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.lowQuality ? 1.25 : 2));
    this.renderer.setSize(width, height);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    // 桌面端启用 PCFSoftShadowMap 柔和阴影；移动端用轻量化 PCFShadowMap 兼顾流畅与平滑边缘
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = this.lowQuality ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b1018);
    this.scene.fog = new THREE.FogExp2(0x161a20, 0.042);

    // 基于 RoomEnvironment + PMREMGenerator 的物理环境光反射（IBL），断电时动态压暗保持暗场火光电影感！
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    pmrem.dispose();
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.22;

    this.camera = new THREE.PerspectiveCamera(72, width / height, 0.08, 95);
    this.scene.add(this.camera);

    // AAA FPS 独立 Viewmodel 通道：专门渲染第一人称双手/湿巾/灭火器，清除深度后叠加渲染，100% 杜绝双手或灭火器穿墙/穿门！
    this.viewmodelScene = new THREE.Scene();
    this.viewmodelScene.environment = this.envRT.texture;
    this.viewmodelScene.environmentIntensity = 0.48;
    this.viewmodelCamera = new THREE.PerspectiveCamera(68, width / height, 0.05, 10);
    const vmHemi = new THREE.HemisphereLight(0xffe9d2, 0x334155, 1.35);
    const vmKey = new THREE.DirectionalLight(0xffddb0, 0.85);
    vmKey.position.set(1.5, 2.0, 2.0);
    this.viewmodelScene.add(vmHemi, vmKey, this.viewmodelCamera);

    // 基础夜间室内补光（跳闸断电时会骤暗，突出安全出口绿光、火光与手机手电筒！）
    this.hemiLight = new THREE.HemisphereLight(0x8ba3c4, 0x262c36, 0.72);
    this.scene.add(this.hemiLight);

    // 402 寝室内应急暖灯（投射上下铺/书桌/洗手台真实软阴影！）
    this.dormLamp = new THREE.PointLight(0xffeed6, 2.4, 13, 1.45);
    this.dormLamp.position.set(0, 2.8, 6.2);
    this.dormLamp.castShadow = !this.lowQuality;
    this.dormLamp.shadow.mapSize.set(512, 512);
    this.dormLamp.shadow.bias = -0.0015;
    this.dormLamp.shadow.normalBias = 0.03;
    this.scene.add(this.dormLamp);

    // 室外夜空冷月平行光（专照红砖 4 号楼外立面与 3D 重型消防云梯车立体阴影！）
    const moonLight = new THREE.DirectionalLight(0x93c5fd, 1.15);
    moonLight.position.set(-14, 18, 28);
    moonLight.target.position.set(0, -1, 14);
    moonLight.castShadow = true;
    moonLight.shadow.mapSize.set(this.lowQuality ? 512 : 1024, this.lowQuality ? 512 : 1024);
    moonLight.shadow.camera.left = -22;
    moonLight.shadow.camera.right = 22;
    moonLight.shadow.camera.top = 14;
    moonLight.shadow.camera.bottom = -8;
    moonLight.shadow.camera.near = 6;
    moonLight.shadow.camera.far = 52;
    moonLight.shadow.bias = -0.0008;
    moonLight.shadow.normalBias = 0.04;
    this.scene.add(moonLight, moonLight.target);

    // 第一人称手机手电筒聚光灯（真实软阴影 + 烟雾丁达尔光束体积锥！）
    this.flashlight = new THREE.SpotLight(0xf8fafc, 0, 22, Math.PI / 5.2, 0.52, 1.35);
    this.flashlight.position.set(0.18, -0.14, -0.12);
    this.flashlight.castShadow = !this.lowQuality;
    this.flashlight.shadow.mapSize.set(512, 512);
    this.flashlight.shadow.bias = -0.0008;
    this.flashlight.shadow.normalBias = 0.02;
    this.flashlightTarget = new THREE.Object3D();
    this.flashlightTarget.position.set(0, -0.06, -8.0);
    this.camera.add(this.flashlight);
    this.camera.add(this.flashlightTarget);
    this.flashlight.target = this.flashlightTarget;

    const coneGeo = new THREE.ConeGeometry(1.15, 5.8, 24, 1, true);
    coneGeo.translate(0, -2.9, 0);
    coneGeo.rotateX(Math.PI / 2);
    // 软边菲涅尔 + 轴向羽化 GLSL 体积光束（彻底消除硬边几何三角形，营造真实浓烟丁达尔光晕！）
    const coneMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.FrontSide,
      uniforms: {
        uColor: { value: new THREE.Color(0xe0f2fe) },
      },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vNormalV;
        varying vec3 vViewDir;
        void main() {
          vUv = uv;
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vNormalV = normalize(normalMatrix * normal);
          vViewDir = normalize(-mvPos.xyz);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        varying vec2 vUv;
        varying vec3 vNormalV;
        varying vec3 vViewDir;
        void main() {
          float edgeSoft = pow(abs(dot(normalize(vNormalV), normalize(vViewDir))), 2.6);
          float axial = smoothstep(0.0, 0.32, vUv.y) * smoothstep(1.0, 0.22, vUv.y);
          float alpha = edgeSoft * axial * 0.085;
          gl_FragColor = vec4(uColor, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    this.flashlightCone = new THREE.Mesh(coneGeo, coneMat);
    this.flashlightCone.position.set(0.18, -0.14, -0.28);
    this.flashlightCone.visible = false;
    this.camera.add(this.flashlightCone);

    // 东/西安全出口荧光绿地照光
    for (const ex of [-14.4, 14.4]) {
      const exitLight = new THREE.PointLight(0x22c55e, 3.2, 10, 1.6);
      exitLight.position.set(ex, 1.4, -0.1);
      this.scene.add(exitLight);
    }

    // 走廊消防应急红闪灯源
    for (const sx of [-9, 0, 9]) {
      const sl = new THREE.PointLight(0xff2222, 1.8, 12, 1.7);
      sl.position.set(sx, CEILING_HEIGHT - 0.35, -0.1);
      this.scene.add(sl);
      this.strobeLights.push(sl);
    }

    // 阳台外消防车红蓝警灯（场景 3 拨打 119 后闪烁照进窗户！）
    this.rescueLight = new THREE.PointLight(0x38bdf8, 0, 14, 1.4);
    this.rescueLight.position.set(0, 2.4, 11.4);
    this.scene.add(this.rescueLight);

    // 构建 3D 宿舍楼层建筑 + 下行楼梯间 + 室外消防云梯车场景（开启全建筑真实阴影投射与接收！）
    const arch = buildDormArchitecture(onTextureProgress);
    enableShadowsOnGroup(arch.group);
    this.scene.add(arch.group);
    this.strobeBulbs = arch.strobeBulbs;
    this.balconyGlassLeft = arch.balconyGlassLeft;
    this.balconyGlassRight = arch.balconyGlassRight;
    this.faucetWaterStream = arch.faucetWaterStream;
    this.deskLampShadeMat = arch.deskLampShadeMat;
    this.rescueTruckGroup = arch.rescueTruckGroup;
    this.truckRedBeacon = arch.truckRedBeacon;
    this.truckBlueBeacon = arch.truckBlueBeacon;

    // 真实分层下沉的 3D 体积翻滚浓烟系统（波浪羽化顶棚 + 68 朵 3D 翻滚浓烟团与起火点升腾黑烟柱，彻底告别平板切面！）
    this.smokeCeilingMat = createSmokeCeilingShader();
    this.smokeCeilingMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(30.2, 4.4, 36, 8),
      this.smokeCeilingMat
    );
    this.smokeCeilingMesh.rotation.x = Math.PI / 2;
    this.smokeCeilingMesh.position.set(0, 2.75, -0.1);
    this.scene.add(this.smokeCeilingMesh);

    const puffCount = 68;
    const puffGeo = new THREE.PlaneGeometry(1, 1);
    const seeds = new Float32Array(puffCount);
    for (let i = 0; i < puffCount; i++) {
      const s = ((i * 0.61803398875) % 1 + 1) % 1;
      seeds[i] = s;
      const isPlume = i >= 56;
      if (isPlume) {
        // 12 朵从燃烧电瓶正上方源源不断升腾翻滚的黑烟柱
        this.smokePuffMeta.push({
          baseX: 9.2 + (Math.sin(i * 4.1) * 0.55),
          baseZ: -0.1 + (Math.cos(i * 3.7) * 0.55),
          yOffset: (i - 56) / 12,
          scale: 1.35 + (i % 4) * 0.34,
          driftSpeed: 0.42 + (i % 3) * 0.14,
          isPlume: true,
          phase: (i - 56) / 12,
        });
      } else {
        // 56 朵铺满整条走廊顶部、随 smokeCeilingY 动态下压的 3D 蓬松黑烟云团
        const t = i / 56;
        const bx = -13.8 + t * 27.6 + Math.sin(i * 2.7) * 0.55;
        const bz = -1.6 + ((i * 7) % 11) / 10 * 3.0;
        this.smokePuffMeta.push({
          baseX: bx,
          baseZ: bz,
          yOffset: 0.18 + (i % 5) * 0.22,
          scale: 2.15 + (i % 4) * 0.48,
          driftSpeed: (i % 2 === 0 ? -1 : 1) * (0.25 + (i % 4) * 0.09),
          isPlume: false,
          phase: s * Math.PI * 2,
        });
      }
    }
    puffGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 1));
    this.smokePuffsMat = createVolumetricSmokePuffShader();
    this.smokePuffsMesh = new THREE.InstancedMesh(puffGeo, this.smokePuffsMat, puffCount);
    this.smokePuffsMesh.frustumCulled = false;
    this.smokePuffsMesh.renderOrder = 4;
    this.scene.add(this.smokePuffsMesh);

    // 第一人称双手装备挂载在独立 Viewmodel 相机下（绝不穿模进墙壁/门板！）
    this.hands = createFirstPersonHandsRig();
    this.viewmodelCamera.add(this.hands.root);

    // 叫醒后真正弯腰跟随撤离的 3D 室友 + 走廊受热坠落灯罩危险区
    this.companionRig = createCompanionMesh();
    enableShadowsOnGroup(this.companionRig.group);
    this.scene.add(this.companionRig.group);
    this.hazardRig = createFallingHazardMesh();
    this.scene.add(this.hazardRig.group);

    // 第一视角浓烟窒息与轰燃红边 Shader Quad
    this.chokeMat = createChokeVignetteShader();
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(1.65, 1.15), this.chokeMat);
    quad.position.set(0, 0, -0.35);
    quad.renderOrder = 999;
    quad.frustumCulled = false;
    this.camera.add(quad);

    // 干粉喷射与轰燃火星对象池粒子系统
    this.particles = new ParticleBurstSystem(220);
    this.scene.add(this.particles.mesh);

    // 后期光学辉光（安全出口绿灯与熊熊烈火更具现场张力）
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.36, 0.45, 0.85);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    this.feel.maxOffset.set(0.24, 0.2, 0.14);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);
  }

  public setReduceMotion(reduce: boolean): void {
    this.reduceMotion = reduce;
    this.feel.setReduceMotion(reduce);
  }

  private rebuildScenarioObjects(state: SimState): void {
    for (const r of this.doorRigs.values()) this.scene.remove(r.pivot);
    for (const r of this.fireRigs.values()) this.scene.remove(r.group);
    for (const r of this.interactableRigs.values()) this.scene.remove(r.group);
    this.doorRigs.clear();
    this.fireRigs.clear();
    this.interactableRigs.clear();

    for (const d of state.doors) {
      const rig = createDoorMesh(d);
      enableShadowsOnGroup(rig.pivot);
      this.scene.add(rig.pivot);
      this.doorRigs.set(d.id, rig);
    }
    state.fires.forEach((f, idx) => {
      const rig = createFireMesh(f);
      // 主起火点开启真实动态火光阴影，让走廊电瓶车与门框投射跳动暖影！
      if (idx === 0 && !this.lowQuality) {
        rig.light.castShadow = true;
        rig.light.shadow.mapSize.set(512, 512);
        rig.light.shadow.bias = -0.002;
        rig.light.shadow.normalBias = 0.03;
      }
      this.scene.add(rig.group);
      this.fireRigs.set(f.id, rig);
    });
    for (const it of state.interactables) {
      const rig = createInteractableMesh(it);
      enableShadowsOnGroup(rig.group);
      this.scene.add(rig.group);
      this.interactableRigs.set(it.id, rig);
    }

    this.loadedScenarioKey = `${state.scenarioId}-${state.seed}`;
  }

  public triggerEvents(state: SimState): void {
    for (const ev of state.events) {
      if (ev.type === 'backdraft') {
        this.feel.triggerTier('large');
        this.dangerPulse = 1.0;
        this.particles.emit(ev.x, 1.3, ev.z, [0xff4500, 0xfacc15, 0xff0000], 44, 12);
      } else if (ev.type === 'elevator_trap' || ev.type === 'burn') {
        this.feel.triggerTier('medium');
        this.dangerPulse = Math.max(this.dangerPulse, 0.85);
      } else if (ev.type === 'door_test_hot') {
        this.feel.triggerTier('small');
        this.dangerPulse = Math.max(this.dangerPulse, 0.55);
        this.particles.emit(ev.x, 1.1, ev.z, [0xff5500, 0xfbbf24], 12, 5);
      } else if (ev.type === 'fire_extinguished') {
        this.feel.triggerTier('small');
        this.particles.emit(ev.x, 0.6, ev.z, [0xf8fafc, 0xcbd5e1, 0x38bdf8], 32, 7);
      } else if (ev.type === 'wet_towel') {
        this.faucetFlowTimer = 1.65;
        this.particles.emit(3.91, 0.94, 4.0, [0x7dd3fc, 0x38bdf8, 0xe0f2fe], 24, 4.2);
      } else if (ev.type === 'door_seal') {
        this.particles.emit(ev.x, 0.9, ev.z, [0x38bdf8, 0xe0f2fe], 14, 5);
      } else if (ev.type === 'wake_roommate') {
        this.particles.emit(ev.x, 1.1, ev.z, [0xa855f7, 0xfde047, 0x38bdf8], 20, 5.5);
      } else if (ev.type === 'neighbor_warned') {
        this.particles.emit(ev.x, 1.4, ev.z, [0x22c55e, 0xfef08a], 20, 5.5);
      } else if (ev.type === 'breaker_cut') {
        this.feel.triggerTier('small');
        this.particles.emit(ev.x, 1.4, ev.z, [0x38bdf8, 0xfacc15], 18, 6);
      } else if (ev.type === 'water_shock') {
        this.feel.triggerTier('large');
        this.dangerPulse = 1.0;
        this.particles.emit(ev.x, 0.9, ev.z, [0x38bdf8, 0xffffff, 0xfacc15, 0xff4500], 46, 12);
      } else if (ev.type === 'ceiling_warn') {
        this.particles.emit(ev.x, 2.8, ev.z, [0xfacc15, 0xff6b00], 16, 4.5);
      } else if (ev.type === 'ceiling_fall') {
        this.feel.triggerTier('medium');
        this.particles.emit(ev.x, 0.35, ev.z, [0xff5500, 0xfacc15, 0x94a3b8], 32, 8.5);
      } else if (ev.type === 'power_outage') {
        this.feel.triggerTier('small');
        this.particles.emit(ev.x, 2.4, ev.z, [0xfacc15, 0x38bdf8], 16, 6);
      } else if (ev.type === 'door_blocked') {
        this.feel.triggerTier('small');
      } else if (ev.type === 'wave_rescue') {
        this.particles.emit(ev.x, 1.5, ev.z, [0x22c55e, 0x38bdf8, 0xfef08a], 18, 6);
      } else if (ev.type === 'cough') {
        this.feel.addTrauma(0.16);
      }
    }
  }

  public triggerCinematicCue(sfx?: CinematicSfxCue, sparkPos?: Vec3): void {
    if (!sfx) return;
    const px = sparkPos?.x ?? 0;
    const py = sparkPos?.y ?? 1.0;
    const pz = sparkPos?.z ?? 0;

    if (sfx === 'spark') {
      this.particles.emit(px, py, pz, [0x38bdf8, 0xfef08a, 0xffffff], 28, 7.5);
    } else if (sfx === 'ignition') {
      this.feel.triggerTier('medium');
      this.dangerPulse = Math.max(this.dangerPulse, 0.5);
      this.particles.emit(px, py, pz, [0xff4500, 0xfacc15, 0xff6b00], 36, 9.5);
    } else if (sfx === 'backdraft') {
      this.feel.triggerTier('large');
      this.dangerPulse = 1.0;
      this.particles.emit(px, py, pz, [0xff3b00, 0xfacc15, 0xff0000], 48, 12);
    } else if (sfx === 'outage') {
      this.feel.triggerTier('small');
      this.particles.emit(px, py, pz, [0xfacc15, 0x38bdf8], 20, 6.5);
    } else if (sfx === 'cough') {
      this.feel.addTrauma(0.2);
    }
  }

  public render(
    state: SimState,
    realDt: number,
    previewMode = false,
    cinematic?: SampledCinematicFrame
  ): void {
    if (this.disposed) return;

    const key = `${state.scenarioId}-${state.seed}`;
    if (key !== this.loadedScenarioKey) {
      this.rebuildScenarioObjects(state);
    }

    const dt = Math.min(0.05, Math.max(0.001, realDt));
    this.elapsedVisual += dt;
    this.dangerPulse = Math.max(0, this.dangerPulse - dt * 1.4);

    const p = state.player;
    const shake = this.feel.update(dt);

    const powerOutEff = !previewMode && (cinematic ? cinematic.forcePowerOut : state.powerOut);
    const flashlightEff = !previewMode && (cinematic ? cinematic.forceFlashlight : p.flashlightOn);
    const rescueEff = !previewMode && (cinematic ? cinematic.forceRescueLights : state.called119);
    const isOutdoorShot = Boolean(cinematic && cinematic.camPos.z > 10.3);

    // 室内保持浓烟空间雾效；切到室外夜间操场获救大结局时平滑拉远能见度并亮起夜空月光！
    if (this.scene.fog instanceof THREE.FogExp2) {
      const targetDensity = isOutdoorShot ? 0.013 : 0.042;
      this.scene.fog.density += (targetDensity - this.scene.fog.density) * Math.min(1, dt * 6);
    }

    // 1. 跳闸断电动态光影切换 + IBL 环境亮度自适应 + 手机手电光束 + 走廊应急红闪灯柔和交替脉动（< 1.4Hz）
    const targetEnv = isOutdoorShot ? 0.32 : powerOutEff ? 0.06 : 0.2;
    this.scene.environmentIntensity += (targetEnv - this.scene.environmentIntensity) * Math.min(1, dt * 6);
    const targetHemi = isOutdoorShot ? 1.15 : powerOutEff ? 0.16 : 0.68;
    const targetDorm = powerOutEff ? 0.26 : 2.35;
    this.hemiLight.intensity += (targetHemi - this.hemiLight.intensity) * Math.min(1, dt * 6);
    this.dormLamp.intensity += (targetDorm - this.dormLamp.intensity) * Math.min(1, dt * 6);

    const targetFlash = flashlightEff ? (powerOutEff ? 7.6 : 4.4) : 0;
    this.flashlight.intensity += (targetFlash - this.flashlight.intensity) * Math.min(1, dt * 14);
    this.flashlightCone.visible = flashlightEff && !cinematic && !previewMode;

    const strobeWave = this.reduceMotion
      ? 0.55
      : 0.35 + 0.65 * Math.pow(Math.sin(this.elapsedVisual * 4.2) * 0.5 + 0.5, 2);
    for (const l of this.strobeLights) {
      l.intensity = state.alarmActive ? (powerOutEff ? 1.4 + strobeWave * 3.4 : 0.8 + strobeWave * 2.4) : 0.4;
    }
    for (const m of this.strobeBulbs) {
      m.emissiveIntensity = state.alarmActive ? 0.8 + strobeWave * 2.6 : 0.5;
    }

    // 阳台窗外红蓝消防车警灯 + 室外消防云梯车顶红蓝爆闪！
    // 光敏安全：reduceMotion 时警灯改为慢速柔和交替（< 1Hz 正弦渐变，无硬切换）
    const beaconWave = this.reduceMotion
      ? Math.sin(this.elapsedVisual * 2.2) * 0.5 + 0.5
      : Math.sin(this.elapsedVisual * 9) > 0
        ? 1
        : 0;
    const flashAlt = beaconWave > 0.5;
    this.truckRedBeacon.intensity = 1.0 + beaconWave * 8.0;
    this.truckBlueBeacon.intensity = 1.0 + (1 - beaconWave) * 8.0;
    if (rescueEff) {
      this.rescueLight.color.setHex(flashAlt ? 0xef4444 : 0x38bdf8);
      this.rescueLight.intensity = 4.6;
    } else {
      this.rescueLight.intensity = 0;
    }

    // 室外消防云梯车仅在已拨打 119 或获救大结局时抵达现场（避免 02:15 还没报警窗外就已经架好云梯穿帮！）
    this.rescueTruckGroup.visible = rescueEff || isOutdoorShot;

    // 阳台推拉窗动画 + 402 书桌台灯随跳闸熄灭 + 洗手台水龙头真实水流动画
    const winTargetX = state.balconyWindowOpen || rescueEff ? -1.45 : -0.69;
    this.balconyGlassLeft.position.x += (winTargetX - this.balconyGlassLeft.position.x) * Math.min(1, dt * 6);
    this.balconyGlassRight.position.x = 0.69;
    this.deskLampShadeMat.emissiveIntensity = powerOutEff ? 0.0 : 1.15;
    if (this.faucetFlowTimer > 0) {
      this.faucetFlowTimer = Math.max(0, this.faucetFlowTimer - dt);
      this.faucetWaterStream.visible = true;
      const pulseW = 0.85 + 0.25 * Math.sin(this.elapsedVisual * 34);
      this.faucetWaterStream.scale.set(pulseW, 1, pulseW);
      if (Math.random() < 0.55) {
        this.particles.emit(3.91, 0.86, 4.0, [0x7dd3fc, 0xe0f2fe], 2, 2.4);
      }
    } else {
      this.faucetWaterStream.visible = false;
    }

    // 2. 更新门板开合、94°C 高温门缝火光外溢（未试温前透出隐约红橙门缝微光，试温/轰燃时骤亮！）与湿毛巾封堵
    for (const d of state.doors) {
      const rig = this.doorRigs.get(d.id);
      if (!rig) continue;
      rig.pivot.rotation.y = d.openProgress * 1.48;
      const hotClosed = d.isHot && !d.isOpen;
      const hotConfirmed = d.tested || Boolean(cinematic?.forceHotDoorGlow);
      rig.hotGlowRim.visible = hotClosed;
      if (hotClosed) {
        const flicker = 0.8 + 0.2 * Math.sin(this.elapsedVisual * 14 + d.x);
        rig.hotEmberMat.opacity = (hotConfirmed ? 0.94 : 0.44) * flicker;
        if (rig.hotLight) {
          rig.hotLight.intensity = (hotConfirmed ? 3.8 : 1.15) * flicker;
        }
        if (hotConfirmed && Math.random() < 0.09) {
          this.particles.emit(d.x, 0.18, d.z + 0.18, [0xff5500, 0xfacc15], 1, 1.8);
        }
      } else if (rig.hotLight) {
        rig.hotLight.intensity = 0;
      }
      rig.sealTowelMesh.visible = d.sealedWithWetTowel;
    }

    // 3. 更新 3D 体积火焰与火光位置（过场动画支持火势从 0 爆发蔓延！）
    const fireScaleMult = cinematic ? cinematic.fireScale : 1.0;
    let mainFirePos = new THREE.Vector3(9, 0.5, 0);
    for (const f of state.fires) {
      const rig = this.fireRigs.get(f.id);
      if (!rig) continue;
      const effIntensity = f.intensity * fireScaleMult;
      rig.group.visible = effIntensity > 0.01;
      if (effIntensity > 0.01) {
        mainFirePos.set(f.x, 0.5, f.z);
        rig.shaderMat.uniforms.uTime.value = this.elapsedVisual;
        rig.shaderMat.uniforms.uIntensity.value = effIntensity;
        const flicker =
          0.85 + 0.15 * Math.sin(this.elapsedVisual * 17 + f.x) + 0.1 * Math.sin(this.elapsedVisual * 29);
        rig.light.intensity = 5.5 * effIntensity * flicker;
        if (Math.random() < 0.28 * effIntensity) {
          this.particles.emit(f.x, 0.7, f.z, [0xff6b00, 0xfacc15], 1, 3.6);
        }
        // 未断总闸的带电电瓶持续爆出蓝白短路电火花，直观提示先拉配电箱总闸！
        if (f.electrical && !state.breakerCut && Math.random() < 0.14 * effIntensity) {
          this.particles.emit(f.x, 0.55, f.z, [0x38bdf8, 0xffffff, 0xfef08a], 2, 5.2);
        }
      } else {
        rig.light.intensity = 0;
      }
    }

    // 3.5 更新活体跟随 3D 室友位置（随楼梯间海拔平滑下行；室外大结局时在消防员身旁安全会合！）
    this.companionRig.group.visible =
      !previewMode && (state.companion.active || (isOutdoorShot && state.roommateWoken));
    if (this.companionRig.group.visible) {
      if (isOutdoorShot) {
        this.companionRig.group.position.set(-1.6, -2.55, 14.9);
        this.companionRig.group.rotation.y = 0.25;
        this.companionRig.bodyGroup.scale.y = 1.0;
        this.companionRig.bodyGroup.position.y = Math.abs(Math.sin(this.elapsedVisual * 4)) * 0.02;
      } else {
        const compY = getFloorElevation(state.companion.x);
        this.companionRig.group.position.set(state.companion.x, compY, state.companion.z);
        this.companionRig.group.rotation.y = state.companion.yaw;
        const targetScaleY = state.companion.crouching ? 0.64 : 1.0;
        this.companionRig.bodyGroup.scale.y += (targetScaleY - this.companionRig.bodyGroup.scale.y) * Math.min(1, dt * 8);
        this.companionRig.bodyGroup.position.y = Math.abs(Math.sin(this.elapsedVisual * 7)) * 0.04;
      }
    }

    const hz = state.fallingHazard;
    this.hazardRig.group.visible = Boolean(!previewMode && !cinematic && hz && hz.timerSec > 0);
    if (this.hazardRig.group.visible && hz) {
      this.hazardRig.group.position.set(hz.x, 0, hz.z);
      if (hz.phase === 'warning') {
        const pulse = 0.85 + 0.22 * Math.sin(this.elapsedVisual * 18);
        this.hazardRig.ring.scale.set(pulse, pulse, 1);
        this.hazardRig.ring.visible = true;
        this.hazardRig.debris.position.y = 2.85 - (1 - Math.min(1, hz.timerSec / 1.9)) * 0.45;
        this.hazardRig.debris.rotation.z = Math.sin(this.elapsedVisual * 26) * 0.14;
      } else {
        this.hazardRig.ring.visible = false;
        this.hazardRig.debris.position.y = 0.09;
        this.hazardRig.debris.rotation.set(0.15, 0.6, 0.12);
      }
    }

    // 4. 更新交互设施可见性与机械动作（消防箱玻璃门旋转打开、配电闸刀扳下与红绿灯切换、报警器状态灯）
    for (const it of state.interactables) {
      const rig = this.interactableRigs.get(it.id);
      if (!rig) continue;
      const done = it.used && it.kind !== 'balcony_window';
      // 清洁角接水盆保留自然外观（不画突兀大蓝圈），其他关键消防设施保留柔和引导脉冲环
      rig.beaconRing.visible = !done && !cinematic && it.kind !== 'water_bucket';
      if (rig.beaconRing.visible) {
        const s = 0.92 + 0.14 * Math.sin(this.elapsedVisual * 4.5);
        rig.beaconRing.scale.set(s, s, 1);
      }
      if (rig.removableMesh) {
        rig.removableMesh.visible = !it.used;
      }
      if (rig.cabinetDoorPivot) {
        const targetDoorAngle = it.cabinetOpened ? -1.78 : 0;
        rig.cabinetDoorPivot.rotation.y += (targetDoorAngle - rig.cabinetDoorPivot.rotation.y) * Math.min(1, dt * 9);
      }
      if (rig.leverPivot) {
        const targetLeverAngle = it.used ? 0.68 : -0.55;
        rig.leverPivot.rotation.x += (targetLeverAngle - rig.leverPivot.rotation.x) * Math.min(1, dt * 11);
      }
      if (rig.statusLedMat) {
        if (it.kind === 'breaker_box') {
          if (it.used) {
            rig.statusLedMat.color.setHex(0x22c55e);
            rig.statusLedMat.emissive.setHex(0x16a34a);
            rig.statusLedMat.emissiveIntensity = 1.1;
          } else {
            rig.statusLedMat.color.setHex(0xef4444);
            rig.statusLedMat.emissive.setHex(0xef4444);
            rig.statusLedMat.emissiveIntensity = 1.6 + 0.8 * Math.sin(this.elapsedVisual * 7);
          }
        } else if (it.kind === 'alarm_box') {
          rig.statusLedMat.emissiveIntensity = it.used ? 2.4 + 0.9 * Math.sin(this.elapsedVisual * 12) : 0.35;
        } else if (it.kind === 'neighbor_403') {
          rig.statusLedMat.emissiveIntensity = 1.1 + 0.85 * Math.sin(this.elapsedVisual * 8.5);
        }
      }
      if (it.kind === 'roommate' && rig.removableMesh && !it.used) {
        rig.removableMesh.position.y = Math.sin(this.elapsedVisual * 2.1) * 0.015;
      }
    }

    // 5. 更新 3D 体积翻滚浓烟云团 + 升腾黑烟柱（按 smokeCeilingY 实时下沉，底部染上真实火光反照！）
    const effSmokeY = cinematic ? cinematic.smokeY : state.smokeCeilingY;
    this.smokeCeilingMesh.position.y = Math.min(CEILING_HEIGHT - 0.14, effSmokeY + 0.42);
    this.smokeCeilingMat.uniforms.uTime.value = this.elapsedVisual;
    this.smokeCeilingMat.uniforms.uGlowPos.value.copy(mainFirePos);

    let maxFireIntensity = 0;
    for (const f of state.fires) {
      maxFireIntensity = Math.max(maxFireIntensity, f.intensity * fireScaleMult);
    }
    this.smokePuffsMat.uniforms.uTime.value = this.elapsedVisual;
    this.smokePuffsMat.uniforms.uGlowPos.value.copy(mainFirePos);
    this.smokePuffsMat.uniforms.uFireStrength.value = Math.max(0.15, maxFireIntensity);

    for (let i = 0; i < this.smokePuffMeta.length; i++) {
      const m = this.smokePuffMeta[i];
      if (m.isPlume) {
        if (maxFireIntensity < 0.08) {
          this.smokeDummy.position.set(0, -30, 0);
          this.smokeDummy.scale.set(0.001, 0.001, 0.001);
        } else {
          const cycle = (this.elapsedVisual * m.driftSpeed + m.phase) % 1;
          const py = 0.65 + cycle * (CEILING_HEIGHT - 0.85);
          const swayX = Math.sin(this.elapsedVisual * 1.4 + m.phase * 6.28) * 0.45 * cycle;
          const swayZ = Math.cos(this.elapsedVisual * 1.1 + m.phase * 6.28) * 0.35 * cycle;
          const sc = m.scale * (0.55 + cycle * 1.05) * maxFireIntensity;
          this.smokeDummy.position.set(mainFirePos.x + swayX, py, mainFirePos.z + swayZ);
          this.smokeDummy.scale.set(sc, sc * 0.9, 1);
        }
      } else {
        // 走廊浓烟云团缓慢向两端翻涌扩散，底部略微起伏在 smokeCeilingY 附近
        const driftX = Math.sin(this.elapsedVisual * 0.22 + m.phase) * 0.95;
        const bobY = Math.sin(this.elapsedVisual * 0.85 + m.phase) * 0.12;
        const py = Math.min(CEILING_HEIGHT - 0.18, effSmokeY + m.yOffset + bobY);
        const px = Math.max(-14.2, Math.min(14.2, m.baseX + driftX));
        const pulseScale = m.scale * (0.94 + 0.08 * Math.sin(this.elapsedVisual * 0.6 + m.phase));
        this.smokeDummy.position.set(px, py, m.baseZ);
        this.smokeDummy.scale.set(pulseScale, pulseScale * 0.66, 1);
      }
      this.smokeDummy.updateMatrix();
      this.smokePuffsMesh.setMatrixAt(i, this.smokeDummy.matrix);
    }
    this.smokePuffsMesh.instanceMatrix.needsUpdate = true;

    // 6. 干粉灭火器喷射清晰干粉束（从右下喷嘴向前喷射至火源，绝不挡住第一人称准星视野！）
    if (p.spraying && !previewMode) {
      const fwdX = -Math.sin(p.yaw);
      const fwdZ = -Math.cos(p.yaw);
      const rightX = Math.cos(p.yaw);
      const rightZ = -Math.sin(p.yaw);
      const sx = p.x + fwdX * 1.9 + rightX * 0.24;
      const sz = p.z + fwdZ * 1.9 + rightZ * 0.24;
      this.particles.emit(sx, Math.max(0.25, p.eyeY - 0.36), sz, [0x94a3b8, 0xcbd5e1, 0xe2e8f0], 2, 6.2);
      if (state.aimedFire?.sprayingHit) {
        const hitFire = state.fires.find((f) => f.id === state.aimedFire!.id);
        if (hitFire) {
          this.particles.emit(hitFire.x, 0.45, hitFire.z, [0xcbd5e1, 0xbae6fd], 2, 4.4);
        }
      }
    }

    // 7. 摄像机位置与第一人称视角（支持电影过场运镜与歪头翻身滚转 / 首页巡航 / 实战真第一人称）
    if (cinematic) {
      this.hands.root.visible = false;
      const tr = this.reduceMotion ? 0 : cinematic.tremble * 0.055;
      const jx = Math.sin(this.elapsedVisual * 13.7) * tr + shake.offsetX;
      const jy = Math.cos(this.elapsedVisual * 17.3) * tr * 0.8 + shake.offsetY;
      this.camera.position.set(cinematic.camPos.x + jx, cinematic.camPos.y + jy, cinematic.camPos.z + shake.offsetZ);
      this.camera.lookAt(cinematic.lookAt.x, cinematic.lookAt.y, cinematic.lookAt.z);
      if (cinematic.camRoll !== 0 && !this.reduceMotion) {
        this.camera.rotateZ(cinematic.camRoll);
      }
      this.chokeMat.uniforms.uTime.value = this.elapsedVisual;
      this.chokeMat.uniforms.uSmokeExposure.value = cinematic.chokeExposure;
      this.chokeMat.uniforms.uDangerPulse.value = Math.max(this.dangerPulse, cinematic.dangerPulse);
    } else if (previewMode) {
      this.hands.root.visible = false;
      const t = this.elapsedVisual * 0.28;
      // 在昏暗应急灯走廊里缓慢低姿滑行，远景可见熊熊火苗与荧光绿安全出口！
      const px = -5.5 + Math.sin(t) * 5.0;
      const pz = -0.2 + Math.cos(t * 0.7) * 0.7;
      this.camera.position.set(px, 1.05, pz);
      this.camera.lookAt(8.5, 0.95, -0.1);
      this.chokeMat.uniforms.uSmokeExposure.value = 0.12;
      this.chokeMat.uniforms.uDangerPulse.value = 0;
    } else {
      this.hands.root.visible = true;
      if (p.movingSpeed > 0.2 && !this.reduceMotion) {
        this.bobClock += dt * (p.crouching ? 7.5 : 10.5);
      }
      const bobY = p.movingSpeed > 0.2 && !this.reduceMotion ? Math.sin(this.bobClock) * 0.032 : 0;

      this.camera.position.set(
        p.x + shake.offsetX,
        p.floorY + p.eyeY + bobY + shake.offsetY,
        p.z + shake.offsetZ
      );
      this.camera.rotation.order = 'YXZ';
      // 血氧低于 46% 时真实模拟缺氧眩晕头部微晃感（尊重减弱动效设置）
      const dizzyRoll =
        !this.reduceMotion && p.oxygen < 46
          ? Math.sin(this.elapsedVisual * 2.3) * ((46 - p.oxygen) / 46) * 0.095
          : 0;
      this.camera.rotation.set(p.pitch, p.yaw, dizzyRoll);

      // 更新第一人称双手模型
      this.hands.wetTowelGroup.visible = p.hasWetTowel;
      const towelY = p.crouching ? -0.34 : -0.45;
      this.hands.wetTowelGroup.position.y += (towelY - this.hands.wetTowelGroup.position.y) * Math.min(1, dt * 8);

      this.hands.extinguisherGroup.visible = p.hasExtinguisher;
      const kick = p.spraying ? Math.sin(this.elapsedVisual * 55) * 0.014 : 0;
      this.hands.extinguisherGroup.position.set(0.45 + kick, -0.44 + kick, -0.78 + (p.spraying ? 0.04 : 0));

      this.hands.actionHandGroup.visible = p.handActionTimer > 0;
      if (p.handActionTimer > 0) {
        const reach = Math.sin((1 - p.handActionTimer) * Math.PI);
        this.hands.actionHandGroup.position.z = -0.68 - reach * 0.28;
        this.hands.actionHandMat.emissive.setHex(
          p.handActionType === 'test_hot' ? 0xff3b00 : p.handActionType === 'test_cool' ? 0x22c55e : 0x38bdf8
        );
        this.hands.actionHandMat.emissiveIntensity = p.handActionType === 'test_hot' ? 2.2 : 0.7;
      }

      // 第一视角烟雾窒息雾霾 + 明火热辐射红边 + 低氧心跳红边
      const lowO2Danger = p.oxygen < 42 ? ((42 - p.oxygen) / 42) * (0.45 + 0.45 * Math.sin(this.elapsedVisual * 7)) : 0;
      const heatGlow = p.heatExposure * 0.44;
      this.chokeMat.uniforms.uTime.value = this.elapsedVisual;
      this.chokeMat.uniforms.uSmokeExposure.value = p.smokeExposure;
      this.chokeMat.uniforms.uDangerPulse.value = Math.max(this.dangerPulse, lowO2Danger, heatGlow);
    }

    this.particles.update(dt);

    if (this.reduceMotion || this.lowQuality) {
      this.renderer.render(this.scene, this.camera);
    } else {
      this.composer.render();
    }

    // 独立清深度渲染第一人称双手/湿巾/灭火器，彻底杜绝穿墙穿门！
    if (this.hands.root.visible) {
      this.renderer.autoClear = false;
      this.renderer.clearDepth();
      this.renderer.render(this.viewmodelScene, this.viewmodelCamera);
      this.renderer.autoClear = true;
    }
  }

  private handleResize(): void {
    if (this.disposed) return;
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.viewmodelCamera.aspect = w / h;
    this.viewmodelCamera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    this.bloomPass.resolution.set(w, h);
  }

  public dispose(): void {
    this.disposed = true;
    this.resizeObserver.disconnect();
    this.particles.dispose();
    this.envRT.dispose();
    this.composer.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}

function enableShadowsOnGroup(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const mat = obj.material;
    const isTransparent = Array.isArray(mat)
      ? mat.some((m) => m.transparent)
      : Boolean(mat && mat.transparent);
    const isBasic = !Array.isArray(mat) && mat instanceof THREE.MeshBasicMaterial;
    if (isTransparent || isBasic) return;
    obj.receiveShadow = true;
    // 大面积水平地板/天花板只接收阴影，其余立体墙体/家具/阶梯/消防车均真实投射软阴影
    if (!(obj.geometry instanceof THREE.PlaneGeometry)) {
      obj.castShadow = true;
    }
  });
}
