import * as THREE from 'three';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';
import { PALETTES } from './blackhole';

type Point3 = [number, number, number];

interface OrbitConfig {
  radius: THREE.Vector2;
  tilt: number;
  phase: number;
  speed: number;
  spin: THREE.Vector3;
  scale: number;
  label: string;
}

export interface OrbitalApi {
  root: THREE.Group;
  setParams: (params: { dispersion: number; glow: number; palette: number }) => void;
  update: (dt: number, time: number, orientation: THREE.Quaternion, holeScale: number, pulling: boolean) => void;
  project: (camera: THREE.PerspectiveCamera, width: number, height: number) => void;
  links: () => { label: string; href: string; x: number; y: number; visible: boolean; behind: boolean; absorption: number }[];
}

const SHARDS: Point3[][] = [
  [
    [-0.075, -0.05, 0.018], [0.025, -0.074, -0.014], [0.082, -0.012, 0.026],
    [0.046, 0.066, -0.018], [-0.026, 0.083, 0.012], [-0.084, 0.028, -0.022],
    [-0.025, 0.006, 0.058], [0.036, -0.014, -0.046],
  ],
  [
    [-0.064, -0.074, -0.012], [0.048, -0.042, 0.02], [0.078, 0.034, -0.018],
    [0.004, 0.086, 0.024], [-0.076, 0.046, -0.016], [-0.012, -0.008, 0.052],
  ],
  [
    [-0.084, -0.022, 0.008], [-0.026, -0.066, -0.018], [0.058, -0.058, 0.02],
    [0.072, 0.048, -0.012], [-0.042, 0.078, 0.016], [0.01, 0.004, 0.048],
  ],
  [
    [-0.046, -0.086, 0.012], [0.062, -0.052, -0.018], [0.084, 0.03, 0.018],
    [-0.012, 0.072, -0.014], [-0.078, 0.048, 0.022], [-0.008, -0.012, 0.056],
  ],
];

const CHIP_A: Point3[] = [
  [-0.026, -0.038, 0.008], [0.034, -0.018, -0.006], [0.018, 0.04, 0.012], [-0.03, 0.018, -0.008],
];
const CHIP_B: Point3[] = [
  [-0.022, -0.03, -0.008], [0.032, -0.008, 0.006], [0.008, 0.034, -0.006], [-0.028, 0.016, 0.008],
];

function glassGeometry(points: Point3[]): THREE.BufferGeometry {
  return new ConvexGeometry(points.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
}

export function buildOrbitalLinks(container: HTMLElement, url: string): OrbitalApi {
  const root = new THREE.Group();
  root.name = 'orbital-links';
  const params = { dispersion: 0.28, glow: 0.65, palette: 0 };
  const material = new THREE.MeshPhysicalMaterial({
    color: 0xeaf4ff,
    metalness: 0,
    roughness: 0.07,
    transmission: 0.94,
    thickness: 0.2,
    ior: 1.76,
    dispersion: 7,
    clearcoat: 1,
    clearcoatRoughness: 0.02,
    iridescence: 0.42,
    iridescenceIOR: 1.32,
    attenuationColor: new THREE.Color('#b9d8ff'),
    attenuationDistance: 1.2,
    envMapIntensity: 1.05,
    flatShading: true,
    transparent: true,
    opacity: 0.96,
  });
  const edgeMaterial = new THREE.LineBasicMaterial({
    color: PALETTES[0].ring,
    transparent: true,
    opacity: 0.45,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const trackMaterial = new THREE.LineBasicMaterial({
    color: PALETTES[0].ring,
    transparent: true,
    opacity: 0.065,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const geometries = [...SHARDS.map(glassGeometry), glassGeometry(CHIP_A), glassGeometry(CHIP_B)];
  const configs: OrbitConfig[] = [
    { radius: new THREE.Vector2(0.78, 0.34), tilt: 0.28, phase: 0.3, speed: 0.19, spin: new THREE.Vector3(0.21, 0.48, -0.16), scale: 1.15, label: 'TELEGRAM' },
    { radius: new THREE.Vector2(0.68, 0.42), tilt: -0.62, phase: 2.4, speed: -0.15, spin: new THREE.Vector3(-0.32, 0.37, 0.24), scale: 0.9, label: 'КАНАЛ' },
    { radius: new THREE.Vector2(0.88, 0.3), tilt: 1.08, phase: 4.5, speed: 0.12, spin: new THREE.Vector3(0.28, -0.42, 0.2), scale: 1.05, label: 'СВЯЗАТЬСЯ' },
    { radius: new THREE.Vector2(0.62, 0.48), tilt: -1.34, phase: 5.6, speed: -0.22, spin: new THREE.Vector3(-0.18, 0.54, -0.28), scale: 0.82, label: 'НАПИСАТЬ' },
  ];
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const world = new THREE.Vector3();
  const projected = new THREE.Vector3();
  const orbitOffset = new THREE.Vector3();
  const zAxis = new THREE.Vector3(0, 0, 1);
  const nodes = configs.map((config, index) => {
    const trackPoints = new THREE.EllipseCurve(0, 0, config.radius.x, config.radius.y, 0, Math.PI * 2, false, 0)
      .getPoints(120)
      .map((point) => new THREE.Vector3(point.x, point.y, 0));
    const track = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(trackPoints), trackMaterial);
    track.rotation.z = config.tilt;
    track.renderOrder = 2;
    root.add(track);

    const group = new THREE.Group();
    const main = new THREE.Mesh(geometries[index], material);
    main.renderOrder = 3;
    main.add(new THREE.LineSegments(new THREE.EdgesGeometry(geometries[index], 8), edgeMaterial));
    group.add(main);

    const chipA = new THREE.Mesh(geometries[4], material);
    chipA.position.set(-0.105, 0.075, -0.035);
    chipA.scale.setScalar(0.75);
    chipA.renderOrder = 3;
    chipA.add(new THREE.LineSegments(new THREE.EdgesGeometry(geometries[4], 8), edgeMaterial));
    group.add(chipA);

    const chipB = new THREE.Mesh(geometries[5], material);
    chipB.position.set(0.092, -0.084, 0.03);
    chipB.scale.setScalar(0.62);
    chipB.renderOrder = 3;
    chipB.add(new THREE.LineSegments(new THREE.EdgesGeometry(geometries[5], 8), edgeMaterial));
    group.add(chipB);
    group.scale.setScalar(config.scale);
    root.add(group);

    const element = document.createElement('a');
    element.className = 'orbit-link';
    element.href = url;
    element.target = '_blank';
    element.rel = 'noopener noreferrer';
    element.setAttribute('aria-label', `${config.label} — открыть Telegram`);
    const label = document.createElement('span');
    label.textContent = config.label;
    const arrow = document.createElement('span');
    arrow.textContent = '↗';
    arrow.setAttribute('aria-hidden', 'true');
    element.append(label, arrow);
    container.append(element);

    return { config, group, main, chipA, chipB, track, element, angle: config.phase, absorption: 0, visible: true, behind: false };
  });

  let time = 0;
  const setParams: OrbitalApi['setParams'] = (next) => {
    Object.assign(params, next);
    material.dispersion = 3 + params.dispersion * 12;
    material.iridescence = 0.3 + params.dispersion * 0.34;
    edgeMaterial.color.copy(PALETTES[params.palette % PALETTES.length].ring).lerp(new THREE.Color('#ffffff'), 0.55);
    trackMaterial.color.copy(edgeMaterial.color);
    material.emissive.copy(PALETTES[params.palette % PALETTES.length].ring);
    material.emissiveIntensity = 0.015 + params.glow * 0.025;
  };

  const update: OrbitalApi['update'] = (dt, elapsed, orientation, holeScale, pulling) => {
    time = elapsed;
    root.quaternion.copy(orientation);
    const scaleProgress = THREE.MathUtils.clamp((holeScale - 1) / 4.7, 0, 1);
    const orbitScale = THREE.MathUtils.lerp(0.72, 1, scaleProgress);
    root.scale.setScalar(orbitScale);
    const motion = reducedMotion ? 0.18 : 1;
    nodes.forEach((node, index) => {
      node.absorption = THREE.MathUtils.damp(node.absorption, pulling ? 1 : 0, pulling ? 1.15 : 0.32, dt);
      const absorption = node.absorption;
      node.angle += dt * node.config.speed * motion * (1 + absorption * 3.8);
      const angle = node.angle + absorption * 2.6;
      orbitOffset.set(
        Math.cos(angle) * node.config.radius.x,
        Math.sin(angle) * node.config.radius.y,
        Math.sin(angle * 1.7 + node.config.phase) * 0.24,
      ).applyAxisAngle(zAxis, node.config.tilt);
      orbitOffset.multiplyScalar(Math.pow(1 - absorption, 1.35));
      node.group.position.copy(orbitOffset);
      node.group.rotation.set(
        node.config.spin.x * time + index + absorption * 3.2,
        node.config.spin.y * time + node.config.phase + absorption * 4.1,
        node.config.spin.z * time - index * 0.7 + absorption * 2.7,
      );
      node.group.scale.setScalar(node.config.scale * Math.pow(1 - absorption, 0.62));
      node.group.visible = absorption < 0.985;
      node.track.scale.setScalar(Math.max(0.001, 1 - absorption * 0.98));
      node.track.rotation.z = node.config.tilt + absorption * 2.6;
      node.track.visible = absorption < 0.97;
      node.chipA.rotation.x = time * 0.62 + index + absorption * 5;
      node.chipA.rotation.z = -time * 0.43 - absorption * 3;
      node.chipB.rotation.y = -time * 0.74 - index - absorption * 4;
      node.chipB.rotation.z = time * 0.36 + absorption * 3.5;
    });
  };

  const project: OrbitalApi['project'] = (camera, width, height) => {
    root.updateWorldMatrix(true, true);
    nodes.forEach((node) => {
      node.group.getWorldPosition(world);
      projected.copy(world).project(camera);
      const x = (projected.x * 0.5 + 0.5) * width;
      const y = (1 - (projected.y * 0.5 + 0.5)) * height;
      const inFrame = projected.z > -1 && projected.z < 1 && x > -70 && x < width + 70 && y > 58 && y < height + 60;
      const visible = inFrame && node.absorption < 0.3;
      node.visible = visible;
      node.behind = node.group.position.z < -0.04;
      node.element.classList.toggle('offscreen', !visible);
      node.element.classList.toggle('behind', node.behind);
      node.element.setAttribute('aria-hidden', String(!visible));
      node.element.tabIndex = visible ? 0 : -1;
      if (!visible) return;
      node.element.style.left = `${x.toFixed(1)}px`;
      node.element.style.top = `${y.toFixed(1)}px`;
      node.element.style.setProperty('--link-scale', THREE.MathUtils.clamp(1.08 - projected.z * 0.1, 0.78, 1.05).toFixed(3));
    });
  };

  const links = (): { label: string; href: string; x: number; y: number; visible: boolean; behind: boolean; absorption: number }[] => nodes.map((node) => ({
    label: node.config.label,
    href: node.element.href,
    x: Number.parseFloat(node.element.style.left),
    y: Number.parseFloat(node.element.style.top),
    visible: node.visible,
    behind: node.behind,
    absorption: Number(node.absorption.toFixed(3)),
  }));

  setParams(params);
  return { root, setParams, update, project, links };
}
