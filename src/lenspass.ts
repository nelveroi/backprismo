import * as THREE from 'three';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

export interface LensPassApi {
  pass: ShaderPass;
  set: (centerX: number, centerY: number, radius: number, aspect: number, strength: number, dispersion: number) => void;
  setPointer: (x: number, y: number) => void;
}

/* Screen-space point-mass lens with a cursor-directed optical axis. */
export function buildLensPass(): LensPassApi {
  const shader = {
    uniforms: {
      tDiffuse: { value: null },
      uCenter: { value: new THREE.Vector2(0.5, 0.5) },
      uRadius: { value: 0.1 },
      uAspect: { value: 1 },
      uStrength: { value: 1 },
      uDispersion: { value: 0.5 },
      uPointer: { value: new THREE.Vector2(0.5, 0.5) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform sampler2D tDiffuse;
      uniform vec2 uCenter;
      uniform float uRadius;
      uniform float uAspect;
      uniform float uStrength;
      uniform float uDispersion;
      uniform vec2 uPointer;
      varying vec2 vUv;
      void main() {
        vec2 d = vUv - uCenter;
        d.x *= uAspect;
        float r = length(d);
        vec2 pointerDelta = uPointer - uCenter;
        pointerDelta.x *= uAspect;
        float pointerDistance = length(pointerDelta);
        vec2 pointerDir = pointerDelta / max(pointerDistance, 1e-5);
        float pointerAmount = smoothstep(0.0, 0.18, pointerDistance);
        float thE = uRadius * (1.1 + uStrength * 1.0);
        float mask = smoothstep(uRadius * 0.98, uRadius * 1.16, r) * (1.0 - smoothstep(uRadius * 1.6, uRadius * 4.5, r));
        float radialDir = dot(d / max(r, 1e-5), pointerDir);
        float directionalK = min((thE * thE) / max(r * r, 1e-5), 3.2);
        directionalK *= mix(1.0, 0.9 + radialDir * 0.3, pointerAmount);
        vec2 off = d * directionalK * mask * 0.72;
        off += pointerDir * thE * mask * pointerAmount * 0.16 * clamp(uStrength, 0.0, 1.5);
        float theta = atan(d.y, d.x);
        off += d / max(r, 1e-5) * thE * mask * uDispersion * 0.035 * sin(theta * 5.0 + r * 31.0);
        vec2 tangent = vec2(-d.y, d.x) / max(r, 1e-5);
        float lateralChroma = thE * mask * uDispersion * 0.035;
        vec2 offR = off * (1.0 + uDispersion * 0.1) + tangent * lateralChroma;
        vec2 offB = off * (1.0 - uDispersion * 0.1) - tangent * lateralChroma;
        vec2 uvR = vUv - vec2(offR.x / uAspect, offR.y);
        vec2 uvG = vUv - vec2(off.x / uAspect, off.y);
        vec2 uvB = vUv - vec2(offB.x / uAspect, offB.y);
        vec3 col;
        col.r = texture2D(tDiffuse, uvR).r;
        col.g = texture2D(tDiffuse, uvG).g;
        col.b = texture2D(tDiffuse, uvB).b;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  };
  const pass = new ShaderPass(shader);
  const set = (cx: number, cy: number, radius: number, aspect: number, strength: number, dispersion: number): void => {
    pass.uniforms.uCenter.value.set(cx, cy);
    pass.uniforms.uRadius.value = radius;
    pass.uniforms.uAspect.value = aspect;
    pass.uniforms.uStrength.value = strength;
    pass.uniforms.uDispersion.value = dispersion;
  };
  const setPointer = (x: number, y: number): void => {
    pass.uniforms.uPointer.value.set(x, y);
  };
  return { pass, set, setPointer };
}