import * as THREE from 'three';
import { buildMorphingShard, type MorphingShard } from './morphing-shard';

export interface BlackHoleParams {
  mass: number;
  dispersion: number;
  prismSpeed: number;
  diskSpeed: number;
  turbulence: number;
  glow: number;
  tilt: number;
  palette: number;
  lens: number;
  corona: number;
}

export const DEFAULT_PARAMS: BlackHoleParams = {
  mass: 1.0,
  dispersion: 0.28,
  prismSpeed: 0.35,
  diskSpeed: 0.35,
  turbulence: 0.35,
  glow: 0.65,
  tilt: 0.18,
  palette: 0,
  lens: 0.75,
  corona: 0.8,
};

export interface Palette {
  name: string;
  hot: THREE.Color;
  cool: THREE.Color;
  ring: THREE.Color;
  nebula: THREE.Color;
  key: THREE.Color;
}

export const PALETTES: Palette[] = [
  {
    name: 'МОНОХРОМ',
    hot: new THREE.Color('#ffffff'),
    cool: new THREE.Color('#94a8bd'),
    ring: new THREE.Color('#e8edf2'),
    nebula: new THREE.Color('#05080c'),
    key: new THREE.Color('#b7cce0'),
  },
  {
    name: 'ЯНТАРЬ',
    hot: new THREE.Color('#fff6e0'),
    cool: new THREE.Color('#ff8a1e'),
    ring: new THREE.Color('#ffcf6a'),
    nebula: new THREE.Color('#33200c'),
    key: new THREE.Color('#ffc07a'),
  },
  {
    name: 'ЛЁД',
    hot: new THREE.Color('#eaffff'),
    cool: new THREE.Color('#1e90ff'),
    ring: new THREE.Color('#8af0ff'),
    nebula: new THREE.Color('#08203a'),
    key: new THREE.Color('#7fe6ff'),
  },
  {
    name: 'ПУСТОТА',
    hot: new THREE.Color('#ffe6ff'),
    cool: new THREE.Color('#b026ff'),
    ring: new THREE.Color('#ff5ae0'),
    nebula: new THREE.Color('#1c0728'),
    key: new THREE.Color('#e07aff'),
  },
];

export interface BlackHoleApi {
  root: THREE.Group;
  light: THREE.PointLight;
  params: BlackHoleParams;
  shardCount: number;
  setParams: (p: Partial<BlackHoleParams>) => void;
  setQuality: (q: number) => void;
  update: (dt: number, time: number, viewLocal: THREE.Vector3) => void;
  prismWorld: (out: THREE.Vector3) => THREE.Vector3;
  pulse: (amount: number) => void;
  shadowRadius: () => number;
  prismShape: () => number[];
}

const portalVert = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/* Approximate Schwarzschild eclipse: shadow radius = (3*sqrt(3)/2) * rs,
   point-mass lens equation beta = theta - theta_E^2 / theta, thin photon ring. */
const portalFrag = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform float uTime;
  uniform float uMass;
  uniform float uDispersion;
  uniform float uDiskSpeed;
  uniform float uTurbulence;
  uniform float uTilt;
  uniform float uGlow;
  uniform float uPulse;
  uniform float uOctaves;
  uniform float uLens;
  uniform float uCorona;
  uniform vec3 uHot;
  uniform vec3 uCool;
  uniform vec3 uRing;

  float hash21(vec2 p) {
    p = fract(p * vec2(234.34, 435.345));
    p += dot(p, p + 34.23);
    return fract(p.x * p.y);
  }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }
  float fbm(vec2 p) {
    float v = 0.0;
    float amp = 0.5;
    for (int i = 0; i < 5; i++) {
      if (float(i) >= uOctaves) break;
      v += amp * noise(p);
      p = p * 2.03 + vec2(1.7, 9.2);
      amp *= 0.5;
    }
    return v;
  }
  float halo(float r, float shadow) {
    float broad = exp(-pow((r - shadow) / 0.3, 2.0));
    float near = exp(-max(r - shadow, 0.0) * 9.0);
    return broad * 0.07 + near * 0.022;
  }
  float photonRing(float r, float shadow) {
    return exp(-pow((r - shadow) / 0.008, 2.0)) * 0.82;
  }

  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    float r = length(p);
    if (r > 1.0) discard;
    float ang = atan(p.y, p.x);

    float rs = 0.10 + uMass * 0.055;
    float rSh = rs * 2.598;
    float thE = rs * (1.55 + uLens * 1.35);

    float safe = max(r, 0.055);
    float lensK = min(thE * thE / (safe * safe) * 0.3, 0.68);
    float angularWarp = sin(ang * 3.0 - uTime * 0.17) * 0.5 + sin(ang * 7.0 + uTime * 0.11) * 0.25;
    float chromatic = lensK * uDispersion * (0.16 + uLens * 0.08) * (1.0 + angularWarp * 0.35);
    vec2 tangent = vec2(-p.y, p.x) / safe;
    vec2 qR = p * (1.0 - lensK * (1.0 + chromatic)) - tangent * chromatic * 0.018;
    vec2 qG = p * (1.0 - lensK);
    vec2 qB = p * (1.0 - lensK * (1.0 - chromatic * 0.75)) + tangent * chromatic * 0.024;

    vec3 softHalo = vec3(halo(length(qR), rSh), halo(length(qG), rSh), halo(length(qB), rSh));
    softHalo *= vec3(0.66, 0.69, 0.74);
    float ringWarp = 1.0 + uDispersion * 0.018 * sin(ang * 5.0 + uTime * 0.2)
      + uTurbulence * 0.008 * sin(ang * 9.0 - uTime * 0.13);
    float ringR = r * ringWarp;
    float ring = photonRing(ringR, rSh);
    float echoes = photonRing(ringR, rSh + 0.013) * 0.06 + photonRing(ringR, rSh - 0.009) * 0.04;
    vec3 lensedRing = mix(uRing, vec3(1.0), 0.78) * (ring + echoes) * (0.72 + uGlow * 0.28);
    vec3 spectralRing = vec3(
      photonRing(ringR, rSh - 0.006),
      photonRing(ringR, rSh),
      photonRing(ringR, rSh + 0.006)
    ) * uDispersion * 0.045;
    lensedRing += spectralRing;

    vec2 flow = vec2(atan(qG.y, qG.x) * 2.2 + uTilt * 2.0, length(qG) * 17.0 - uTime * 0.07 * uDiskSpeed);
    float n = fbm(flow + vec2(uTurbulence * 4.0, 0.0));
    float texture = mix(0.78, 1.08, n);
    float coronaMask = smoothstep(rSh, rSh + 0.024, r) * exp(-max(r - rSh, 0.0) * 13.0);
    float corona = coronaMask * texture * uCorona * (0.08 + uGlow * 0.1);

    float chroma = exp(-pow((ringR - rSh) / 0.026, 2.0)) * uDispersion * 0.045;
    vec3 col = softHalo + lensedRing + uRing * corona;
    col += vec3(chroma * 0.7, 0.0, chroma);

    float core = smoothstep(rSh, rSh * 0.91, r);
    col = mix(col, vec3(0.0), core);
    col *= 0.92 + uPulse * 0.08;
    float alpha = smoothstep(1.0, 0.985, r);
    gl_FragColor = vec4(col, alpha);
  }
`;

type Point3 = [number, number, number];

const MAIN_SHARD: Point3[] = [
  [-0.052, -0.102, 0.006],
  [0.004, -0.088, -0.024],
  [0.060, -0.052, 0.014],
  [0.082, -0.006, -0.008],
  [0.064, 0.050, 0.020],
  [0.018, 0.096, -0.010],
  [-0.038, 0.082, 0.016],
  [-0.074, 0.036, -0.014],
  [-0.066, -0.024, 0.022],
  [-0.028, -0.050, 0.034],
  [0.030, -0.020, -0.034],
  [0.042, 0.030, 0.030],
  [-0.012, 0.048, -0.032],
  [-0.040, 0.004, 0.036],
];

const FRAGMENT_A: Point3[] = [
  [-0.030, -0.040, 0.010],
  [0.018, -0.030, -0.008],
  [0.036, 0.014, 0.012],
  [-0.004, 0.044, -0.006],
  [-0.034, 0.018, 0.014],
  [0.000, 0.000, 0.028],
];

const FRAGMENT_B: Point3[] = [
  [-0.024, -0.030, -0.010],
  [0.026, -0.018, 0.008],
  [0.020, 0.032, -0.006],
  [-0.028, 0.024, 0.012],
  [0.000, 0.000, 0.024],
];

const FRAGMENT_C: Point3[] = [
  [-0.020, -0.026, 0.008],
  [0.024, -0.012, -0.010],
  [0.012, 0.030, 0.006],
  [-0.022, 0.018, -0.008],
  [0.000, 0.000, 0.020],
];

const FRAGMENT_D: Point3[] = [
  [-0.018, -0.006, 0.006],
  [0.055, -0.020, -0.012],
  [0.048, 0.026, 0.009],
  [0.003, 0.012, 0.026],
  [-0.025, 0.018, -0.004],
];

const FRAGMENT_E: Point3[] = [
  [-0.024, -0.016, 0.004],
  [0.022, -0.006, -0.008],
  [0.034, 0.024, 0.006],
  [-0.014, 0.032, 0.014],
  [-0.032, 0.002, -0.006],
];

interface ShardConfig {
  morph: MorphingShard;
  position: Point3;
  rotation: Point3;
  scale: Point3;
  spin: number;
}

export function buildBlackHole(): BlackHoleApi {
  const root = new THREE.Group();
  root.name = 'black-hole';
  const params: BlackHoleParams = { ...DEFAULT_PARAMS };

  const uniforms = {
    uTime: { value: 0 },
    uMass: { value: params.mass },
    uDispersion: { value: params.dispersion },
    uDiskSpeed: { value: params.diskSpeed },
    uTurbulence: { value: params.turbulence },
    uTilt: { value: params.tilt },
    uGlow: { value: params.glow },
    uPulse: { value: 0.35 },
    uOctaves: { value: 4 },
    uLens: { value: params.lens },
    uCorona: { value: params.corona },
    uHot: { value: PALETTES[0].hot.clone() },
    uCool: { value: PALETTES[0].cool.clone() },
    uRing: { value: PALETTES[0].ring.clone() },
  };

  const portalMat = new THREE.ShaderMaterial({
    vertexShader: portalVert,
    fragmentShader: portalFrag,
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const portal = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.56, 1, 1), portalMat);
  portal.renderOrder = 5;
  root.add(portal);

  const prismGroup = new THREE.Group();
  prismGroup.position.set(0, 0, 0.115);
  root.add(prismGroup);

  const prismMat = new THREE.MeshPhysicalMaterial({
    color: 0xf4f8ff,
    metalness: 0,
    roughness: 0.045,
    transmission: 0.98,
    thickness: 0.32,
    ior: 1.86,
    dispersion: 10,
    clearcoat: 1,
    clearcoatRoughness: 0.025,
    iridescence: 0.55,
    iridescenceIOR: 1.35,
    attenuationColor: new THREE.Color('#b9d8ff'),
    attenuationDistance: 0.85,
    envMapIntensity: 0.9,
    emissive: new THREE.Color('#070b11'),
    emissiveIntensity: 0.12,
    flatShading: true,
    transparent: true,
    opacity: 0.97,
  });
  const edgeMat = new THREE.LineBasicMaterial({
    color: 0xdcecff,
    transparent: true,
    opacity: 0.34,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });

  const shardConfigs: ShardConfig[] = [
    {
      morph: buildMorphingShard(MAIN_SHARD, 0.4),
      position: [0, 0, 0],
      rotation: [0.12, -0.2, 0.08],
      scale: [1, 1, 1],
      spin: 1,
    },
    {
      morph: buildMorphingShard(FRAGMENT_A, 1.3),
      position: [-0.073, 0.026, 0.012],
      rotation: [0.3, 0.4, -0.45],
      scale: [1, 1, 1],
      spin: -1.45,
    },
    {
      morph: buildMorphingShard(FRAGMENT_B, 2.1),
      position: [0.071, -0.030, 0.020],
      rotation: [-0.2, -0.5, 0.72],
      scale: [1, 1, 1],
      spin: 1.8,
    },
    {
      morph: buildMorphingShard(FRAGMENT_C, 2.8),
      position: [0.020, 0.077, -0.006],
      rotation: [0.5, 0.2, -0.25],
      scale: [1, 1, 1],
      spin: -2.1,
    },
    {
      morph: buildMorphingShard(FRAGMENT_D, 3.6),
      position: [-0.047, -0.061, -0.004],
      rotation: [-0.28, 0.62, 0.38],
      scale: [1.25, 0.42, 0.75],
      spin: 1.3,
    },
    {
      morph: buildMorphingShard(FRAGMENT_E, 4.4),
      position: [0.052, 0.047, -0.012],
      rotation: [0.42, -0.34, -0.58],
      scale: [0.72, 1.3, 0.7],
      spin: -1.15,
    },
  ];

  const shards: THREE.Mesh[] = shardConfigs.map((config) => {
    const mesh = new THREE.Mesh(config.morph.geometry, prismMat);
    mesh.renderOrder = 6;
    mesh.position.set(...config.position);
    mesh.rotation.set(...config.rotation);
    mesh.scale.set(...config.scale);
    const edges = new THREE.LineSegments(config.morph.edges, edgeMat);
    edges.renderOrder = 7;
    mesh.add(edges);
    prismGroup.add(mesh);
    return mesh;
  });

  const innerCore = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.016, 0),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, toneMapped: false }),
  );
  innerCore.renderOrder = 8;
  prismGroup.add(innerCore);

  const light = new THREE.PointLight(PALETTES[0].ring.getHex(), 0.55, 2.5, 2);
  light.position.set(0, 0, 0.34);
  root.add(light);

  let pulse = 0;
  let prismAngle = 0;

  const applyPalette = (): void => {
    const pal = PALETTES[params.palette % PALETTES.length];
    uniforms.uHot.value.copy(pal.hot);
    uniforms.uCool.value.copy(pal.cool);
    uniforms.uRing.value.copy(pal.ring);
    light.color.copy(pal.ring);
    edgeMat.color.copy(pal.ring).lerp(new THREE.Color('#ffffff'), 0.62);
  };

  const setParams = (p: Partial<BlackHoleParams>): void => {
    Object.assign(params, p);
    uniforms.uMass.value = params.mass;
    uniforms.uDispersion.value = params.dispersion;
    uniforms.uDiskSpeed.value = params.diskSpeed;
    uniforms.uTurbulence.value = params.turbulence;
    uniforms.uTilt.value = params.tilt;
    uniforms.uGlow.value = params.glow;
    uniforms.uLens.value = params.lens;
    uniforms.uCorona.value = params.corona;
    if (p.palette !== undefined) applyPalette();
    prismMat.dispersion = 3 + params.dispersion * 12;
    prismMat.iridescence = 0.38 + params.dispersion * 0.3;
  };

  const setQuality = (q: number): void => {
    uniforms.uOctaves.value = q <= 0 ? 2 : q === 1 ? 3 : 5;
  };

  const update = (dt: number, time: number, _viewLocal: THREE.Vector3): void => {
    uniforms.uTime.value = time;
    pulse = THREE.MathUtils.damp(pulse, 0, 3, dt);
    uniforms.uPulse.value = 0.35 + pulse + Math.sin(time * 1.3) * 0.04;

    prismAngle += dt * params.prismSpeed * 0.62;
    const morphSpeed = 0.55 + params.prismSpeed * 0.85;
    const morphAmount = 0.01 + params.turbulence * 0.011 + params.dispersion * 0.006;
    shards.forEach((mesh, index) => {
      const config = shardConfigs[index];
      config.morph.update(time, morphSpeed * (1 + index * 0.037), morphAmount * (index === 0 ? 1 : 0.78), pulse);
      mesh.position.set(
        config.position[0] + Math.sin(time * 0.47 + index * 1.9) * 0.006,
        config.position[1] + Math.cos(time * 0.41 + index * 1.3) * 0.007,
        config.position[2] + Math.sin(time * 0.53 + index * 2.3) * 0.005,
      );
      mesh.scale.set(
        config.scale[0] * (1 + Math.sin(time * 0.59 + index) * 0.055),
        config.scale[1] * (1 + Math.cos(time * 0.67 + index * 1.7) * 0.06),
        config.scale[2] * (1 + Math.sin(time * 0.71 + index * 2.1) * 0.07),
      );
      mesh.rotation.x = config.rotation[0] + Math.sin(time * 0.31 + index * 1.7) * 0.07;
      mesh.rotation.y = config.rotation[1] + prismAngle * config.spin;
      mesh.rotation.z = config.rotation[2] + Math.sin(time * 0.23 + index * 2.1) * 0.055;
    });
    innerCore.rotation.y = -prismAngle * 1.7;
    innerCore.rotation.x = prismAngle * 0.8;
    prismGroup.position.y = Math.sin(time * 0.63) * 0.005;
    prismGroup.rotation.z = Math.sin(time * 0.29) * 0.035;
    prismGroup.scale.setScalar(1 + pulse * 0.065);

    light.intensity = (0.32 + params.glow * 0.55) * (0.9 + Math.sin(time * 1.5) * 0.1) + pulse * 0.8;
  };

  const prismWorld = (out: THREE.Vector3): THREE.Vector3 => {
    prismGroup.updateWorldMatrix(true, false);
    return prismGroup.getWorldPosition(out);
  };

  const shadowRadius = (): number => (0.10 + params.mass * 0.055) * 2.598 * 0.28;

  applyPalette();
  setParams({});

  return {
    root,
    light,
    params,
    shardCount: shards.length,
    setParams,
    setQuality,
    update,
    prismWorld,
    shadowRadius,
    prismShape: () => Array.from(shardConfigs[0].morph.geometry.getAttribute('position').array.slice(0, 12)),
    pulse: (amount) => { pulse = Math.min(1.5, pulse + amount); },
  };
}
