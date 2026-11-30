import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { FXAAPass } from 'three/examples/jsm/postprocessing/FXAAPass.js';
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
  createCinematicPostShader,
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
  private readonly cinematicPass: ShaderPass;

  private readonly hemiLight: THREE.HemisphereLight;
  private readonly dormLamp: THREE.PointLight;
  private readonly moonLight: THREE.DirectionalLight;
  private readonly outdoorGroup: THREE.Group;
  private readonly flashlight: THREE.SpotLight;
  private readonly flashlightTarget: THREE.Object3D;
  private readonly flashlightCone: THREE.Mesh;
  private readonly envRT: THREE.WebGLRenderTarget;
  private readonly strobeLights: THREE.PointLight[] = [];
  private readonly strobeBulbs: THREE.MeshStandardMaterial[];
  private readonly strobeMistMats: THREE.ShaderMaterial[];
  private readonly ceilingFixtureMats: THREE.MeshStandardMaterial[];
  private readonly ceilingMistMats: THREE.ShaderMaterial[];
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
  private readonly mainFirePos = new THREE.Vector3(9, 0.5, 0);
  private lastDormDoorProgress = -1;
  private lastOutdoorShot = false;
  private lastRescueTruckVisible = false;
  private sprayEmitTimer = 0;
  private lastHomeIntroAct = -1;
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
  private transitionWarp = 0;
  private impactBlur = 0;
  private shutterDim = 0;
  private currentFov = 58;
  private strafeBank = 0;
  private prevPlayerX = 0;
  private prevPlayerZ = 7.6;
  private companionLastX = -2.9;
  private companionLastZ = 5.4;
  private companionStridePhase = 0;
  private elapsedVisual = 0;
  private previewClock = 0;
  private readonly camSmoothPos = new THREE.Vector3(2.6, 1.18, 1.17);
  private readonly camSmoothLook = new THREE.Vector3(16.2, 1.12, -0.18);
  private camSmoothReady = false;
  private bobClock = 0;
  private reduceMotion = false;
  private readonly lowQuality: boolean;
  private contextLost = false;
  private disposed = false;

  private readonly resizeObserver: ResizeObserver;
  private readonly handleContextLost: (e: Event) => void;

  constructor(
    container: HTMLElement,
    onTextureProgress?: (pct: number) => void,
    onContextLost?: () => void
  ) {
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
    this.handleContextLost = (e: Event) => {
      e.preventDefault();
      this.contextLost = true;
      onContextLost?.();
    };
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost, false);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.lowQuality ? 1.0 : 1.25));
    this.renderer.setSize(width, height);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    // 统一采用高效 4-tap PCFShadowMap（省去 PCFSoftShadowMap 9-tap 高填充开销，Windows 集显/独显近火灭火依然丝滑 60fps！）
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b1018);
    this.scene.fog = new THREE.FogExp2(0x161a20, 0.014);

    // 定制暗夜灾难片场 IBL 环境贴图（替代默认亮白棚拍 RoomEnvironment，开局烘焙一次、运行期 0 额外开销，金属/瓷砖反射自带冷夜+琥珀火光+绿出口氛围！）
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envScene = createCinematicCorridorEnvScene();
    this.envRT = pmrem.fromScene(envScene, 0.04);
    disposeTempScene(envScene);
    pmrem.dispose();
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.34;

    // 63° 电影级人眼自然透视（告别 72° 广角微型玩具畸变，空间比例与纵深更贴合真实世界！）
    this.camera = new THREE.PerspectiveCamera(63, width / height, 0.08, 95);
    this.scene.add(this.camera);

    // AAA FPS 独立 Viewmodel 通道：专门渲染第一人称双手/湿巾/灭火器，清除深度后叠加渲染，100% 杜绝双手或灭火器穿墙/穿门！
    this.viewmodelScene = new THREE.Scene();
    this.viewmodelScene.environment = this.envRT.texture;
    this.viewmodelScene.environmentIntensity = 0.48;
    this.viewmodelCamera = new THREE.PerspectiveCamera(64, width / height, 0.05, 10);
    const vmHemi = new THREE.HemisphereLight(0xffe9d2, 0x334155, 1.35);
    const vmKey = new THREE.DirectionalLight(0xffddb0, 0.85);
    vmKey.position.set(1.5, 2.0, 2.0);
    this.viewmodelScene.add(vmHemi, vmKey, this.viewmodelCamera);

    // 基础夜间室内补光（跳闸断电时会骤暗，突出安全出口绿光、火光与手机手电筒！）
    this.hemiLight = new THREE.HemisphereLight(0x8ba3c4, 0x262c36, 0.72);
    this.scene.add(this.hemiLight);

    // 402 寝室内应急暖灯（适配 3.65m 挑高与 10.4m 宽寝室；烘焙静态软阴影，零每帧阴影开销！）
    this.dormLamp = new THREE.PointLight(0xfff0d8, 2.65, 15.5, 1.4);
    this.dormLamp.position.set(0, CEILING_HEIGHT - 0.35, 6.2);
    this.dormLamp.castShadow = !this.lowQuality;
    this.dormLamp.shadow.mapSize.set(512, 512);
    this.dormLamp.shadow.bias = -0.0015;
    this.dormLamp.shadow.normalBias = 0.03;
    this.dormLamp.shadow.autoUpdate = false;
    this.dormLamp.shadow.needsUpdate = true;
    this.scene.add(this.dormLamp);

    // 室外夜空冷月平行光（烘焙静态室外阴影：仅初始化及切室外/消防车抵达时刷新，日常 0 阴影开销且 0 着色器重编译！）
    const moonLight = new THREE.DirectionalLight(0x93c5fd, 1.15);
    moonLight.position.set(-14, 18, 28);
    moonLight.target.position.set(0, -1, 14);
    moonLight.castShadow = !this.lowQuality;
    moonLight.shadow.mapSize.set(this.lowQuality ? 512 : 1024, this.lowQuality ? 512 : 1024);
    moonLight.shadow.camera.left = -22;
    moonLight.shadow.camera.right = 22;
    moonLight.shadow.camera.top = 14;
    moonLight.shadow.camera.bottom = -8;
    moonLight.shadow.camera.near = 6;
    moonLight.shadow.camera.far = 52;
    moonLight.shadow.bias = -0.0008;
    moonLight.shadow.normalBias = 0.04;
    moonLight.shadow.autoUpdate = false;
    moonLight.shadow.needsUpdate = true;
    this.moonLight = moonLight;
    this.scene.add(moonLight, moonLight.target);

    // 第一人称手机手电筒聚光灯（近同轴光源自带体积丁达尔光锥，关闭动态阴影避免转向/灭火时反复重绘全楼阴影导致卡顿！）
    this.flashlight = new THREE.SpotLight(0xf8fafc, 0, 22, Math.PI / 5.2, 0.52, 1.35);
    this.flashlight.position.set(0.18, -0.14, -0.12);
    this.flashlight.castShadow = false;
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

    // 东/西安全出口荧光绿地照光（适配 52m 走廊端头 ±25.2m）
    for (const ex of [-25.2, 25.2]) {
      const exitLight = new THREE.PointLight(0x22c55e, 3.4, 12, 1.55);
      exitLight.position.set(ex, 1.4, -0.1);
      this.scene.add(exitLight);
    }

    // 走廊消防应急红闪灯源（均匀照亮 52m 长走廊，保持光源数恒定零性能开销！）
    for (const sx of [-16, 0, 16]) {
      const sl = new THREE.PointLight(0xff2222, 1.8, 18, 1.55);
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
    this.outdoorGroup = arch.outdoorGroup;
    this.strobeBulbs = arch.strobeBulbs;
    this.strobeMistMats = arch.strobeMistMats;
    this.ceilingFixtureMats = arch.ceilingFixtureMats;
    this.ceilingMistMats = arch.ceilingMistMats;
    this.balconyGlassLeft = arch.balconyGlassLeft;
    this.balconyGlassRight = arch.balconyGlassRight;
    this.faucetWaterStream = arch.faucetWaterStream;
    this.deskLampShadeMat = arch.deskLampShadeMat;
    this.rescueTruckGroup = arch.rescueTruckGroup;
    this.truckRedBeacon = arch.truckRedBeacon;
    this.truckBlueBeacon = arch.truckBlueBeacon;

    // 真实分层下沉的 3D 体积翻滚浓烟系统（覆盖完整 52m 走廊！）
    this.smokeCeilingMat = createSmokeCeilingShader();
    this.smokeCeilingMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(51.8, 4.4, 48, 8),
      this.smokeCeilingMat
    );
    this.smokeCeilingMesh.rotation.x = Math.PI / 2;
    this.smokeCeilingMesh.position.set(0, CEILING_HEIGHT - 0.35, -0.1);
    this.scene.add(this.smokeCeilingMesh);

    const puffCount = 44;
    const corridorPuffCount = 38;
    const puffGeo = new THREE.PlaneGeometry(1, 1);
    const seeds = new Float32Array(puffCount);
    for (let i = 0; i < puffCount; i++) {
      const s = ((i * 0.61803398875) % 1 + 1) % 1;
      seeds[i] = s;
      const isPlume = i >= corridorPuffCount;
      if (isPlume) {
        // 6 朵从燃烧电瓶正上方升腾翻滚的黑烟柱（减半近火透明层叠过绘，画面更通透且灭火不掉帧！）
        const plumeIdx = i - corridorPuffCount;
        this.smokePuffMeta.push({
          baseX: 16.2 + Math.sin(i * 4.1) * 0.48,
          baseZ: -0.1 + Math.cos(i * 3.7) * 0.45,
          yOffset: plumeIdx / 6,
          scale: 1.0 + (plumeIdx % 3) * 0.24,
          driftSpeed: 0.22 + (plumeIdx % 3) * 0.07,
          isPlume: true,
          phase: plumeIdx / 6,
        });
      } else {
        // 38 朵铺满整条 52m 走廊顶部、随 smokeCeilingY 缓慢下压的 3D 蓬松黑烟云团
        const t = i / corridorPuffCount;
        const bx = -24.6 + t * 49.2 + Math.sin(i * 2.7) * 0.65;
        const bz = -1.55 + (((i * 7) % 11) / 10) * 2.9;
        this.smokePuffMeta.push({
          baseX: bx,
          baseZ: bz,
          yOffset: 0.22 + (i % 5) * 0.24,
          scale: 2.3 + (i % 4) * 0.42,
          driftSpeed: (i % 2 === 0 ? -1 : 1) * (0.12 + (i % 4) * 0.04),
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

    // 干粉喷射与轰燃火星对象池粒子系统（精简至 140 槽，零无效扫描与带宽浪费）
    this.particles = new ParticleBurstSystem(140);
    this.scene.add(this.particles.mesh);

    // 后期管线：半分辨率克制 Bloom -> 电影级 12-tap Vogel 散景/调色 -> ACES OutputPass -> 轻量 FXAAPass（sRGB 后抗锯齿，消除 EffectComposer 锯齿边，约 0.25ms！）
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.max(1, Math.floor(width / 2)), Math.max(1, Math.floor(height / 2))),
      0.26,
      0.52,
      0.94
    );
    this.composer.addPass(this.bloomPass);
    this.cinematicPass = new ShaderPass(createCinematicPostShader());
    this.cinematicPass.uniforms.uResolution.value.set(width, height);
    this.composer.addPass(this.cinematicPass);
    this.composer.addPass(new OutputPass());
    if (!this.lowQuality) {
      this.composer.addPass(new FXAAPass());
    }
    this.composer.setSize(width, height);

    this.feel.maxOffset.set(0.24, 0.2, 0.14);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);
  }

  public setReduceMotion(reduce: boolean): void {
    this.reduceMotion = reduce;
    this.feel.setReduceMotion(reduce);
  }

  /** 单画布电影镜头转场：径向色散 + 柔和景深呼吸 + 光学快门微压（消除任何切屏硬闪！） */
  public triggerTransitionWarp(strength = 0.68): void {
    const s = Math.min(1.0, Math.max(0, strength));
    this.shutterDim = Math.max(this.shutterDim, s * (this.reduceMotion ? 0.25 : 0.44));
    if (this.reduceMotion) return;
    this.transitionWarp = Math.max(this.transitionWarp, s);
    this.impactBlur = Math.max(this.impactBlur, s * 0.28);
  }

  /** 将主页预览轨道相位归零，使主页片头第 4 幕结尾机位与主页主相机实现 0 毫米无缝一镜到底接管 */
  public resetPreviewClock(): void {
    this.previewClock = 0;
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
      // 主起火点开启真实动态火光阴影，并节流刷新阴影立方体贴图（火光强度 60fps 闪烁，几何阴影按需刷新，省 85% 阴影开销！）
      if (idx === 0 && !this.lowQuality) {
        rig.light.castShadow = true;
        rig.light.shadow.mapSize.set(512, 512);
        rig.light.shadow.bias = -0.002;
        rig.light.shadow.normalBias = 0.03;
        rig.light.shadow.autoUpdate = false;
        rig.light.shadow.needsUpdate = true;
      }
      this.scene.add(rig.group);
      this.fireRigs.set(f.id, rig);
    });
    this.dormLamp.shadow.needsUpdate = true;
    this.lastDormDoorProgress = -1;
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
        this.transitionWarp = Math.max(this.transitionWarp, 0.92);
        this.impactBlur = Math.max(this.impactBlur, 0.78);
        this.particles.emit(ev.x, 1.3, ev.z, [0xff4500, 0xfacc15, 0xff0000], 44, 12);
      } else if (ev.type === 'elevator_trap') {
        this.feel.triggerTier('medium');
        this.dangerPulse = Math.max(this.dangerPulse, 0.85);
        this.impactBlur = Math.max(this.impactBlur, 0.48);
      } else if (ev.type === 'burn') {
        // 持续高温灼伤绝不触发 hit-stop 冻结帧或 13-tap 散景模糊，否则靠近灭火时每 0.33s 冻结一次直接手感发卡！
        this.feel.addTrauma(0.16);
        this.dangerPulse = Math.max(this.dangerPulse, 0.72);
      } else if (ev.type === 'stairwell_enter') {
        this.triggerTransitionWarp(0.42);
      } else if (ev.type === 'door_test_hot') {
        this.feel.triggerTier('small');
        this.dangerPulse = Math.max(this.dangerPulse, 0.55);
        this.particles.emit(ev.x, 1.1, ev.z, [0xff5500, 0xfbbf24], 12, 5);
      } else if (ev.type === 'fire_extinguished') {
        this.feel.triggerTier('small');
        this.particles.emit(ev.x, 0.6, ev.z, [0xf8fafc, 0xcbd5e1, 0x38bdf8], 32, 7);
      } else if (ev.type === 'wet_towel') {
        this.faucetFlowTimer = 1.65;
        this.particles.emit(4.71, 0.94, 4.0, [0x7dd3fc, 0x38bdf8, 0xe0f2fe], 24, 4.2);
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
        this.transitionWarp = Math.max(this.transitionWarp, 0.88);
        this.impactBlur = Math.max(this.impactBlur, 0.75);
        this.particles.emit(ev.x, 0.9, ev.z, [0x38bdf8, 0xffffff, 0xfacc15, 0xff4500], 46, 12);
      } else if (ev.type === 'ceiling_warn') {
        this.particles.emit(ev.x, 2.8, ev.z, [0xfacc15, 0xff6b00], 16, 4.5);
      } else if (ev.type === 'ceiling_fall') {
        this.feel.triggerTier('medium');
        this.transitionWarp = Math.max(this.transitionWarp, 0.52);
        this.impactBlur = Math.max(this.impactBlur, 0.45);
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
    cinematic?: SampledCinematicFrame,
    homeIntroTimeSec: number | null = null
  ): void {
    if (this.disposed || this.contextLost) return;

    const key = `${state.scenarioId}-${state.seed}`;
    if (key !== this.loadedScenarioKey) {
      this.rebuildScenarioObjects(state);
    }

    const dt = Math.min(0.05, Math.max(0.001, realDt));
    this.elapsedVisual += dt;
    this.dangerPulse = Math.max(0, this.dangerPulse - dt * 1.4);
    const decayFast = Math.exp(-dt * 4.8);
    this.transitionWarp *= decayFast;
    if (this.transitionWarp < 0.003) this.transitionWarp = 0;
    this.impactBlur *= Math.exp(-dt * 3.8);
    if (this.impactBlur < 0.003) this.impactBlur = 0;
    this.shutterDim *= Math.exp(-dt * 5.2);
    if (this.shutterDim < 0.003) this.shutterDim = 0;

    const homeCam =
      previewMode && homeIntroTimeSec !== null ? sampleHomeIntroCamera(homeIntroTimeSec) : null;

    const p = state.player;
    const shake = this.feel.update(dt);

    const powerOutEff = !previewMode && (cinematic ? cinematic.forcePowerOut : state.powerOut);
    const flashlightEff = !previewMode && (cinematic ? cinematic.forceFlashlight : p.flashlightOn);
    const rescueEff =
      Boolean(homeCam?.forceRescueLights) ||
      (!previewMode && (cinematic ? cinematic.forceRescueLights : state.called119));
    const isOutdoorShot = Boolean(
      (cinematic && cinematic.camPos.z > 10.3) || (homeCam && homeCam.isOutdoor)
    );
    const isHomeDormShot = Boolean(homeCam && homeCam.inDorm);

    const dormDoor = state.doors[0];
    const dormDoorCracked = Boolean(dormDoor && (dormDoor.isOpen || dormDoor.openProgress > 0.01));

    // 真实世界渐进空间雾效：室外夜空与 402 室内通透明朗，走廊随浓烟下沉缓慢渐浓（绝不一开始糊死视野！）
    if (this.scene.fog instanceof THREE.FogExp2) {
      const effSmokeForFog = cinematic
        ? cinematic.smokeY
        : homeCam
          ? homeCam.smokeY
          : state.smokeCeilingY;
      const smokeProgress = Math.max(0, Math.min(1, (3.1 - effSmokeForFog) / 1.98));
      const inCleanDorm = isHomeDormShot || (!previewMode && !cinematic && p.z > 2.25 && !dormDoorCracked);
      const targetDensity = isOutdoorShot
        ? 0.0085
        : inCleanDorm
          ? 0.0095
          : 0.013 + smokeProgress * 0.017;
      this.scene.fog.density += (targetDensity - this.scene.fog.density) * Math.min(1, dt * 3.5);
    }

    // 1. 跳闸断电动态光影切换 + IBL 环境亮度自适应 + 手机手电光束
    const targetEnv = isOutdoorShot ? 0.48 : powerOutEff ? 0.11 : 0.34;
    this.scene.environmentIntensity += (targetEnv - this.scene.environmentIntensity) * Math.min(1, dt * 6);
    const targetHemi = isOutdoorShot ? 1.15 : powerOutEff ? 0.18 : 0.74;
    const targetDorm = powerOutEff ? 0.3 : 2.65;
    this.hemiLight.intensity += (targetHemi - this.hemiLight.intensity) * Math.min(1, dt * 6);
    this.dormLamp.intensity += (targetDorm - this.dormLamp.intensity) * Math.min(1, dt * 6);

    const targetFlash = flashlightEff ? (powerOutEff ? 7.6 : 4.4) : 0;
    this.flashlight.intensity += (targetFlash - this.flashlight.intensity) * Math.min(1, dt * 14);
    this.flashlightCone.visible = flashlightEff && !cinematic && !previewMode;

    // 室内外可见性精确剔除（不增减光源数量，零着色器重编译，彻底省去走廊内绘制 65+ 室外网格开销！）
    const showOutdoor =
      isOutdoorShot ||
      isHomeDormShot ||
      (!previewMode && (p.z > 1.8 || state.balconyWindowOpen || (Math.abs(p.x) < 4.5 && dormDoorCracked)));
    this.outdoorGroup.visible = showOutdoor;

    // 402 室内/室外镜头时跳过走廊浓烟团与顶棚渲染，零损画质更流畅！
    const showCorridorSmoke =
      !isOutdoorShot &&
      !isHomeDormShot &&
      !(homeCam && homeCam.inStairwell) &&
      (Boolean(cinematic) || previewMode || p.z <= 2.35 || dormDoorCracked);
    this.smokePuffsMesh.visible = showCorridorSmoke;
    this.smokeCeilingMesh.visible = showCorridorSmoke;

    const strobeWave = this.reduceMotion
      ? 0.55
      : 0.35 + 0.65 * Math.pow(Math.sin(this.elapsedVisual * 4.2) * 0.5 + 0.5, 2);
    for (const l of this.strobeLights) {
      l.intensity = state.alarmActive ? (powerOutEff ? 1.4 + strobeWave * 3.4 : 0.8 + strobeWave * 2.4) : 0.4;
    }
    for (const m of this.strobeBulbs) {
      m.emissiveIntensity = state.alarmActive ? 0.8 + strobeWave * 2.4 : 0.45;
    }
    // 红色应急警灯菲涅尔光雾锥与警灯同步呼吸，在浓烟里切出电影级体积光束！
    const mistStrength = state.alarmActive ? (powerOutEff ? 0.055 + strobeWave * 0.125 : 0.035 + strobeWave * 0.085) : 0.015;
    for (const sm of this.strobeMistMats) {
      sm.uniforms.uOpacity.value = mistStrength;
    }
    // 走廊与 402 吸顶条形灯管随跳闸断电熄灭（带自然亮度过渡）
    const targetTubeEmit = powerOutEff ? 0.04 : 1.35;
    const targetTubeMist = powerOutEff ? 0.0 : 0.055;
    for (const fm of this.ceilingFixtureMats) {
      fm.emissiveIntensity += (targetTubeEmit - fm.emissiveIntensity) * Math.min(1, dt * 10);
    }
    for (const cm of this.ceilingMistMats) {
      cm.uniforms.uOpacity.value += (targetTubeMist - cm.uniforms.uOpacity.value) * Math.min(1, dt * 10);
    }

    // 阳台窗外红蓝消防车警灯 + 室外消防云梯车顶红蓝爆闪！
    // 光敏安全：reduceMotion 时警灯改为慢速柔和交替（< 1Hz 正弦渐变，无硬切换）
    const beaconWave = this.reduceMotion
      ? Math.sin(this.elapsedVisual * 2.2) * 0.5 + 0.5
      : Math.sin(this.elapsedVisual * 9) > 0
        ? 1
        : 0;
    const flashAlt = beaconWave > 0.5;
    const truckVisible = rescueEff || isOutdoorShot;
    this.rescueTruckGroup.visible = truckVisible;
    if ((isOutdoorShot && !this.lastOutdoorShot) || truckVisible !== this.lastRescueTruckVisible) {
      this.lastOutdoorShot = isOutdoorShot;
      this.lastRescueTruckVisible = truckVisible;
      if (showOutdoor && this.moonLight.castShadow) {
        this.moonLight.shadow.needsUpdate = true;
      }
    }
    this.truckRedBeacon.intensity = truckVisible ? 1.0 + beaconWave * 8.0 : 0;
    this.truckBlueBeacon.intensity = truckVisible ? 1.0 + (1 - beaconWave) * 8.0 : 0;
    if (rescueEff) {
      this.rescueLight.color.setHex(flashAlt ? 0xef4444 : 0x38bdf8);
      this.rescueLight.intensity = 4.6;
    } else {
      this.rescueLight.intensity = 0;
    }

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
        this.particles.emit(4.71, 0.86, 4.0, [0x7dd3fc, 0xe0f2fe], 2, 2.4);
      }
    } else {
      this.faucetWaterStream.visible = false;
    }

    // 2. 更新门板开合、94°C 高温门缝火光外溢（未试温前透出隐约红橙门缝微光，试温/轰燃时骤亮！）与湿毛巾封堵
    for (const d of state.doors) {
      const rig = this.doorRigs.get(d.id);
      if (!rig) continue;
      rig.pivot.rotation.y = d.openProgress * 1.48;
      if (d.role === 'dorm' && Math.abs(d.openProgress - this.lastDormDoorProgress) > 0.02) {
        this.lastDormDoorProgress = d.openProgress;
        this.dormLamp.shadow.needsUpdate = true;
      }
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

    // 3. 更新 3D 体积火焰与焦黑电瓶车/干粉残留（主火源静止，阴影开局烘焙一次，运行期零 6-face 立方体阴影重建卡顿！）
    const fireScaleMult = cinematic ? cinematic.fireScale : homeCam ? homeCam.fireScale : 1.0;
    const mainFirePos = this.mainFirePos;
    mainFirePos.set(16.2, 0.5, -0.1);

    for (const f of state.fires) {
      const rig = this.fireRigs.get(f.id);
      if (!rig) continue;
      const effIntensity = f.intensity * fireScaleMult;
      const burning = effIntensity > 0.01;
      // 焦黑电瓶车/鼓包锂电池与插线板始终留在走廊里，灭火后只熄灭火焰并覆上白色干粉残留！
      rig.group.visible = true;
      rig.flameGroup.visible = burning;
      rig.powderDustGroup.visible = !burning && f.extinguishable && f.intensity <= 0.01;

      rig.charredMat.emissiveIntensity = burning ? 0.25 + effIntensity * 0.72 : 0.03;
      if (rig.fairingMat) {
        rig.fairingMat.emissiveIntensity = burning ? 0.14 + effIntensity * 0.42 : 0.01;
      }
      if (rig.batteryMat) {
        rig.batteryMat.emissiveIntensity = burning ? 0.2 + effIntensity * 0.65 : 0.05;
      }
      if (rig.cordMat) {
        rig.cordMat.emissiveIntensity = state.breakerCut ? 0.04 : burning ? 0.75 : 0.16;
      }
      if (rig.stripLedMat) {
        rig.stripLedMat.emissiveIntensity = state.breakerCut ? 0.0 : burning ? 2.4 : 0.85;
      }

      if (burning) {
        mainFirePos.set(f.x, 0.5, f.z);
        rig.shaderMat.uniforms.uTime.value = this.elapsedVisual;
        rig.shaderMat.uniforms.uIntensity.value = effIntensity;
        const flicker =
          0.85 + 0.15 * Math.sin(this.elapsedVisual * 17 + f.x) + 0.1 * Math.sin(this.elapsedVisual * 29);
        rig.light.visible = true;
        rig.light.intensity = 5.5 * effIntensity * flicker;
        if (Math.random() < 0.24 * effIntensity) {
          this.particles.emit(f.x, 0.7, f.z, [0xff6b00, 0xfacc15], 1, 3.6);
        }
        // 未断总闸的带电电瓶持续爆出蓝白短路电火花，直观提示先拉配电箱总闸！
        if (f.electrical && !state.breakerCut && Math.random() < 0.12 * effIntensity) {
          this.particles.emit(f.x, 0.55, f.z, [0x38bdf8, 0xffffff, 0xfef08a], 1, 5.2);
        }
      } else {
        rig.light.intensity = 0;
        rig.light.visible = false;
      }
    }

    // 3.5 更新活体跟随 3D 室友位置（按真实水平位移驱动髋部迈步、摆臂与低姿前倾，彻底告别木桩滑行感！）
    this.companionRig.group.visible =
      !previewMode && (state.companion.active || (isOutdoorShot && state.roommateWoken));
    if (this.companionRig.group.visible) {
      if (isOutdoorShot) {
        this.companionRig.group.position.set(-1.6, -2.55, 14.9);
        this.companionRig.group.rotation.y = 0.25;
        this.companionRig.bodyGroup.scale.y = 1.0;
        this.companionRig.bodyGroup.position.y = Math.abs(Math.sin(this.elapsedVisual * 3.2)) * 0.015;
        this.companionRig.leftLegPivot.rotation.x = 0;
        this.companionRig.rightLegPivot.rotation.x = 0;
        this.companionRig.rightArmPivot.rotation.x = -0.35 + Math.sin(this.elapsedVisual * 4) * 0.12;
        this.companionRig.torsoPivot.rotation.x = 0;
      } else {
        const compY = getFloorElevation(state.companion.x);
        const movedDist = Math.hypot(
          state.companion.x - this.companionLastX,
          state.companion.z - this.companionLastZ
        );
        this.companionLastX = state.companion.x;
        this.companionLastZ = state.companion.z;
        const speedNorm = Math.min(1, movedDist / Math.max(0.001, dt * 2.8));
        if (movedDist > 0.002) {
          this.companionStridePhase += movedDist * 4.8;
        }
        const swing = Math.sin(this.companionStridePhase) * 0.62 * speedNorm;
        this.companionRig.leftLegPivot.rotation.x = swing;
        this.companionRig.rightLegPivot.rotation.x = -swing;
        this.companionRig.rightArmPivot.rotation.x = swing * 0.75;
        const targetLean = state.companion.crouching ? -0.34 : -0.08 * speedNorm;
        this.companionRig.torsoPivot.rotation.x +=
          (targetLean - this.companionRig.torsoPivot.rotation.x) * Math.min(1, dt * 9);

        this.companionRig.group.position.set(state.companion.x, compY, state.companion.z);
        this.companionRig.group.rotation.y = state.companion.yaw;
        const targetScaleY = state.companion.crouching ? 0.72 : 1.0;
        this.companionRig.bodyGroup.scale.y += (targetScaleY - this.companionRig.bodyGroup.scale.y) * Math.min(1, dt * 8);
        this.companionRig.bodyGroup.position.y = Math.abs(Math.sin(this.companionStridePhase)) * 0.042 * speedNorm;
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

    // 5. 更新 3D 体积翻滚浓烟云团 + 升腾黑烟柱（按 smokeCeilingY 实时下沉，底部染上真实火光反照；402 关门遮挡时跳过矩阵写入！）
    if (showCorridorSmoke) {
      const effSmokeY = cinematic ? cinematic.smokeY : homeCam ? homeCam.smokeY : state.smokeCeilingY;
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

      // 直接写入列主序 4×4 实例矩阵数组（零 Object3D.updateMatrix 四元数开销！）
      const matArr = this.smokePuffsMesh.instanceMatrix.array as Float32Array;
      for (let i = 0; i < this.smokePuffMeta.length; i++) {
        const m = this.smokePuffMeta[i];
        let px: number;
        let py: number;
        let pz: number;
        let sx: number;
        let sy: number;
        if (m.isPlume) {
          if (maxFireIntensity < 0.08) {
            px = 0;
            py = -30;
            pz = 0;
            sx = 0.001;
            sy = 0.001;
          } else {
            const cycle = (this.elapsedVisual * m.driftSpeed + m.phase) % 1;
            py = 0.72 + cycle * (CEILING_HEIGHT - 0.95);
            const swayX = Math.sin(this.elapsedVisual * 0.72 + m.phase * 6.28) * 0.42 * cycle;
            const swayZ = Math.cos(this.elapsedVisual * 0.58 + m.phase * 6.28) * 0.32 * cycle;
            const sc = m.scale * (0.55 + cycle * 1.0) * maxFireIntensity;
            px = mainFirePos.x + swayX;
            pz = mainFirePos.z + swayZ;
            sx = sc;
            sy = sc * 0.9;
          }
        } else {
          const driftX = Math.sin(this.elapsedVisual * 0.1 + m.phase) * 0.85;
          const bobY = Math.sin(this.elapsedVisual * 0.4 + m.phase) * 0.1;
          py = Math.min(CEILING_HEIGHT - 0.18, effSmokeY + m.yOffset + bobY);
          px = Math.max(-25.0, Math.min(25.0, m.baseX + driftX));
          pz = m.baseZ;
          const pulseScale = m.scale * (0.95 + 0.06 * Math.sin(this.elapsedVisual * 0.3 + m.phase));
          sx = pulseScale;
          sy = pulseScale * 0.66;
        }
        const o = i * 16;
        matArr[o] = sx;
        matArr[o + 1] = 0;
        matArr[o + 2] = 0;
        matArr[o + 3] = 0;
        matArr[o + 4] = 0;
        matArr[o + 5] = sy;
        matArr[o + 6] = 0;
        matArr[o + 7] = 0;
        matArr[o + 8] = 0;
        matArr[o + 9] = 0;
        matArr[o + 10] = 1;
        matArr[o + 11] = 0;
        matArr[o + 12] = px;
        matArr[o + 13] = py;
        matArr[o + 14] = pz;
        matArr[o + 15] = 1;
      }
      this.smokePuffsMesh.instanceMatrix.needsUpdate = true;
    }

    // 6. 干粉灭火器定向高压射流（45ms 限频发射 + 远离镜头近平面 1.45m 起喷，彻底消除糊镜头高过绘与卡顿！）
    if (p.spraying && !previewMode) {
      this.sprayEmitTimer += dt;
      if (this.sprayEmitTimer >= 0.045) {
        this.sprayEmitTimer = 0;
        const fwdX = -Math.sin(p.yaw);
        const fwdZ = -Math.cos(p.yaw);
        const pitchSin = Math.sin(p.pitch);
        const rightX = Math.cos(p.yaw);
        const rightZ = -Math.sin(p.yaw);
        const sx = p.x + fwdX * 1.45 + rightX * 0.26;
        const sy = Math.max(0.28, p.floorY + p.eyeY - 0.3);
        const sz = p.z + fwdZ * 1.45 + rightZ * 0.26;
        this.particles.emitJet(
          sx,
          sy,
          sz,
          fwdX,
          pitchSin - 0.14,
          fwdZ,
          [0xe2e8f0, 0xcbd5e1, 0xf8fafc],
          2,
          10.2,
          0.2
        );
        if (state.aimedFire?.sprayingHit) {
          const hitFire = state.fires.find((f) => f.id === state.aimedFire!.id);
          if (hitFire) {
            this.particles.emit(hitFire.x, 0.42, hitFire.z, [0xe2e8f0, 0xbae6fd], 1, 3.6);
          }
        }
      }
    } else {
      this.sprayEmitTimer = 0.045;
    }

    // 7. 摄像机位置、电影级动感 FOV / 侧倾与 12-tap Vogel 散景后期参数
    let postBlur = this.impactBlur;
    let postWarp = this.transitionWarp;
    let postDanger = this.dangerPulse;
    let targetFov = 63;

    if (cinematic) {
      this.hands.root.visible = false;
      this.camSmoothReady = false;
      const tr = this.reduceMotion ? 0 : cinematic.tremble * 0.055;
      const jx = Math.sin(this.elapsedVisual * 13.7) * tr + shake.offsetX;
      const jy = Math.cos(this.elapsedVisual * 17.3) * tr * 0.8 + shake.offsetY;
      this.camera.position.set(cinematic.camPos.x + jx, cinematic.camPos.y + jy, cinematic.camPos.z + shake.offsetZ);
      this.camera.lookAt(cinematic.lookAt.x, cinematic.lookAt.y, cinematic.lookAt.z);
      if (cinematic.camRoll !== 0 && !this.reduceMotion) {
        this.camera.rotateZ(cinematic.camRoll);
      }
      // 2.39:1 电影级科普短片启用 50° 电影长焦压缩透视；监控画面 68° 广角；醒来与实战无缝衔接 63°
      targetFov =
        cinematic.visualMode === 'cinema_doc'
          ? 50
          : cinematic.visualMode === 'cctv'
            ? 68
            : 63;
      postBlur = Math.max(postBlur, Math.min(1, cinematic.blurPx / 9.5));
      postDanger = Math.max(postDanger, cinematic.dangerPulse);
      this.chokeMat.uniforms.uTime.value = this.elapsedVisual;
      this.chokeMat.uniforms.uSmokeExposure.value = cinematic.chokeExposure;
      this.chokeMat.uniforms.uDangerPulse.value = 0;
    } else if (previewMode) {
      this.hands.root.visible = false;
      let tx: number;
      let ty: number;
      let tz: number;
      let lx: number;
      let ly: number;
      let lz: number;
      let shouldSnap = false;
      if (homeCam) {
        // 主页四幕电影科普片头：4 个完全不同的真实 3D 场景空间（室外校园消防车 → 402 寝室 → 混凝土楼梯间 → 52m 走廊定场）！
        if (homeCam.actIndex !== this.lastHomeIntroAct) {
          this.lastHomeIntroAct = homeCam.actIndex;
          shouldSnap = true;
        }
        tx = homeCam.pos.x;
        ty = homeCam.pos.y;
        tz = homeCam.pos.z;
        lx = homeCam.look.x;
        ly = homeCam.look.y;
        lz = homeCam.look.z;
        targetFov = homeCam.fov;
      } else {
        // 如果从非走廊幕提前按 Space 跳过进入主页，直接干净切入 52m 走廊定场机位，绝不穿墙飞过；第 4 幕自然收尾则 0 毫米无缝续接！
        if (this.lastHomeIntroAct !== -1 && this.lastHomeIntroAct !== 3) {
          shouldSnap = true;
        }
        this.lastHomeIntroAct = -1;
        // 遵循 web-3d-cinematic-polish 电影级 3/4 长走廊定场推轨镜头（从 previewClock=0 精确续接片头终帧！）
        this.previewClock += dt;
        const t = this.previewClock * 0.19;
        tx = 2.6 + Math.sin(t) * 4.4;
        tz = 0.55 + Math.cos(t * 0.75) * 0.62;
        ty = 1.18 + Math.sin(t * 1.4) * 0.06;
        lx = 16.2;
        ly = 1.12;
        lz = -0.18;
        targetFov = 58;
      }
      // 跨房间切镜瞬间干净落位（配合光学快门微压零穿墙）；同房间内电动电影摇臂指数阻尼丝滑推轨！
      if (!this.camSmoothReady || shouldSnap) {
        this.camSmoothPos.set(tx, ty, tz);
        this.camSmoothLook.set(lx, ly, lz);
        this.camSmoothReady = true;
      } else {
        const damp = 1 - Math.exp(-dt * (homeCam ? 5.2 : 4.2));
        this.camSmoothPos.x += (tx - this.camSmoothPos.x) * damp;
        this.camSmoothPos.y += (ty - this.camSmoothPos.y) * damp;
        this.camSmoothPos.z += (tz - this.camSmoothPos.z) * damp;
        this.camSmoothLook.x += (lx - this.camSmoothLook.x) * damp;
        this.camSmoothLook.y += (ly - this.camSmoothLook.y) * damp;
        this.camSmoothLook.z += (lz - this.camSmoothLook.z) * damp;
      }
      this.camera.position.copy(this.camSmoothPos);
      this.camera.lookAt(this.camSmoothLook);
      this.chokeMat.uniforms.uSmokeExposure.value = homeCam ? 0.05 : 0.06;
      this.chokeMat.uniforms.uDangerPulse.value = 0;
    } else {
      this.camSmoothReady = false;
      this.hands.root.visible = true;
      if (p.movingSpeed > 0.2 && !this.reduceMotion) {
        this.bobClock += dt * (p.crouching ? 7.2 : p.sprinting ? 12.2 : 9.6);
      }
      const bobY = p.movingSpeed > 0.2 && !this.reduceMotion ? Math.sin(this.bobClock) * (p.sprinting ? 0.042 : 0.028) : 0;

      // 计算细微侧移摄影机倾角（Steadicam 物理重量感，减弱动效时归零）
      const vx = (p.x - this.prevPlayerX) / dt;
      const vz = (p.z - this.prevPlayerZ) / dt;
      this.prevPlayerX = p.x;
      this.prevPlayerZ = p.z;
      const rightX = Math.cos(p.yaw);
      const rightZ = -Math.sin(p.yaw);
      const latSpeed = vx * rightX + vz * rightZ;
      const targetBank = this.reduceMotion ? 0 : Math.max(-0.02, Math.min(0.02, -latSpeed * 0.0058));
      this.strafeBank += (targetBank - this.strafeBank) * Math.min(1, dt * 8);

      this.camera.position.set(
        p.x + shake.offsetX,
        p.floorY + p.eyeY + bobY + shake.offsetY,
        p.z + shake.offsetZ
      );
      this.camera.rotation.order = 'YXZ';
      // 血氧低于 46% 时真实模拟缺氧眩晕头部微晃感 + 奶油光学散景柔焦（尊重减弱动效设置）
      const dizzyRoll =
        !this.reduceMotion && p.oxygen < 46
          ? Math.sin(this.elapsedVisual * 2.3) * ((46 - p.oxygen) / 46) * 0.085
          : 0;
      this.camera.rotation.set(p.pitch, p.yaw, dizzyRoll + this.strafeBank);

      // 疾跑广角推进 + 弯腰低姿聚焦 + 冲击后坐力 FOV 呼吸感
      targetFov = p.sprinting ? 66.5 : p.crouching ? 61.0 : 63.0;
      if (!this.reduceMotion) {
        targetFov += this.transitionWarp * 3.4;
      }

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

      // 第一视角烟雾窒息雾霾 + 明火热辐射红边 + 低氧光学虚焦
      const lowO2Danger = p.oxygen < 42 ? ((42 - p.oxygen) / 42) * (0.45 + 0.45 * Math.sin(this.elapsedVisual * 7)) : 0;
      const hypoxiaBlur = p.oxygen < 38 ? ((38 - p.oxygen) / 38) * 0.48 : 0;
      const heatGlow = p.heatExposure * 0.44;
      postBlur = Math.max(postBlur, hypoxiaBlur);
      postWarp = Math.max(postWarp, p.sprinting ? 0.2 : 0);
      postDanger = Math.max(postDanger, lowO2Danger, heatGlow);
      this.chokeMat.uniforms.uTime.value = this.elapsedVisual;
      this.chokeMat.uniforms.uSmokeExposure.value = p.smokeExposure;
      this.chokeMat.uniforms.uDangerPulse.value = 0;
    }

    if (Math.abs(this.currentFov - targetFov) > 0.03) {
      this.currentFov += (targetFov - this.currentFov) * Math.min(1, dt * 7);
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }

    // 同步电影后期通道参数（日常 uBlur=0 自动早退零散景开销！）
    this.cinematicPass.uniforms.uTime.value = this.elapsedVisual;
    this.cinematicPass.uniforms.uBlur.value = this.reduceMotion ? postBlur * 0.45 : postBlur;
    this.cinematicPass.uniforms.uWarp.value = this.reduceMotion ? 0 : postWarp;
    this.cinematicPass.uniforms.uShutterDim.value = this.shutterDim;
    this.cinematicPass.uniforms.uDangerPulse.value = postDanger;
    this.cinematicPass.uniforms.uGrainStrength.value = this.reduceMotion ? 0 : 0.013;

    this.particles.update(dt);

    if (this.lowQuality) {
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
    if (this.disposed || this.contextLost) return;
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.viewmodelCamera.aspect = w / h;
    this.viewmodelCamera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    this.bloomPass.resolution.set(Math.max(1, Math.floor(w / 2)), Math.max(1, Math.floor(h / 2)));
    this.cinematicPass.uniforms.uResolution.value.set(w, h);
  }

  public dispose(): void {
    this.disposed = true;
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost, false);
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

function easeInOutCubic(x: number): number {
  const t = Math.max(0, Math.min(1, x));
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function lerpNum(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * 主页四幕电影科普片头的 4 个完全独立 3D 实景空间（绝不反复在走廊远近推拉！）：
 * - ACT 1 (0.0–3.2s): 午夜校外广场全景——4 号红砖宿舍楼外立面 + 消防云梯车 + 红蓝警灯 + 现场消防员 + 星空天穹
 * - ACT 2 (3.2–6.4s): 402 寝室内部实景——书桌暖台灯、上下铺熟睡室友、东墙洗手台湿毛巾、微透火光的 402 房门
 * - ACT 3 (6.4–9.4s): 4F→1F 混凝土防烟楼梯间——沿带荧光黄防滑条的 12 级混凝土台阶平滑俯冲直望 1F 绿色推杆安全门
 * - ACT 4 (9.4–12.4s): 52 米 4F 长走廊仅在终幕出场一次，平稳落定至 (2.6, 1.18, 1.17) 与主页 0 毫米无缝接管！
 */
function sampleHomeIntroCamera(timeSec: number): {
  actIndex: number;
  pos: Vec3;
  look: Vec3;
  fov: number;
  fireScale: number;
  smokeY: number;
  isOutdoor: boolean;
  inDorm: boolean;
  inStairwell: boolean;
  forceRescueLights: boolean;
} {
  const t = Math.max(0, Math.min(12.4, timeSec));
  if (t < 3.2) {
    const p = easeInOutCubic(t / 3.2);
    return {
      actIndex: 0,
      pos: { x: lerpNum(-6.4, 5.2, p), y: lerpNum(0.85, 2.35, p), z: lerpNum(24.2, 22.4, p) },
      look: { x: lerpNum(0.6, 0.8, p), y: lerpNum(0.25, 1.35, p), z: lerpNum(14.8, 13.2, p) },
      fov: lerpNum(50, 52, p),
      fireScale: 0.65,
      smokeY: 2.8,
      isOutdoor: true,
      inDorm: false,
      inStairwell: false,
      forceRescueLights: true,
    };
  }
  if (t < 6.4) {
    const p = easeInOutCubic((t - 3.2) / 3.2);
    return {
      actIndex: 1,
      pos: { x: lerpNum(3.6, -2.0, p), y: lerpNum(1.52, 1.38, p), z: lerpNum(8.4, 6.8, p) },
      look: { x: lerpNum(-0.6, 0.4, p), y: lerpNum(1.02, 1.24, p), z: lerpNum(4.2, 2.2, p) },
      fov: lerpNum(54, 56, p),
      fireScale: 0.85,
      smokeY: 2.6,
      isOutdoor: false,
      inDorm: true,
      inStairwell: false,
      forceRescueLights: false,
    };
  }
  if (t < 9.4) {
    const p = easeInOutCubic((t - 6.4) / 3.0);
    return {
      actIndex: 2,
      pos: { x: lerpNum(26.6, 30.8, p), y: lerpNum(1.18, -1.12, p), z: lerpNum(0.32, -0.1, p) },
      look: { x: 32.42, y: lerpNum(-0.85, -1.35, p), z: -0.1 },
      fov: lerpNum(55, 58, p),
      fireScale: 0.9,
      smokeY: 2.4,
      isOutdoor: false,
      inDorm: false,
      inStairwell: true,
      forceRescueLights: false,
    };
  }
  const p = easeInOutCubic((t - 9.4) / 3.0);
  return {
    actIndex: 3,
    pos: { x: lerpNum(4.8, 2.6, p), y: lerpNum(1.24, 1.18, p), z: lerpNum(0.86, 1.17, p) },
    look: { x: 16.2, y: lerpNum(1.08, 1.12, p), z: -0.18 },
    fov: lerpNum(54, 58, p),
    fireScale: 1.0,
    smokeY: 2.45,
    isOutdoor: false,
    inDorm: false,
    inStairwell: false,
    forceRescueLights: false,
  };
}

function createCinematicCorridorEnvScene(): THREE.Scene {
  const s = new THREE.Scene();
  s.background = new THREE.Color(0x0b1220);

  // 午夜冷靛蓝顶光带（给金属管/扶手/地砖提供清冷深夜天顶反光）
  const topPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(18, 8),
    new THREE.MeshBasicMaterial({ color: 0x3b5882, side: THREE.DoubleSide })
  );
  topPanel.position.set(0, 6, 0);
  topPanel.rotation.x = Math.PI / 2;
  s.add(topPanel);

  // 远端琥珀火光反射灯片（让走廊地砖、墙裙与金属把手自然带上一抹温暖火光边缘高光！）
  const fireBounce = new THREE.Mesh(
    new THREE.PlaneGeometry(7, 5),
    new THREE.MeshBasicMaterial({ color: 0xd96b27, side: THREE.DoubleSide })
  );
  fireBounce.position.set(8, 2.2, 0);
  fireBounce.rotation.y = -Math.PI / 2;
  s.add(fireBounce);

  // 另一端荧光绿出口微弱反射带（冷暖青绿三色电影构图）
  const exitBounce = new THREE.Mesh(
    new THREE.PlaneGeometry(5, 4),
    new THREE.MeshBasicMaterial({ color: 0x1d7a4c, side: THREE.DoubleSide })
  );
  exitBounce.position.set(-8, 1.8, 0);
  exitBounce.rotation.y = Math.PI / 2;
  s.add(exitBounce);

  // 深色冷灰侧墙与暖棕地砖反射底
  const sideMat = new THREE.MeshBasicMaterial({ color: 0x1e2c3d, side: THREE.DoubleSide });
  for (const sz of [-6, 6]) {
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(18, 8), sideMat);
    wall.position.set(0, 2, sz);
    s.add(wall);
  }
  const floorPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(18, 12),
    new THREE.MeshBasicMaterial({ color: 0x241c18, side: THREE.DoubleSide })
  );
  floorPanel.position.set(0, -2, 0);
  floorPanel.rotation.x = -Math.PI / 2;
  s.add(floorPanel);

  return s;
}

function disposeTempScene(scene: THREE.Scene): void {
  scene.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry.dispose();
      if (Array.isArray(obj.material)) {
        for (const m of obj.material) m.dispose();
      } else {
        obj.material.dispose();
      }
    }
  });
}

function enableShadowsOnGroup(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const mat = obj.material;
    const isTransparent = Array.isArray(mat)
      ? mat.some((m) => m.transparent)
      : Boolean(mat && mat.transparent);
    const isBasicOrShader =
      !Array.isArray(mat) && (mat instanceof THREE.MeshBasicMaterial || mat instanceof THREE.ShaderMaterial);
    if (isTransparent || isBasicOrShader) return;
    obj.receiveShadow = true;
    // 大面积水平地板/天花板只接收阴影，其余立体墙体/家具/阶梯/消防车均真实投射软阴影
    if (!(obj.geometry instanceof THREE.PlaneGeometry)) {
      obj.castShadow = true;
    }
  });
}
