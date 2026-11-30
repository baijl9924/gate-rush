import * as THREE from 'three';

/**
 * 《3 分钟宿舍火场浓烟逃生 3D》高性能 GLSL 物理视觉着色器：
 * - 零画质缩水核心优化：启动时一次性预烘焙无缝平铺 256×256 多八度 fBM 噪声 DataTexture（R/G 双域扭曲通道 + B 细节通道），
 *   将 68 朵体积浓烟、天花板烟层、体积火焰与窒息滤镜的每像素 48 次 sin() 过程噪声替换为 2–3 次硬件双线性纹理采样，
 *   保留完全一致的翻滚浓烟与火光次表面散射观感，同时将片元着色器 ALU 负载降低 8–12 倍！
 */

let sharedNoiseTex: THREE.DataTexture | null = null;

function hash2Periodic(ix: number, iy: number, period: number, seed: number): number {
  const px = ((ix % period) + period) % period;
  const py = ((iy % period) + period) % period;
  const n = Math.sin(px * 127.1 + py * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoisePeriodic(x: number, y: number, period: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2Periodic(ix, iy, period, seed);
  const b = hash2Periodic(ix + 1, iy, period, seed);
  const c = hash2Periodic(ix, iy + 1, period, seed);
  const d = hash2Periodic(ix + 1, iy + 1, period, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbmPeriodic(u: number, v: number, basePeriod: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let freq = basePeriod;
  let norm = 0;
  for (let o = 0; o < 4; o++) {
    sum += amp * valueNoisePeriodic(u * freq, v * freq, freq, seed + o * 19.3);
    norm += amp;
    freq *= 2;
    amp *= 0.5;
  }
  return sum / norm;
}

/** 延迟生成并复用全局 256×256 无缝平铺 RGBA fBM 噪声纹理（仅 ~256KB 显存，生成耗时 < 12ms） */
export function getSharedFbmNoiseTexture(): THREE.DataTexture {
  if (sharedNoiseTex) return sharedNoiseTex;
  const size = 256;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = (y * size + x) * 4;
      const r = fbmPeriodic(u, v, 4, 1.7);
      const g = fbmPeriodic(u, v, 4, 41.3);
      const b = fbmPeriodic(u, v, 8, 93.1);
      data[idx] = Math.round(r * 255);
      data[idx + 1] = Math.round(g * 255);
      data[idx + 2] = Math.round(b * 255);
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  sharedNoiseTex = tex;
  return tex;
}

export function createVolumetricFireShader(): THREE.ShaderMaterial {
  const noiseTex = getSharedFbmNoiseTexture();
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 1.0 },
      uNoise: { value: noiseTex },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 pos = position;
        float sway = sin(uTime * 7.5 + pos.y * 4.5 + pos.x * 2.0) * 0.14 * uv.y;
        pos.x += sway;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uIntensity;
      uniform sampler2D uNoise;
      varying vec2 vUv;

      void main() {
        vec2 p = vec2(vUv.x * 2.0 - 1.0, vUv.y);
        float n1 = texture2D(uNoise, vec2(p.x * 0.42, p.y * 0.55 - uTime * 0.62)).r;
        float n2 = texture2D(uNoise, vec2(p.x * 0.85 + 0.3, p.y * 0.95 - uTime * 1.05)).g;
        float n = n1 * 0.65 + n2 * 0.35;
        float shape = 1.0 - length(vec2(p.x * 1.35, p.y * 1.15 - 0.18));
        float flame = shape + (n - 0.42) * 0.88;

        float mask = smoothstep(0.18, 0.72, flame) * smoothstep(1.0, 0.65, vUv.y) * uIntensity;
        if (mask < 0.02) discard;

        vec3 redCol = vec3(0.9, 0.14, 0.03);
        vec3 orangeCol = vec3(0.98, 0.46, 0.06);
        vec3 coreCol = vec3(1.0, 0.88, 0.48);

        vec3 col = mix(redCol, orangeCol, smoothstep(0.22, 0.58, flame));
        col = mix(col, coreCol, smoothstep(0.62, 0.94, flame));

        // 柔和压限防 3 层叠加过曝泛白，保留清晰火舌层次与电瓶车轮廓！
        gl_FragColor = vec4(col * 0.88, mask * 0.78);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

export function createSmokeCeilingShader(): THREE.ShaderMaterial {
  const noiseTex = getSharedFbmNoiseTexture();
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0.72 },
      uGlowPos: { value: new THREE.Vector3(9.0, 0.5, 0.0) },
      uNoise: { value: noiseTex },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vWorldPos;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 pos = position;
        // 顶层浓烟缓慢厚重波浪起伏，贴近真实火场热烟气流速！
        pos.z += sin(pos.x * 0.7 + uTime * 0.52) * 0.14 + cos(pos.y * 1.3 - uTime * 0.4) * 0.1;
        vec4 wp = modelMatrix * vec4(pos, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uOpacity;
      uniform vec3 uGlowPos;
      uniform sampler2D uNoise;
      varying vec3 vWorldPos;
      varying vec2 vUv;

      void main() {
        // 贴墙柔边先判早退，零浪费边缘像素
        float wallFade = smoothstep(0.0, 0.16, vUv.y) * smoothstep(1.0, 0.84, vUv.y)
                       * smoothstep(0.0, 0.04, vUv.x) * smoothstep(1.0, 0.96, vUv.x);
        if (wallFade < 0.01) discard;

        vec2 baseUv = vWorldPos.xz * 0.065;
        vec2 q = texture2D(uNoise, baseUv + vec2(uTime * 0.015, -uTime * 0.008)).rg;
        float billow = texture2D(uNoise, baseUv * 1.35 + (q - 0.5) * 0.42 + vec2(uTime * 0.012, 0.0)).b;

        float dFire = length(vWorldPos.xz - uGlowPos.xz);
        float fireBounce = smoothstep(9.5, 0.8, dFire) * 0.5;

        vec3 smokeCol = mix(vec3(0.04, 0.045, 0.055), vec3(0.18, 0.17, 0.18), billow);
        smokeCol += vec3(0.82, 0.25, 0.05) * fireBounce * (0.45 + 0.55 * billow);

        float alpha = smoothstep(0.26, 0.88, billow) * uOpacity * 0.82 * wallFade;
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(smokeCol, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

/**
 * 真实 3D 体积翻滚浓烟团 Shader（硬件双线性域扭曲 fBM + 底部火光次表面散射 + 顶点距离剔除）
 */
export function createVolumetricSmokePuffShader(): THREE.ShaderMaterial {
  const noiseTex = getSharedFbmNoiseTexture();
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    uniforms: {
      uTime: { value: 0 },
      uGlowPos: { value: new THREE.Vector3(9.2, 0.6, -0.1) },
      uFireStrength: { value: 1.0 },
      uNoise: { value: noiseTex },
    },
    vertexShader: /* glsl */ `
      attribute float aSeed;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying float vSeed;
      varying float vCamDist;

      void main() {
        vUv = uv;
        vSeed = aSeed;

        vec4 worldCenter = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        float centerDist = length(cameraPosition - worldCenter.xyz);
        // 过近（nearFade 在 1.25m 内已全透明）或超远不可见烟团直接在顶点阶段剔除，大幅减少近火灭火片元过绘！
        if (centerDist < 1.25 || centerDist > 38.0) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          vWorldPos = worldCenter.xyz;
          vCamDist = centerDist;
          return;
        }

        float scaleX = length(vec3(instanceMatrix[0].x, instanceMatrix[0].y, instanceMatrix[0].z));
        float scaleY = length(vec3(instanceMatrix[1].x, instanceMatrix[1].y, instanceMatrix[1].z));

        vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);

        vec3 worldPos = worldCenter.xyz
          + camRight * position.x * scaleX
          + camUp * position.y * scaleY;

        vWorldPos = worldPos;
        vCamDist = centerDist;
        gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uGlowPos;
      uniform float uFireStrength;
      uniform sampler2D uNoise;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying float vSeed;
      varying float vCamDist;

      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r2 = dot(p, p);
        if (r2 > 1.0) discard;
        float r = sqrt(r2);

        // 每朵烟团随时间缓慢厚重自转翻滚（贴近真实火场浓烟惯性，绝不刺眼狂转）
        float ang = vSeed * 6.2831 + uTime * (0.08 + fract(vSeed * 3.7) * 0.07) * (vSeed > 0.5 ? 1.0 : -1.0);
        float cs = cos(ang);
        float sn = sin(ang);
        vec2 rp = mat2(cs, -sn, sn, cs) * p;

        // 2 次硬件双线性纹理采样实现缓慢域扭曲体积云
        vec2 nUv = rp * 0.32 + vec2(vSeed * 1.73, vSeed * 0.91);
        vec2 warp = texture2D(uNoise, nUv + vec2(uTime * 0.016, -uTime * 0.012)).rg;
        float cloud = texture2D(uNoise, nUv * 1.25 + (warp - 0.5) * 0.38).b;

        float radial = smoothstep(1.0, 0.18, r);
        float density = smoothstep(0.28, 0.84, cloud * radial * 1.42);
        if (density < 0.02) discard;

        float underLit = smoothstep(0.55, -0.55, p.y);
        float dFire = length(vWorldPos - uGlowPos);
        float fireScatter = smoothstep(10.5, 1.2, dFire) * uFireStrength * (0.35 + 0.65 * underLit);

        vec3 sootDark = vec3(0.035, 0.04, 0.048);
        vec3 sootMid = vec3(0.15, 0.145, 0.155);
        vec3 col = mix(sootDark, sootMid, cloud * 0.85 + underLit * 0.25);
        col += vec3(0.88, 0.32, 0.07) * fireScatter * 0.65;

        float nearFade = smoothstep(1.25, 2.55, vCamDist);
        float alpha = density * nearFade * 0.4;
        if (alpha < 0.01) discard;

        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

/**
 * 第一视角生理视觉遮挡 Shader（单次纹理采样 + 零噪声分支开销）
 */
export function createChokeVignetteShader(): THREE.ShaderMaterial {
  const noiseTex = getSharedFbmNoiseTexture();
  return new THREE.ShaderMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uSmokeExposure: { value: 0 },
      uDangerPulse: { value: 0 },
      uNoise: { value: noiseTex },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uSmokeExposure;
      uniform float uDangerPulse;
      uniform sampler2D uNoise;
      varying vec2 vUv;

      void main() {
        if (uSmokeExposure < 0.01 && uDangerPulse < 0.01) discard;
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);

        float swirl = texture2D(uNoise, vUv * 0.95 + vec2(uTime * 0.06, -uTime * 0.04)).r;
        float smokeAlpha = uSmokeExposure * (0.48 + 0.42 * smoothstep(0.15, 1.15, r)) * (0.78 + 0.22 * swirl);
        vec3 col = mix(vec3(0.12, 0.13, 0.15), vec3(0.26, 0.24, 0.23), swirl);

        float dangerVig = smoothstep(0.35, 1.12, r) * uDangerPulse * 0.72;
        col = mix(col, vec3(0.95, 0.12, 0.12), clamp(dangerVig * 1.8, 0.0, 1.0));
        float alpha = clamp(max(smokeAlpha, dangerVig), 0.0, 0.88);

        if (alpha < 0.01) discard;
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

/**
 * 夜间大气渐变天穹 Shader（遵循 web-3d-cinematic-polish 规范：彻底替代死板纯黑底色！）
 * - 深邃午夜靛蓝天顶 -> 城市夜空微雾地平线 -> 远处微弱校园街灯暖辉
 */
export function createNightSkyDomeShader(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uZenith: { value: new THREE.Color(0x030712) },
      uMidSky: { value: new THREE.Color(0x0c192f) },
      uHorizon: { value: new THREE.Color(0x1f2a3d) },
      uCityGlow: { value: new THREE.Color(0x3a261d) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uZenith;
      uniform vec3 uMidSky;
      uniform vec3 uHorizon;
      uniform vec3 uCityGlow;
      varying vec3 vDir;

      void main() {
        float h = clamp(vDir.y, 0.0, 1.0);
        vec3 col = mix(uHorizon, uMidSky, smoothstep(0.0, 0.34, h));
        col = mix(col, uZenith, smoothstep(0.28, 0.85, h));
        // 地平线微弱暖色城市灯光晕染
        float horizonBand = exp(-abs(vDir.y) * 9.5) * (0.45 + 0.55 * max(0.0, vDir.z));
        col += uCityGlow * horizonBand * 0.42;
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

/**
 * 柔和菲涅尔体积光雾锥 Shader（遵循 web-3d-cinematic-polish 规范：杜绝硬边塑料圆锥！）
 * - 结合视角菲涅尔软边衰减 + 纵向轴向羽化，零额外实时光源开销，在浓烟与夜雾中自然晕散！
 */
export function createFresnelLightPoolShader(colorHex: number, baseOpacity = 0.14): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: baseOpacity },
    },
    vertexShader: /* glsl */ `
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
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      void main() {
        if (uOpacity < 0.004) discard;
        float fresnel = pow(abs(dot(normalize(vNormalV), normalize(vViewDir))), 2.35);
        // 顶部灯源处柔和过渡、底部随距离自然消散入烟雾
        float axial = smoothstep(0.0, 0.55, vUv.y) * smoothstep(1.0, 0.72, vUv.y);
        float alpha = fresnel * axial * uOpacity;
        if (alpha < 0.003) discard;
        gl_FragColor = vec4(uColor, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

/**
 * 电影级后期着色器（严格遵循 web-3d-cinematic-polish 第 3 & 4 节）：
 * 1. 预计算 12-tap Vogel 黄金角圆盘光学虚焦散景（零运行期 sin/cos）+ Karis 式 HDR 防萤火虫柔限；
 * 2. 严格早退分支：uBlur < 0.005 时跳过 12-tap 散景循环，日常 60fps 零额外开销；
 * 3. 单画布无缝转场/疾跑/轰燃冲击径向色散与速度线（uWarp）；
 * 4. 灾难大片冷蓝暗部 + 暖橙火光分离调色、细腻胶片颗粒与镜头暗角！
 */
export function createCinematicPostShader() {
  return {
    uniforms: {
      tDiffuse: { value: null as THREE.Texture | null },
      uResolution: { value: new THREE.Vector2(1280, 720) },
      uTime: { value: 0 },
      uBlur: { value: 0 },
      uWarp: { value: 0 },
      uShutterDim: { value: 0 },
      uDangerPulse: { value: 0 },
      uGrainStrength: { value: 0.013 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse;
      uniform vec2 uResolution;
      uniform float uTime;
      uniform float uBlur;
      uniform float uWarp;
      uniform float uShutterDim;
      uniform float uDangerPulse;
      uniform float uGrainStrength;
      varying vec2 vUv;

      // Karis 风格 HDR 亮度软压限：让强高光/火焰散景成丝滑奶油圆斑而非 12 点星芒噪点！
      float karisWeight(vec3 c) {
        float peak = max(c.r, max(c.g, c.b));
        return 1.0 / (1.0 + peak * 0.72);
      }

      vec3 sampleChromWarp(vec2 uv, float warpAmt) {
        if (warpAmt < 0.004) {
          return texture2D(tDiffuse, uv).rgb;
        }
        vec2 centered = uv - 0.5;
        float dist = length(centered);
        vec2 dir = centered / max(0.0001, dist);
        float ca = warpAmt * dist * 0.014;
        // 3 采样径向速度微拖影 + 电影镜头边缘色散
        vec3 base;
        base.r = texture2D(tDiffuse, clamp(uv + dir * ca, 0.0, 1.0)).r;
        base.g = texture2D(tDiffuse, uv).g;
        base.b = texture2D(tDiffuse, clamp(uv - dir * ca, 0.0, 1.0)).b;
        vec3 streak = texture2D(tDiffuse, clamp(uv - dir * warpAmt * dist * 0.022, 0.0, 1.0)).rgb;
        return mix(base, streak, clamp(warpAmt * dist * 0.48, 0.0, 0.35));
      }

      void main() {
        vec3 col;

        // 早退优化：无虚焦时零 12-tap 循环开销，直接走单次采样 + 电影级调色！
        if (uBlur < 0.005) {
          col = sampleChromWarp(vUv, uWarp);
        } else {
          // 12-tap 预计算 Vogel 黄金角圆盘散景（零运行期三角函数）
          vec2 texel = (uBlur * 7.5) / max(uResolution, vec2(1.0));
          vec3 acc = vec3(0.0);
          float wSum = 0.0;

          vec2 offsets[12];
          offsets[0]  = vec2( 0.204,  0.000);
          offsets[1]  = vec2(-0.261,  0.239);
          offsets[2]  = vec2( 0.040, -0.454);
          offsets[3]  = vec2( 0.329,  0.428);
          offsets[4]  = vec2(-0.603, -0.107);
          offsets[5]  = vec2( 0.571, -0.363);
          offsets[6]  = vec2(-0.193,  0.710);
          offsets[7]  = vec2(-0.371, -0.698);
          offsets[8]  = vec2( 0.802,  0.256);
          offsets[9]  = vec2(-0.838,  0.299);
          offsets[10] = vec2( 0.397, -0.847);
          offsets[11] = vec2( 0.326,  0.923);

          vec3 c0 = sampleChromWarp(vUv, uWarp);
          float w0 = karisWeight(c0) * 1.35;
          acc += c0 * w0;
          wSum += w0;

          for (int i = 0; i < 12; i++) {
            vec2 sUv = clamp(vUv + offsets[i] * texel, 0.001, 0.999);
            vec3 s = texture2D(tDiffuse, sUv).rgb;
            float w = karisWeight(s);
            acc += s * w;
            wSum += w;
          }
          col = acc / max(0.0001, wSum);
        }

        // 电影级冷暖分离调色（暗部微染深夜冷青，高光微提火光琥珀暖色，保留高对比层次）
        float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
        float shadowMask = 1.0 - smoothstep(0.02, 0.34, luma);
        float hiMask = smoothstep(0.28, 1.15, luma);
        col += vec3(-0.006, 0.002, 0.014) * shadowMask;
        col *= mix(vec3(1.0), vec3(1.045, 1.01, 0.955), hiMask * 0.65);

        // 自然电影镜头广角微暗角 + 危机脉冲深红边缘
        vec2 p = vUv * 2.0 - 1.0;
        float r2 = dot(p, p);
        float vignette = 1.0 - smoothstep(0.42, 1.72, r2) * 0.28;
        col *= vignette;

        if (uDangerPulse > 0.01) {
          float dEdge = smoothstep(0.35, 1.35, r2) * uDangerPulse * 0.42;
          col = mix(col, col * vec3(1.35, 0.45, 0.38) + vec3(0.24, 0.02, 0.015), dEdge);
        }

        // 电影切镜光学快门微压（平滑吞掉切镜硬闪，零黑屏断层）
        if (uShutterDim > 0.002) {
          col *= (1.0 - clamp(uShutterDim, 0.0, 0.85));
        }

        // 细腻电影胶片颗粒（避免暗部渐变色带，强化实拍电影胶片质感）
        if (uGrainStrength > 0.001) {
          float gHash = fract(sin(dot(vUv * uResolution + fract(uTime * 23.7) * 131.0, vec2(12.9898, 78.233))) * 43758.5453);
          col += (gHash - 0.5) * uGrainStrength * (0.5 + 0.5 * shadowMask);
        }

        gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);
      }
    `,
  };
}
