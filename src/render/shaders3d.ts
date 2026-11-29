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
      uOpacity: { value: 0.86 },
      uGlowPos: { value: new THREE.Vector3(9.0, 0.5, 0.0) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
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
        for (int i = 0; i < 3; i++) {
          v += a * noise(p);
          p = p * 2.05 + vec2(7.3, 4.1);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec2 p = vWorldPos.xz * 0.24 + vec2(uTime * 0.14, -uTime * 0.09);
        float billow = fbm(p);

        // 浓烟被下方火光照映出压迫感十足的暗红暖光反照
        float dFire = length(vWorldPos.xz - uGlowPos.xz);
        float fireBounce = smoothstep(10.0, 1.0, dFire) * 0.45;

        vec3 smokeCol = mix(vec3(0.07, 0.08, 0.1), vec3(0.24, 0.23, 0.25), billow);
        smokeCol += vec3(0.75, 0.24, 0.05) * fireBounce;

        float alpha = (0.58 + billow * 0.42) * uOpacity;
        gl_FragColor = vec4(smokeCol, alpha);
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
