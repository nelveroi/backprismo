import './style.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { buildBlackHole, PALETTES } from './blackhole';
import { buildOrbitalLinks } from './orbital';
import { buildLensPass } from './lenspass';
import { buildAudio } from './audio';
import { buildPanel, DEFAULT_CONTROLS, type ControlState } from './ui';

const canvas = document.getElementById('scene') as HTMLCanvasElement;
const loader = document.getElementById('loader')!;
const muteBtn = document.getElementById('mute') as HTMLButtonElement;
const settingsBtn = document.getElementById('settings-toggle') as HTMLButtonElement;
const panelEl = document.getElementById('panel')!;
const panelClose = document.getElementById('panel-close') as HTMLButtonElement;
const panelScroll = document.getElementById('panel-scroll')!;

const controls: ControlState = { ...DEFAULT_CONTROLS };
const mobileMq = window.matchMedia('(max-width: 760px)');

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = controls.exposure;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x000000);
scene.fog = new THREE.FogExp2(0x000000, 0.018);

const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
camera.position.set(0.12, 0.06, 2.9);

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.38;

const ambient = new THREE.AmbientLight(0x243044, 0.14);
scene.add(ambient);
const keyLight = new THREE.DirectionalLight(PALETTES[0].key.getHex(), 1.1);
keyLight.position.set(2.5, 3.5, 4);
scene.add(keyLight);
const rimLight = new THREE.DirectionalLight(0x9bbcff, 0.65);
rimLight.position.set(-3, 1.5, -2);
scene.add(rimLight);
const fillLight = new THREE.DirectionalLight(0xffb6d9, 0.15);
fillLight.position.set(-1.5, -2.5, 2);
scene.add(fillLight);

const hole = buildBlackHole();
scene.add(hole.root);
const orbital = buildOrbitalLinks(document.getElementById('orbit-links')!, 'https://t.me/nelveroilbello');
scene.add(orbital.root);
const holeWorld = new THREE.Vector3(0, 0, 0);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const lens = buildLensPass();
composer.addPass(lens.pass);
const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.32, 0.62, 0.86);
composer.addPass(bloom);
composer.addPass(new OutputPass());

const orbit = new OrbitControls(camera, canvas);
orbit.enableDamping = true;
orbit.dampingFactor = 0.055;
orbit.minDistance = 1.65;
orbit.maxDistance = 6;
orbit.enablePan = false;
orbit.enableZoom = false;
orbit.autoRotate = controls.autoOrbit;
orbit.autoRotateSpeed = controls.orbitSpeed * 0.75;
orbit.target.copy(holeWorld);

const audio = buildAudio();
const pointerTarget = new THREE.Vector2(0.5, 0.5);
const pointerSmooth = new THREE.Vector2(0.5, 0.5);

window.addEventListener('pointermove', (event) => {
  pointerTarget.set(event.clientX / window.innerWidth, 1 - event.clientY / window.innerHeight);
}, { passive: true });
document.documentElement.addEventListener('pointerleave', () => pointerTarget.set(0.5, 0.5));
window.addEventListener('blur', () => pointerTarget.set(0.5, 0.5));

let scrollRaw = 0;
let scrollSmooth = 0;
let scrollSoundStep = -1;
let fpsText = '— FPS';

const readScroll = (): void => {
  const max = document.documentElement.scrollHeight - window.innerHeight;
  scrollRaw = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
  document.body.classList.toggle('scrolled', window.scrollY > 24);
  const step = Math.min(3, Math.floor(scrollRaw * 4));
  if (step > scrollSoundStep) {
    scrollSoundStep = step;
    if (step > 0) audio.swell(0.1 + step * 0.035);
  }
};
window.addEventListener('scroll', readScroll, { passive: true });
window.addEventListener('wheel', () => audio.start(), { once: true, passive: true });

const applyQuality = (): void => {
  const dpr = window.devicePixelRatio || 1;
  const cap = controls.quality === 0 ? 1 : controls.quality === 1 ? Math.min(1.5, dpr) : Math.min(2, dpr);
  renderer.setPixelRatio(cap);
  composer.setPixelRatio(cap);
  hole.setQuality(controls.quality);
  resize();
};

const applyAll = (): void => {
  hole.setParams({
    mass: controls.mass,
    dispersion: controls.dispersion,
    prismSpeed: controls.prismSpeed,
    diskSpeed: controls.diskSpeed,
    turbulence: controls.turbulence,
    glow: controls.glow,
    tilt: controls.tilt,
    palette: controls.palette,
    lens: controls.lens,
    corona: controls.corona,
  });
  keyLight.color.copy(PALETTES[controls.palette % PALETTES.length].key);
  orbital.setParams({ dispersion: controls.dispersion, glow: controls.glow, palette: controls.palette });
  renderer.toneMappingExposure = controls.exposure;
  orbit.autoRotate = controls.autoOrbit;
  orbit.autoRotateSpeed = controls.orbitSpeed * 0.75;
  audio.setIntensity(controls.glow, controls.dispersion, controls.mass);
};

const panel = buildPanel(panelScroll, controls, PALETTES.map((palette) => palette.name), (key, value) => {
  (controls as unknown as Record<string, number | boolean>)[key] = value;
  if (key === 'quality') applyQuality();
  applyAll();
  audio.start();
  audio.blip('click');
});

const setPanelOpen = (open: boolean): void => {
  panelEl.classList.toggle('open', open);
  panelEl.setAttribute('aria-hidden', String(!open));
  panelEl.inert = !open;
  settingsBtn.setAttribute('aria-expanded', String(open));
  settingsBtn.title = open ? 'Закрыть параметры' : 'Открыть параметры';
  if (open) {
    requestAnimationFrame(() => panelClose.focus());
  } else {
    settingsBtn.focus();
  }
};

settingsBtn.addEventListener('click', () => setPanelOpen(!panelEl.classList.contains('open')));
panelClose.addEventListener('click', () => setPanelOpen(false));
window.addEventListener('keydown', (event) => {
  audio.start();
  if (event.key === 'Escape' && panelEl.classList.contains('open')) setPanelOpen(false);
});
window.addEventListener('touchstart', () => audio.start(), { once: true, passive: true });
let pullPointerId: number | null = null;
let pulling = false;
const pullStart = new THREE.Vector2();
const pullCurrent = new THREE.Vector2();

const isOverBlackHole = (x: number, y: number): boolean => {
  projected.copy(holeWorld).project(camera);
  const distance = camera.position.distanceTo(holeWorld);
  const radius = hole.shadowRadius() * hole.root.scale.x
    / (distance * 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2))
    * window.innerHeight;
  const centerX = (projected.x * 0.5 + 0.5) * window.innerWidth;
  const centerY = (0.5 - projected.y * 0.5) * window.innerHeight;
  return Math.hypot(x - centerX, y - centerY) <= radius * 1.12;
};

const endPull = (event?: PointerEvent): void => {
  if (event && pullPointerId !== event.pointerId) return;
  pullPointerId = null;
  pulling = false;
};

canvas.addEventListener('pointerdown', (event) => {
  audio.start();
  if (panelEl.classList.contains('open')) setPanelOpen(false);
  if (event.button !== 0 || pullPointerId !== null || !isOverBlackHole(event.clientX, event.clientY)) return;
  pullPointerId = event.pointerId;
  pullStart.set(event.clientX, event.clientY);
});

window.addEventListener('pointermove', (event) => {
  if (pullPointerId !== event.pointerId) return;
  pullCurrent.set(event.clientX, event.clientY);
  if (pulling || pullCurrent.distanceTo(pullStart) < 7) return;
  pulling = true;
  hole.pulse(0.3);
  audio.swell(0.28);
}, { passive: true });
window.addEventListener('pointerup', endPull, { passive: true });
window.addEventListener('pointercancel', endPull, { passive: true });
window.addEventListener('blur', () => {
  pointerTarget.set(0.5, 0.5);
  endPull();
});

document.getElementById('act-reset')!.addEventListener('click', () => {
  Object.assign(controls, DEFAULT_CONTROLS);
  panel.sync(controls);
  applyQuality();
  applyAll();
  audio.blip('power');
});

document.getElementById('act-random')!.addEventListener('click', () => {
  const rnd = (min: number, max: number): number => min + Math.random() * (max - min);
  controls.mass = rnd(0.55, 1.9);
  controls.lens = rnd(0.35, 1.75);
  controls.corona = rnd(0.45, 1.65);
  controls.dispersion = rnd(0.2, 1);
  controls.prismSpeed = rnd(0.08, 1.25);
  controls.diskSpeed = rnd(0.1, 1.4);
  controls.turbulence = rnd(0.05, 0.95);
  controls.glow = rnd(0.45, 1.65);
  controls.tilt = rnd(0.05, 0.8);
  controls.palette = Math.floor(Math.random() * PALETTES.length);
  panel.sync(controls);
  applyAll();
  hole.pulse(1);
  audio.swell(1);
  audio.blip('rec');
});

document.getElementById('act-export')!.addEventListener('click', () => {
  composer.render();
  renderer.domElement.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'andrew-dokin-prism.png';
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
    audio.blip('rec');
  }, 'image/png');
});

muteBtn.addEventListener('click', () => {
  audio.start();
  const muted = !audio.isMuted();
  audio.setMuted(muted);
  muteBtn.setAttribute('aria-pressed', String(muted));
});

function resize(): void {
  const width = window.innerWidth;
  const height = window.innerHeight;
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height);
  composer.setSize(width, height);
  bloom.setSize(width, height);
  readScroll();
}
window.addEventListener('resize', resize);

const clock = new THREE.Clock();
const offset = new THREE.Vector3();
const projected = new THREE.Vector3();
const viewLocal = new THREE.Vector3();
let fpsAccum = 0;
let fpsFrames = 0;
let firstFrame = true;

applyQuality();
applyAll();
resize();

const tick = (): void => {
  requestAnimationFrame(tick);
  const dt = Math.min(clock.getDelta(), 0.05);
  const time = clock.elapsedTime;

  scrollSmooth = THREE.MathUtils.damp(scrollSmooth, scrollRaw, 5, dt);
  const progress = scrollSmooth;
  const eased = progress * progress * (3 - 2 * progress);

  orbit.target.copy(holeWorld);
  orbit.autoRotate = controls.autoOrbit && !pulling;
  orbit.update(dt);
  hole.root.quaternion.copy(camera.quaternion);
  const introScale = mobileMq.matches ? 5.1 : 5.7;
  const holeScale = THREE.MathUtils.lerp(introScale, 1, eased);
  hole.root.scale.setScalar(holeScale);

  offset.copy(camera.position).sub(orbit.target);
  const currentDistance = offset.length();
  if (currentDistance > 1e-5) {
    const desiredDistance = THREE.MathUtils.clamp(THREE.MathUtils.lerp(2.9, 2.05, eased), 1.65, 6);
    const nextDistance = THREE.MathUtils.damp(currentDistance, desiredDistance, 3.5, dt);
    camera.position.copy(orbit.target).add(offset.multiplyScalar(nextDistance / currentDistance));
  }

  hole.setParams({
    corona: controls.corona * (0.88 + progress * 0.3),
    lens: controls.lens * (0.82 + progress * 0.35),
  });

  viewLocal.copy(camera.position).normalize();
  hole.update(dt, time, viewLocal);
  if (pulling) hole.pulse(dt * 0.18);
  orbital.update(dt, time, camera.quaternion, holeScale, pulling);

  pointerSmooth.x = THREE.MathUtils.damp(pointerSmooth.x, pointerTarget.x, 8, dt);
  pointerSmooth.y = THREE.MathUtils.damp(pointerSmooth.y, pointerTarget.y, 8, dt);
  lens.setPointer(pointerSmooth.x, pointerSmooth.y);

  projected.copy(holeWorld).project(camera);
  const distance = camera.position.distanceTo(holeWorld);
  const radiusUv = hole.shadowRadius() * holeScale / (distance * 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
  lens.set(
    projected.x * 0.5 + 0.5,
    projected.y * 0.5 + 0.5,
    radiusUv,
    camera.aspect,
    controls.lens * (0.72 + progress * 0.5),
    controls.dispersion,
  );
  bloom.strength = (0.1 + controls.glow * 0.14 + progress * 0.04) * (mobileMq.matches ? 0.75 : 1);

  composer.render();
  orbital.project(camera, window.innerWidth, window.innerHeight);

  fpsAccum += dt;
  fpsFrames++;
  if (fpsAccum >= 0.5) {
    fpsText = `${Math.round(fpsFrames / fpsAccum)} FPS`;
    fpsAccum = 0;
    fpsFrames = 0;
  }

  if (firstFrame) {
    firstFrame = false;
    loader.classList.add('hidden');
  }
};
tick();

(window as unknown as Record<string, unknown>).__prism = {
  state: () => ({ ...controls }),
  set: (key: keyof ControlState, value: number | boolean) => {
    (controls as unknown as Record<string, number | boolean>)[key] = value;
    panel.sync(controls);
    if (key === 'quality') applyQuality();
    applyAll();
  },
  holeParams: () => ({ ...hole.params }),
  prismShape: () => hole.prismShape(),
  scroll: () => ({ raw: scrollRaw, smooth: scrollSmooth }),
  cam: () => ({ pos: camera.position.toArray(), target: orbit.target.toArray() }),
  lensInfo: () => ({
    center: lens.pass.uniforms.uCenter.value.toArray(),
    radius: lens.pass.uniforms.uRadius.value,
    strength: lens.pass.uniforms.uStrength.value,
    pointer: pointerSmooth.toArray(),
    objectScale: hole.root.scale.x,
  }),
  fps: () => fpsText,
  panel: () => panelEl.classList.contains('open'),
  interaction: () => ({ pulling, pointerId: pullPointerId }),
  orbitLinks: () => orbital.links(),
  modules: () => ({ hole: true, lens: true, orbitalLinks: true, starfield: false, camera: false, shards: hole.shardCount }),
};
