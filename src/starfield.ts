import * as THREE from 'three';
import { PALETTES } from './blackhole';

export interface SpaceApi {
  root: THREE.Group;
  setPalette: (index: number) => void;
  setDensity: (d: number) => void;
  update: (dt: number, time: number) => void;
}

const skyVert = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const skyFrag = /* glsl */ `
  precision highp float;
  varying vec3 vDir;
  uniform float uTime;
  uniform vec3 uNebula;
  uniform vec3 uAccent;
  float hash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }
  float noise(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
      mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y),
      f.z);
  }
  float fbm(vec3 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 5; i++) {
      v += a * noise(p);
      p = p * 2.1 + vec3(1.3);
      a *= 0.5;
    }
    return v;
  }
  void main() {
    vec3 d = normalize(vDir);
    float n = fbm(d * 3.0 + vec3(0.0, uTime * 0.006, uTime * 0.004));
    float n2 = fbm(d * 6.0 - vec3(uTime * 0.005));
    float cloud = smoothstep(0.45, 0.9, n) * 0.6 + smoothstep(0.55, 0.95, n2) * 0.3;
    vec3 col = vec3(0.004, 0.006, 0.012);
    col += uNebula * cloud * 0.3;
    col += uAccent * pow(cloud, 3.0) * 0.18;
    float band = exp(-pow(d.y * 2.4, 2.0));
    col += uNebula * band * 0.05;
    gl_FragColor = vec4(col, 1.0);
  }
`;

export function buildSpace(): SpaceApi {
  const root = new THREE.Group();
  root.name = 'space';

  const skyUniforms = {
    uTime: { value: 0 },
    uNebula: { value: PALETTES[0].nebula.clone() },
    uAccent: { value: PALETTES[0].cool.clone() },
  };
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(60, 32, 24),
    new THREE.ShaderMaterial({ vertexShader: skyVert, fragmentShader: skyFrag, uniforms: skyUniforms, side: THREE.BackSide, depthWrite: false }),
  );
  root.add(sky);

  const starCount = 2600;
  const geo = new THREE.BufferGeometry();
  const positions = new Float32Array(starCount * 3);
  const colors = new Float32Array(starCount * 3);
  const sizes = new Float32Array(starCount);
  const tintA = new THREE.Color('#9fc4ff');
  const tintB = new THREE.Color('#ffe6c4');
  const tmp = new THREE.Color();
  for (let i = 0; i < starCount; i++) {
    const v = new THREE.Vector3().randomDirection().multiplyScalar(34 + Math.random() * 22);
    positions[i * 3] = v.x;
    positions[i * 3 + 1] = v.y;
    positions[i * 3 + 2] = v.z;
    tmp.copy(tintA).lerp(tintB, Math.random());
    const b = 0.4 + Math.random() * 0.6;
    colors[i * 3] = tmp.r * b;
    colors[i * 3 + 1] = tmp.g * b;
    colors[i * 3 + 2] = tmp.b * b;
    sizes[i] = Math.random();
  }
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));

  const starMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uPixel: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute float aSize;
      varying vec3 vColor;
      varying float vTw;
      uniform float uTime;
      uniform float uPixel;
      void main() {
        vColor = color;
        vTw = 0.6 + 0.4 * sin(uTime * (0.8 + aSize * 3.0) + aSize * 60.0);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = (1.0 + aSize * 2.6) * uPixel * (140.0 / -mv.z);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec3 vColor;
      varying float vTw;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float d = length(c);
        float a = smoothstep(0.5, 0.0, d);
        gl_FragColor = vec4(vColor * vTw, a * vTw);
      }
    `,
    vertexColors: true,
  });
  const stars = new THREE.Points(geo, starMat);
  root.add(stars);

  const dustCount = 260;
  const dustGeo = new THREE.BufferGeometry();
  const dustPos = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++) {
    dustPos[i * 3] = (Math.random() - 0.5) * 14;
    dustPos[i * 3 + 1] = (Math.random() - 0.5) * 10;
    dustPos[i * 3 + 2] = (Math.random() - 0.5) * 14;
  }
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dust = new THREE.Points(
    dustGeo,
    new THREE.PointsMaterial({ color: 0x88aaff, size: 0.02, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
  );
  root.add(dust);

  const setPalette = (index: number): void => {
    const pal = PALETTES[index % PALETTES.length];
    skyUniforms.uNebula.value.copy(pal.nebula);
    skyUniforms.uAccent.value.copy(pal.cool);
    (dust.material as THREE.PointsMaterial).color.copy(pal.key);
  };

  const setDensity = (d: number): void => {
    geo.setDrawRange(0, Math.floor(starCount * (0.25 + d * 0.75)));
    dust.visible = d > 0.15;
  };

  const update = (dt: number, time: number): void => {
    skyUniforms.uTime.value = time;
    starMat.uniforms.uTime.value = time;
    stars.rotation.y += dt * 0.004;
    dust.rotation.y -= dt * 0.01;
    dust.rotation.x = Math.sin(time * 0.05) * 0.05;
  };

  return { root, setPalette, setDensity, update };
}