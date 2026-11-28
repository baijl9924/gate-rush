import * as THREE from 'three';

/**
 * 1. 潮汐电动车通道流动能量箭头 GLSL 着色器
 * 严格遵循 threejs-shaders 规范：不重声明内置矩阵，片元结尾包含 tonemapping & colorspace chunks。
 */
export function createTidalLaneShader(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uActive: { value: 0 }, // 0..1 平滑阻尼激活权重
      uDir: { value: -1 }, // -1 进校(北), +1 离校(南)
      uColorA: { value: new THREE.Color(0x059669) },
      uColorB: { value: new THREE.Color(0x34d399) },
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
      uniform float uActive;
      uniform float uDir;
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      varying vec2 vUv;

      void main() {
        // 横向对称坐标（中心 0，两侧 0.5）
        float cx = abs(vUv.x - 0.5) * 2.0;

        // 关闭态：柔和中性灰车道底色
        vec3 closedCol = vec3(0.18, 0.22, 0.28);
        float closedAlpha = 0.22;

        // 开启态：沿行驶方向流动的 V 形能量箭头
        float flowCoord = vUv.y * 14.0 + uTime * 3.8 * uDir + cx * 0.85;
        float chevronBand = fract(flowCoord);
        float chevron = smoothstep(0.18, 0.34, chevronBand) * (1.0 - smoothstep(0.52, 0.68, chevronBand));
        // 边缘发光导轨
        float rail = smoothstep(0.82, 0.96, cx);
        float shimmer = 0.85 + 0.15 * sin(uTime * 4.0 + vUv.y * 10.0);

        vec3 activeCol = mix(uColorA, uColorB, clamp(chevron * 0.95 + rail * 0.7, 0.0, 1.0)) * shimmer;
        float activeAlpha = clamp(0.24 + chevron * 0.52 + rail * 0.48, 0.0, 0.88);

        vec3 finalCol = mix(closedCol, activeCol, uActive);
        float finalAlpha = mix(closedAlpha, activeAlpha, uActive);

        gl_FragColor = vec4(finalCol, finalAlpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

/**
 * 2. 拥堵车道斜纹预警全息 GLSL 着色器（呼吸频率 < 2Hz，符合 WCAG 2.3.1 光敏安全标准）
 */
export function createCongestionHazardShader(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0 }, // 0..1 拥堵强度
      uReduceFlash: { value: 0 }, // 无障碍减闪开关
      uColorHot: { value: new THREE.Color(0xef4444) },
      uColorWarn: { value: new THREE.Color(0xf97316) },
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
      uniform float uIntensity;
      uniform float uReduceFlash;
      uniform vec3 uColorHot;
      uniform vec3 uColorWarn;
      varying vec2 vUv;

      void main() {
        if (uIntensity <= 0.01) discard;

        // 缓慢滚动的斜向警示条纹
        float diag = fract((vUv.x * 7.0 + vUv.y * 3.0) - uTime * 0.65);
        float stripe = smoothstep(0.35, 0.45, diag) * (1.0 - smoothstep(0.72, 0.82, diag));

        // 四周边框柔和亮线
        float edgeX = smoothstep(0.42, 0.5, abs(vUv.x - 0.5));
        float edgeY = smoothstep(0.45, 0.5, abs(vUv.y - 0.5));
        float border = max(edgeX, edgeY);

        // 柔和呼吸（最高约 1.4Hz；开启减闪后保持稳定静态染色）
        float breath = mix(0.72 + 0.28 * sin(uTime * 4.4), 0.88, uReduceFlash);

        vec3 col = mix(uColorWarn, uColorHot, clamp(stripe * 0.8 + border * 0.5, 0.0, 1.0));
        float alpha = (0.16 + stripe * 0.24 + border * 0.34) * breath * uIntensity;

        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

/**
 * 3. 径向脉冲能量环 GLSL 着色器（用于校巴绿波信标、校园橘猫点击圈、保安大叔哨声波纹）
 */
export function createPulseRingShader(
  hexColor: number,
  speed = 1.6,
  rings = 2.0
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(hexColor) },
      uSpeed: { value: speed },
      uRings: { value: rings },
      uOpacity: { value: 0.95 },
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
      uniform vec3 uColor;
      uniform float uSpeed;
      uniform float uRings;
      uniform float uOpacity;
      varying vec2 vUv;

      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0 || r < 0.22) discard;

        // 外扩涟漪波纹 + 外圈实心定位环
        float wave = fract(r * uRings - uTime * uSpeed);
        float pulseRing = smoothstep(0.62, 0.86, wave) * (1.0 - smoothstep(0.88, 0.99, wave));
        float outerRim = smoothstep(0.78, 0.9, r) * (1.0 - smoothstep(0.92, 1.0, r));
        float fadeOut = 1.0 - smoothstep(0.55, 1.0, r);

        float alpha = (pulseRing * 0.65 * fadeOut + outerRim * 0.95) * uOpacity;
        if (alpha <= 0.01) discard;

        gl_FragColor = vec4(uColor * (1.0 + outerRim * 0.35), alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

/**
 * 4. 下雨天路面水圈涟漪 GLSL 着色器
 */
export function createRainRippleShader(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(0xbae6fd) },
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
      uniform vec3 uColor;
      varying vec2 vUv;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      void main() {
        vec2 grid = vUv * vec2(12.0, 5.0);
        vec2 cell = floor(grid);
        vec2 f = fract(grid) - 0.5;

        float rnd = hash21(cell);
        float t = fract(uTime * 0.85 + rnd);
        float d = length(f);
        float radius = t * 0.45;
        float ring = smoothstep(0.055, 0.0, abs(d - radius)) * (1.0 - t);

        float alpha = ring * 0.36;
        if (alpha < 0.01) discard;

        gl_FragColor = vec4(uColor, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

/**
 * 5. 天空渐变穹顶 GLSL 着色器（晨曦太阳光晕 + 缓动流云 + 三套天气氛围）
 */
export function createSkyDomeShader(
  topHex: number,
  horizonHex: number,
  sunHex = 0xfff3c4,
  sunDir = new THREE.Vector3(0.55, 0.34, -0.76).normalize()
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uTopColor: { value: new THREE.Color(topHex) },
      uHorizonColor: { value: new THREE.Color(horizonHex) },
      uSunColor: { value: new THREE.Color(sunHex) },
      uSunDir: { value: sunDir.clone() },
      uSunStrength: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vLocalPos;
      void main() {
        vLocalPos = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uTopColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;
      uniform float uSunStrength;
      varying vec3 vLocalPos;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash(i);
        float b = hash(i + vec2(1.0, 0.0));
        float c = hash(i + vec2(0.0, 1.0));
        float d = hash(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      void main() {
        vec3 dir = normalize(vLocalPos);
        float h = clamp(dir.y * 1.65, 0.0, 1.0);
        vec3 col = mix(uHorizonColor, uTopColor, smoothstep(0.0, 1.0, h));

        // 柔和流云剪影
        if (dir.y > 0.04) {
          vec2 cloudUv = dir.xz / (dir.y + 0.32) * 1.4 + vec2(uTime * 0.012, uTime * 0.005);
          float n = noise(cloudUv) * 0.65 + noise(cloudUv * 2.2) * 0.35;
          float cloudMask = smoothstep(0.56, 0.82, n) * smoothstep(0.04, 0.25, dir.y);
          col = mix(col, mix(uHorizonColor, vec3(1.0), 0.72), cloudMask * 0.34);
        }

        // 晨曦太阳光晕与软盘
        float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
        float sunDisc = smoothstep(0.9965, 0.9992, sunDot);
        float sunGlow = pow(sunDot, 14.0) * 0.42 + pow(sunDot, 80.0) * 0.55;
        col += uSunColor * (sunDisc * 1.4 + sunGlow) * uSunStrength;

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

/**
 * 6. 晨曦体积光柱（丁达尔效应）GLSL 着色器，营造站在南门口迎着早八朝阳的临场感
 */
export function createGodRayShader(hexColor: number, opacity = 0.2): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(hexColor) },
      uOpacity: { value: opacity },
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
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;

      void main() {
        // 顶部强、底部自然消散，左右柔和羽化
        float edgeX = 1.0 - abs(vUv.x - 0.5) * 2.0;
        float horizFade = pow(clamp(edgeX, 0.0, 1.0), 1.8);
        float vertFade = smoothstep(0.0, 0.45, vUv.y) * (1.0 - smoothstep(0.75, 1.0, vUv.y));
        float rays = 0.72 + 0.28 * sin(vUv.x * 16.0 + uTime * 0.45);
        float alpha = horizFade * vertFade * rays * uOpacity;
        if (alpha < 0.005) discard;
        gl_FragColor = vec4(uColor, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}
