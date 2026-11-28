import * as THREE from 'three';

/**
 * 《光速 Token：算力突围 3D》音频律动 GLSL 着色器套件：
 * 1. createFiberBusShader：赛博 GPU 光纤电路主板通道（随音乐底鼓 uBeatPulse 脉冲发光 + 光子流 + 电弧水圈）
 * 2. createCyberSkyShader：深空赛博星河 + 律动量子核心日环 + 全息极光带
 * 3. createGodRayShader：量子光柱
 * 4. createSpeedLinesShader：第一视角极速放射状量子速度线 + 过载红光警示
 * 5. createTelegraphChevronShader：Bug 无人机变道前全息预警箭头
 */

export function createFiberBusShader(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uScrollZ: { value: 0 },
      uRoadTint: { value: new THREE.Color(0x09131c) },
      uGridColor: { value: new THREE.Color(0x10b981) },
      uSecondaryColor: { value: new THREE.Color(0x22d3ee) },
      uBeatPulse: { value: 0 }, // 0..1 实时同步 Synthwave 底鼓律动！
      uBoostIntensity: { value: 0 },
      uRainIntensity: { value: 0 },
      uFinishDist: { value: 2200 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uScrollZ;
      uniform vec3 uRoadTint;
      uniform vec3 uGridColor;
      uniform vec3 uSecondaryColor;
      uniform float uBeatPulse;
      uniform float uBoostIntensity;
      uniform float uRainIntensity;
      uniform float uFinishDist;
      varying vec2 vUv;
      varying vec3 vWorldPos;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      void main() {
        float x = vWorldPos.x;
        float zWorld = uScrollZ - vWorldPos.z;

        // 深邃黑曜石硅片 PCB 基底 + 细微电路噪格
        vec2 chipCell = floor(vec2(x * 1.25, zWorld * 0.5));
        float cellTone = hash21(chipCell);
        vec3 col = uRoadTint * (0.85 + cellTone * 0.28);

        // 音频律动横向光纤扫频波（每一拍底鼓都会沿赛道激发出霓虹波纹！）
        float crossGrid = smoothstep(0.08, 0.015, abs(fract(zWorld * 0.25) - 0.5));
        float beatWave = sin(zWorld * 0.35 - uTime * 8.0) * 0.5 + 0.5;
        col += uGridColor * crossGrid * (0.16 + uBeatPulse * 0.38 + beatWave * 0.08);

        // 4 条光纤子通道边界激光导轨 (x = -3.2, 0.0, +3.2)
        float centerGlow = smoothstep(0.14, 0.02, abs(x));
        float sideDivider = smoothstep(0.10, 0.02, abs(abs(x) - 3.2));
        float dashPulse = 0.55 + 0.45 * sin(zWorld * 0.65 - uTime * 9.0);
        col += mix(uGridColor, uSecondaryColor, 0.5) * centerGlow * (0.75 + uBeatPulse * 0.55);
        col += uSecondaryColor * sideDivider * dashPulse * (0.52 + uBoostIntensity * 0.45);

        // 每条通道中央流动的光子数据包微光
        float laneCenter = abs(mod(x + 6.4, 3.2) - 1.6);
        float traceLine = smoothstep(0.08, 0.01, laneCenter);
        float packet = smoothstep(0.76, 0.99, fract(zWorld * 0.065 - uTime * 1.15 + floor((x + 6.4) / 3.2) * 0.27));
        col += uGridColor * traceLine * (0.12 + packet * (0.65 + uBoostIntensity * 0.7));

        // 两侧高能霓虹光纤护栏边缘 (x = +-6.16)
        float edgeGlow = smoothstep(0.32, 0.04, abs(abs(x) - 6.16));
        vec3 railCol = mix(uGridColor, uSecondaryColor, 0.45 + 0.55 * sin(zWorld * 0.3 - uTime * 5.0));
        col += railCol * edgeGlow * (1.1 + uBeatPulse * 0.65 + uBoostIntensity * 0.9);

        // 超频加速时全通道霓虹引导 V 形光箭
        if (uBoostIntensity > 0.05) {
          float chevY = fract(zWorld * 0.09 - uTime * 0.6);
          float chevShape = abs(abs(x) * 0.11 + chevY - 0.55);
          float chev = smoothstep(0.075, 0.015, chevShape) * smoothstep(5.9, 1.2, abs(x));
          col += uSecondaryColor * chev * uBoostIntensity * 0.48;
        }

        // 终点 HTTP 200 OK 霓虹冲刺格栅线
        float distToFinish = abs(zWorld - uFinishDist);
        if (distToFinish < 2.4) {
          float cx = floor((x + 6.4) * 1.25);
          float cz = floor((zWorld - (uFinishDist - 2.4)) * 1.25);
          float check = mod(cx + cz, 2.0);
          col = mix(vec3(0.04, 0.09, 0.14), vec3(0.48, 0.95, 0.25) * 1.25, check);
        }

        // 第 2 关赛博电弧数据雨：镜面电路板水圈电弧涟漪
        if (uRainIntensity > 0.02) {
          vec2 cell = floor(vec2(x * 0.85, zWorld * 0.85));
          vec2 local = fract(vec2(x * 0.85, zWorld * 0.85)) - 0.5;
          float phase = fract(uTime * 1.45 + hash21(cell) * 6.28);
          float ring = smoothstep(0.055, 0.0, abs(length(local) - phase * 0.46)) * (1.0 - phase);
          col += mix(uSecondaryColor, vec3(0.92, 0.48, 1.0), 0.5) * ring * uRainIntensity * 0.72;
        }

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

export function createCyberSkyShader(
  topHex: string,
  bottomHex: string,
  accentHex = '#76b900'
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTopColor: { value: new THREE.Color(topHex) },
      uBottomColor: { value: new THREE.Color(bottomHex) },
      uAccentColor: { value: new THREE.Color(accentHex) },
      uTime: { value: 0 },
      uBeatPulse: { value: 0 },
      uCoreDir: { value: new THREE.Vector3(0.0, 0.19, -0.98).normalize() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTopColor;
      uniform vec3 uBottomColor;
      uniform vec3 uAccentColor;
      uniform float uTime;
      uniform float uBeatPulse;
      uniform vec3 uCoreDir;
      varying vec3 vDir;

      float hash2(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y * 1.25 + 0.14, 0.0, 1.0);
        vec3 col = mix(uBottomColor, uTopColor, smoothstep(0.0, 0.82, h));

        // 远景数字星尘矩阵
        if (d.y > 0.08) {
          vec2 starGrid = floor(d.xz / (d.y + 0.25) * 42.0);
          float s = hash2(starGrid);
          if (s > 0.988) {
            float tw = 0.55 + 0.45 * sin(uTime * 3.0 + s * 90.0);
            col += vec3(0.75, 0.95, 1.0) * tw * 0.7;
          }
        }

        // 全息数字极光带
        if (d.y > 0.04) {
          float wave = sin(d.x * 7.0 + uTime * 0.65) * 0.08 + sin(d.x * 15.0 - uTime * 0.9) * 0.03;
          float band = smoothstep(0.18, 0.0, abs(d.y - 0.34 - wave));
          col += uAccentColor * band * (0.2 + uBeatPulse * 0.18);
        }

        // 正前方 Synthwave 律动量子核心日环（随底鼓微微脉动！）
        float coreDot = max(dot(d, normalize(uCoreDir)), 0.0);
        float ang = acos(clamp(coreDot, -1.0, 1.0));
        float scanSlice = smoothstep(0.15, 0.45, fract(d.y * 34.0 - uTime * 0.35));
        float disc = smoothstep(0.125, 0.112, ang) * mix(0.45, 1.0, scanSlice);
        float ring = smoothstep(0.012, 0.002, abs(ang - (0.148 + uBeatPulse * 0.012)));
        float halo = pow(coreDot, 16.0) * (0.28 + uBeatPulse * 0.18);
        col += uAccentColor * (disc * 0.58 + ring * 0.75 + halo);

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

export function createGodRayShader(hexColor = 0x22d3ee, opacity = 0.09): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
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
        float hFade = smoothstep(0.0, 0.35, vUv.x) * smoothstep(1.0, 0.65, vUv.x);
        float vFade = smoothstep(0.0, 0.4, vUv.y) * smoothstep(1.0, 0.2, vUv.y);
        float shimmer = 0.82 + 0.18 * sin(uTime * 1.4 + vUv.x * 7.0);
        gl_FragColor = vec4(uColor, hFade * vFade * shimmer * uOpacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

export function createSpeedLinesShader(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0 },
      uColor: { value: new THREE.Color(0x22d3ee) },
      uDangerFlash: { value: 0 },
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
      uniform vec3 uColor;
      uniform float uDangerFlash;
      varying vec2 vUv;

      float hash1(float n) {
        return fract(sin(n) * 43758.5453123);
      }

      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        float angle = atan(p.y, p.x);

        float sector = floor((angle + 3.1415926) * 14.0);
        float rnd = hash1(sector * 19.37);
        float phase = fract(r * 1.4 - uTime * (2.8 + rnd * 2.4) + rnd * 7.0);

        float rayMask = smoothstep(0.46, 0.98, r);
        float streak = smoothstep(0.68, 0.96, sin((angle + rnd) * 28.0) * 0.5 + 0.5);
        float pulse = smoothstep(0.0, 0.35, phase) * smoothstep(1.0, 0.5, phase);

        float alpha = rayMask * streak * pulse * uIntensity * 0.54;
        vec3 col = uColor * (0.95 + 0.45 * pulse);

        if (uDangerFlash > 0.01) {
          float vig = smoothstep(0.42, 1.08, r) * uDangerFlash * 0.5;
          col = mix(col, vec3(1.0, 0.16, 0.28), clamp(vig * 2.0, 0.0, 1.0));
          alpha = max(alpha, vig);
        }

        if (alpha < 0.005) discard;
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

export function createTelegraphChevronShader(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uDir: { value: 1.0 },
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
      uniform float uDir;
      varying vec2 vUv;
      void main() {
        float x = uDir > 0.0 ? vUv.x : (1.0 - vUv.x);
        float arrow = fract(x * 3.0 - uTime * 3.4 + abs(vUv.y - 0.5) * 1.4);
        float stripe = smoothstep(0.32, 0.5, arrow) * smoothstep(0.84, 0.65, arrow);
        float fade = smoothstep(0.0, 0.18, vUv.x) * smoothstep(1.0, 0.82, vUv.x)
                   * smoothstep(0.0, 0.2, vUv.y) * smoothstep(1.0, 0.8, vUv.y);
        float alpha = stripe * fade * 0.92;
        if (alpha < 0.02) discard;
        gl_FragColor = vec4(1.0, 0.62, 0.08, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}
