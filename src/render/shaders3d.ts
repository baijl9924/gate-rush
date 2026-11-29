import * as THREE from 'three';

/**
 * 《3 分钟宿舍火场浓烟逃生 3D》自定义 GLSL 物理视觉着色器：
 * 1. createVolumetricFireShader：实时翻滚上升的 3D 烈焰（白黄核心→炽橙→暗红火舌）
 * 2. createSmokeCeilingShader：真实分层下沉的天花板浓烟层（抬头见翻滚黑烟，低姿弯腰清晰见地脚绿灯！）
 * 3. createChokeVignetteShader：头浸浓烟时的窒息白灰雾霾遮挡 + 轰燃灼伤/低氧血红边缘警报
 */

export function createVolumetricFireShader(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 1.0 },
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
      varying vec2 vUv;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }
      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p *= 2.04;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec2 p = vec2(vUv.x * 2.0 - 1.0, vUv.y);
        float n = fbm(vec2(p.x * 3.2, p.y * 4.2 - uTime * 4.4));
        float shape = 1.0 - length(vec2(p.x * 1.35, p.y * 1.15 - 0.18));
        float flame = shape + (n - 0.42) * 0.85;

        float mask = smoothstep(0.18, 0.72, flame) * smoothstep(1.0, 0.65, vUv.y) * uIntensity;
        if (mask < 0.02) discard;

        vec3 redCol = vec3(0.95, 0.16, 0.04);
        vec3 orangeCol = vec3(1.0, 0.54, 0.08);
        vec3 coreCol = vec3(1.0, 0.95, 0.65);

        vec3 col = mix(redCol, orangeCol, smoothstep(0.22, 0.58, flame));
        col = mix(col, coreCol, smoothstep(0.58, 0.92, flame));

        gl_FragColor = vec4(col * 1.35, mask * 0.92);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

export function createSmokeCeilingShader(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0.72 },
      uGlowPos: { value: new THREE.Vector3(9.0, 0.5, 0.0) },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vWorldPos;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 pos = position;
        // 顶层浓烟自然波浪起伏，彻底打破死板水平直线切面！
        pos.z += sin(pos.x * 0.75 + uTime * 1.1) * 0.16 + cos(pos.y * 1.4 - uTime * 0.85) * 0.12;
        vec4 wp = modelMatrix * vec4(pos, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uOpacity;
      uniform vec3 uGlowPos;
      varying vec3 vWorldPos;
      varying vec2 vUv;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }
      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p = p * 2.04 + vec2(7.3, 4.1);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec2 q = vec2(
          fbm(vWorldPos.xz * 0.28 + vec2(uTime * 0.16, -uTime * 0.08)),
          fbm(vWorldPos.xz * 0.28 + vec2(-uTime * 0.11, uTime * 0.13) + vec2(5.2, 1.3))
        );
        float billow = fbm(vWorldPos.xz * 0.34 + q * 1.35 + vec2(uTime * 0.12, 0.0));

        float dFire = length(vWorldPos.xz - uGlowPos.xz);
        float fireBounce = smoothstep(9.5, 0.8, dFire) * 0.55;

        vec3 smokeCol = mix(vec3(0.04, 0.045, 0.055), vec3(0.18, 0.17, 0.18), billow);
        smokeCol += vec3(0.85, 0.26, 0.05) * fireBounce * (0.45 + 0.55 * billow);

        // 贴墙柔边羽化，消除生硬直边墙缝
        float wallFade = smoothstep(0.0, 0.16, vUv.y) * smoothstep(1.0, 0.84, vUv.y)
                       * smoothstep(0.0, 0.04, vUv.x) * smoothstep(1.0, 0.96, vUv.x);
        float alpha = smoothstep(0.22, 0.85, billow) * uOpacity * wallFade;
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(smokeCol, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

/**
 * 真实 3D 体积翻滚浓烟团 Shader（领域扭曲 fBM 烟云 + 底部火光次表面散射 + 近距离柔化过渡）
 */
export function createVolumetricSmokePuffShader(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uGlowPos: { value: new THREE.Vector3(9.2, 0.6, -0.1) },
      uFireStrength: { value: 1.0 },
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

        // 面向相机的 3D 体积烟团广告牌（带缓慢涡流旋转！）
        vec4 worldCenter = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        float scaleX = length(vec3(instanceMatrix[0].x, instanceMatrix[0].y, instanceMatrix[0].z));
        float scaleY = length(vec3(instanceMatrix[1].x, instanceMatrix[1].y, instanceMatrix[1].z));

        vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);

        vec3 worldPos = worldCenter.xyz
          + camRight * position.x * scaleX
          + camUp * position.y * scaleY;

        vWorldPos = worldPos;
        vCamDist = length(cameraPosition - worldPos);
        gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uGlowPos;
      uniform float uFireStrength;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying float vSeed;
      varying float vCamDist;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }
      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p = p * 2.03 + vec2(4.7, 9.2);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0) discard;

        // 每朵烟团随时间缓慢自转翻滚
        float ang = vSeed * 6.2831 + uTime * (0.18 + fract(vSeed * 3.7) * 0.16) * (vSeed > 0.5 ? 1.0 : -1.0);
        float cs = cos(ang);
        float sn = sin(ang);
        vec2 rp = mat2(cs, -sn, sn, cs) * p;

        vec2 warp = vec2(
          fbm(rp * 1.9 + vec2(vSeed * 11.3, uTime * 0.22)),
          fbm(rp * 1.9 + vec2(-uTime * 0.18, vSeed * 7.1))
        );
        float cloud = fbm(rp * 2.4 + warp * 1.15);

        // 蓬松不规则边缘：绝无圆形或直边贴片感！
        float radial = smoothstep(1.0, 0.18, r);
        float density = smoothstep(0.26, 0.82, cloud * radial * 1.45);
        if (density < 0.02) discard;

        // 浓烟顶部深炭黑、下沿受火光次表面散射呈现真实炽橙红反光！
        float underLit = smoothstep(0.55, -0.55, p.y);
        float dFire = length(vWorldPos - uGlowPos);
        float fireScatter = smoothstep(10.5, 1.2, dFire) * uFireStrength * (0.35 + 0.65 * underLit);

        vec3 sootDark = vec3(0.035, 0.04, 0.048);
        vec3 sootMid = vec3(0.15, 0.145, 0.155);
        vec3 col = mix(sootDark, sootMid, cloud * 0.85 + underLit * 0.25);
        col += vec3(0.92, 0.34, 0.08) * fireScatter * 0.72;

        // 贴近眼睛时柔和淡出，避免穿烟突兀闪烁
        float nearFade = smoothstep(0.45, 1.65, vCamDist);
        float alpha = density * nearFade * 0.56;
        if (alpha < 0.01) discard;

        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

/**
 * 第一视角生理视觉遮挡 Shader：
 * - 直立进入浓烟层时屏幕被刺眼翻滚浓烟笼罩，按 C 弯腰瞬间眼前豁然开朗！
 * - 低血氧/轰燃灼伤时屏幕边缘泛起血红心跳脉冲警示。
 */
export function createChokeVignetteShader(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uSmokeExposure: { value: 0 }, // 0..1
      uDangerPulse: { value: 0 }, // 0..1 轰燃/灼伤/低氧红边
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
      varying vec2 vUv;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);

        float swirl = noise(vUv * 4.5 + vec2(uTime * 0.45, -uTime * 0.28));
        // 浓烟遮罩（保留中心略微可辨，边缘极浓，弯腰后 uSmokeExposure 骤降瞬间清爽！）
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
