import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { PosterAds } from './src/PosterAds.js';
import { FIDSBoard } from './src/FIDSBoard.js';
import { batchStaticMeshes, batchAdScreens, batchFids, countDraws } from './src/batchStatic.js';
import { SSAOPass } from './src/SSAOPass.js';

const params = new URLSearchParams(location.search);
const NIGHT = params.get('night') !== '0';
const FIXED_TIME = params.has('time') ? parseFloat(params.get('time')) : null;
const USE_POST = params.get('post') === '1'; // default: direct renderer.render, no composer
const USE_BATCH = params.get('batch') !== '0';
const FOCAL = 35;

// ---------------------------------------------------------------- model choice: v4 glb, else v3 glb, else placeholders
async function exists(url) {
  try { const r = await fetch(url, { method: 'HEAD', cache: 'no-store' }); return r.ok; } catch { return false; }
}
async function chooseModel() {
  if (params.get('model')) return { url: params.get('model'), note: 'query override' };
  if (await exists('./amd_t2_entrance.glb')) return { url: './amd_t2_entrance.glb', note: 'local' };
  if (await exists('/v4/amd_t2_entrance.glb')) return { url: '/v4/amd_t2_entrance.glb', note: 'v4' };
  if (await exists('/v3/amd_t2_entrance.glb')) return { url: '/v3/amd_t2_entrance.glb', note: 'v3 (no local or v4 glb)' };
  return { url: './test/placeholder_screens.glb', note: 'placeholders (no local/v3/v4 glb)' };
}

const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
const MAX_PR = 1.5;
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_PR));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
const EXPOSURE_DAY = 0.45;
const EXPOSURE_NIGHT = 1.15;
const SKY_SCALE = 0.22;
const ENV_DAY = 0.22;
const ENV_NIGHT = 0.08;
renderer.toneMappingExposure = EXPOSURE_DAY;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;
renderer.shadowMap.needsUpdate = true;
renderer.info.autoReset = false;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.1, 600);
camera.setFocalLength(FOCAL);
const controls = new OrbitControls(camera, renderer.domElement);

const pmrem = new THREE.PMREMGenerator(renderer);

// Sky lives in its own scene for PMREM capture, and a second copy is the visible background.
const skyScene = new THREE.Scene();
const sky = new Sky();
sky.scale.setScalar(450);
skyScene.add(sky);
const skyView = new Sky();
skyView.scale.setScalar(450);
scene.add(skyView);
const skyUniforms = sky.material.uniforms;
skyUniforms.turbidity.value = 6.5;
skyUniforms.rayleigh.value = 2.2;
skyUniforms.mieCoefficient.value = 0.005;
skyUniforms.mieDirectionalG.value = 0.8;
for (const k of ['turbidity', 'rayleigh', 'mieCoefficient', 'mieDirectionalG']) {
  skyView.material.uniforms[k].value = skyUniforms[k].value;
}

function dimSkyMaterial(mat, scale) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSkyScale = { value: scale };
    shader.fragmentShader = 'uniform float uSkyScale;\n' + shader.fragmentShader.replace(
      'gl_FragColor = vec4( texColor, 1.0 );',
      'gl_FragColor = vec4( texColor * uSkyScale, 1.0 );'
    );
  };
  mat.customProgramCacheKey = () => 'skyDim';
}
dimSkyMaterial(sky.material, SKY_SCALE);
dimSkyMaterial(skyView.material, SKY_SCALE);
skyView.name = 'ViewerSky';
sky.name = 'ViewerSkyPMREM';


let envRT = null;
let envUpdates = 0;
function rebuildEnvironment() {
  const next = pmrem.fromScene(skyScene, 0, 0.1, 1000);
  if (envRT) envRT.dispose();
  envRT = next;
  scene.environment = envRT.texture;
  envUpdates++;
}


const hemi = new THREE.HemisphereLight(0x8fa8d8, 0x0a0a10, 0.25);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0x9fb6ff, 0.35);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 220;
sun.shadow.camera.left = -70; sun.shadow.camera.right = 70;
sun.shadow.camera.top = 70; sun.shadow.camera.bottom = -70;
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.03;
scene.add(sun);
scene.add(sun.target);

let sunAzimuth = 35; // degrees
let sunElevationDeg = 45;
const sunDir = new THREE.Vector3();
function applySun(deg, { refreshEnv = true } = {}) {
  sunAzimuth = deg;
  // elevation follows the slider: low near 0/180, high at 90
  sunElevationDeg = 12 + 60 * Math.sin(THREE.MathUtils.degToRad(Math.max(0, Math.min(180, deg))));
  const el = THREE.MathUtils.degToRad(sunElevationDeg);
  const az = THREE.MathUtils.degToRad(deg - 90);
  const R = 90;
  sun.position.set(Math.cos(el) * Math.sin(az) * R, Math.sin(el) * R, Math.cos(el) * Math.cos(az) * R + 6);
  sun.target.position.set(0, 0, 6);
  sunDir.copy(sun.position).sub(sun.target.position).normalize();
  // Night toggle drops the sky sun below the horizon so the sky and its reflections go dark.
  const skyEl = nightOn ? THREE.MathUtils.degToRad(-6) : el;
  const skyPos = new THREE.Vector3(Math.cos(skyEl) * Math.sin(az), Math.sin(skyEl), Math.cos(skyEl) * Math.cos(az));
  sky.material.uniforms.sunPosition.value.copy(skyPos);
  skyView.material.uniforms.sunPosition.value.copy(skyPos);
  renderer.shadowMap.needsUpdate = true; // refresh shadows only when the sun moves
  stats.shadowUpdates++;
  if (refreshEnv) rebuildEnvironment();
  if (carousel && carousel.setSunElevation) carousel.setSunElevation(sunElevationDeg);
  updateWarmLights();
}

// ---------------------------------------------------------------- post processing (HDR)
const pr = renderer.getPixelRatio();
const hdr = new THREE.WebGLRenderTarget(Math.floor(innerWidth * pr), Math.floor(innerHeight * pr), { type: THREE.HalfFloatType, samples: 4 });
const composer = new EffectComposer(renderer, hdr);
const ssao = new SSAOPass(scene, camera, Math.floor(innerWidth * pr), Math.floor(innerHeight * pr), { scale: 0.5, radius: 0.7, intensity: 0.6 });
composer.addPass(ssao);
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.22, 0.4, 0.95);
composer.addPass(bloom);
composer.addPass(new OutputPass());

let carousel = null;
let fids = null;
let nightOn = NIGHT;
let batchInfo = null;
const stats = { shadowUpdates: 0, mainDrawCalls: 0, totalDrawCalls: 0, postDrawCalls: 0, fps: 0, drawsBefore: 0, drawsAfter: 0 };
const hud = document.getElementById('hud');
const perf = document.getElementById('perf');

const WARM_3000K = new THREE.Color(1.0, 0.69, 0.42);
const GLOW_MATS = [
  'Mat_Downlight_Emissive', 'Mat_HighBay_LED_Emissive',
  'Mat_Interior_Warm_Light_Strip', 'Mat_Ceiling_Baffle_Warm',
  'Mat_Sign_Face', 'Mat_Sign_Halo',
];
const glowFound = {};
const glowMats = [];
const fillLights = [];

function setupWarmLights(root) {
  const seen = new Set();
  root.traverse((o) => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (!m || !GLOW_MATS.includes(m.name) || seen.has(m)) continue;
      seen.add(m);
      glowFound[m.name] = true;
      glowMats.push({
        mat: m,
        baseIntensity: m.emissiveIntensity,
        baseColor: m.emissive.clone(),
      });
    }
  });
  for (const name of GLOW_MATS) if (!(name in glowFound)) glowFound[name] = false;
  // Three wide warm spot lights under the canopy. Always in the scene; intensity carries day/night.
  const spots = [
    [-18, 10.2, 6.0],
    [0, 10.2, 6.0],
    [18, 10.2, 6.0],
  ];
  for (const [x, y, z] of spots) {
    const light = new THREE.SpotLight(WARM_3000K, 0, 42, Math.PI / 3.1, 0.65, 1.2);
    light.position.set(x, y, z);
    light.target.position.set(x, 0, z + 1.5);
    light.castShadow = false;
    light.name = 'CanopyWarmFill';
    scene.add(light);
    scene.add(light.target);
    fillLights.push(light);
  }
}

function warmAmount() {
  if (nightOn) return 1;
  // smooth ramp as the sun drops: full below ~16 deg, none above ~32 deg
  const t = THREE.MathUtils.clamp((32 - sunElevationDeg) / 16, 0, 1);
  return t * t * (3 - 2 * t);
}

function updateWarmLights() {
  const w = warmAmount();
  for (const g of glowMats) {
    g.mat.emissive.copy(g.baseColor).lerp(WARM_3000K, w);
    g.mat.emissiveIntensity = g.baseIntensity * (1 + 1.6 * w);
  }
  for (const l of fillLights) l.intensity = 180 * w;
  const nightMix = nightOn ? 1 : w;
  renderer.toneMappingExposure = THREE.MathUtils.lerp(EXPOSURE_DAY, EXPOSURE_NIGHT, nightMix);
}

function setNight(on) {
  nightOn = on;
  hemi.intensity = on ? 0.18 : 0.55;
  sun.intensity = on ? 0.15 : 2.2;
  sun.color.set(on ? 0x9fb6ff : 0xfff1dc);
  scene.environmentIntensity = on ? ENV_NIGHT : ENV_DAY;
  if (carousel) carousel.setNight(on);
  if (fids) fids.setNight(on);
  applySun(sunAzimuth); // moves sky sun, rebuilds environment, updates shadows
  document.getElementById('night').textContent = `Night: ${on ? 'on' : 'off'}`;
}

// Camera: 1.75 m eye height above the sidewalk, 35 mm, looking up at the V-columns and canopy.
function isWalkway(o) {
  if (/Walkway_Granite|Granite_Walkway/.test(o.name || '')) return true;
  const mats = Array.isArray(o.material) ? o.material : [o.material];
  return mats.some((m) => m && /Granite_Walkway|Walkway_Granite/.test(m.name || ''));
}

function walkwayTop(o) {
  // Combined static mesh: use the material group if the mesh has several materials.
  const mats = Array.isArray(o.material) ? o.material : [o.material];
  const idx = mats.findIndex((m) => m && /Granite_Walkway|Walkway_Granite/.test(m.name || ''));
  const geo = o.geometry;
  if (Array.isArray(o.material) && idx >= 0 && geo.groups && geo.groups.length) {
    const pos = geo.attributes.position;
    let top = -Infinity;
    const v = new THREE.Vector3();
    for (const g of geo.groups) {
      if (g.materialIndex !== idx) continue;
      for (let i = g.start; i < g.start + g.count; i++) {
        const vi = geo.index ? geo.index.getX(i) : i;
        v.fromBufferAttribute(pos, vi).applyMatrix4(o.matrixWorld);
        if (v.y > top) top = v.y;
      }
    }
    if (top > -Infinity) return top;
  }
  return new THREE.Box3().setFromObject(o).max.y;
}

function camWalkTop(modelRoot) {
  let top = 0.15;
  modelRoot.traverse((o) => {
    if (o.isMesh && isWalkway(o)) top = walkwayTop(o);
  });
  return top;
}

function placeCamera(modelRoot) {
  modelRoot.updateWorldMatrix(true, true);
  const box = new THREE.Box3().setFromObject(modelRoot);
  // Entrance doors sit in the curtain wall at z ~ 0, centred on x = 0. The forecourt,
  // canopy lip and Terminal 2 letters are on +Z, so the front faces +Z.
  const doorX = 0;
  const doorZ = 0;
  controls.target.set(doorX, 5.6, doorZ); // raised so the Terminal 2 sign is not cut off
  camera.position.set(doorX, 2.4, box.max.z + 22);
  camera.fov = 38;
  camera.updateProjectionMatrix();
  controls.update();
  return {
    box: { min: box.min.toArray(), max: box.max.toArray() },
    front: '+Z',
    position: camera.position.toArray(),
    target: controls.target.toArray(),
    fov: camera.fov,
  };
}

function addGroundPlane(modelRoot) {
  const box = new THREE.Box3().setFromObject(modelRoot);
  const size = Math.max(box.max.x - box.min.x, box.max.z - box.min.z) * 4 + 80;
  const geo = new THREE.PlaneGeometry(size, size);
  const mat = new THREE.MeshStandardMaterial({ color: 0x6e6a62, roughness: 0.95, metalness: 0 });
  const ground = new THREE.Mesh(geo, mat);
  ground.name = 'ViewerGround';
  ground.rotation.x = -Math.PI / 2;
  // Existing ground bottoms out near y = -0.08; sit just below to avoid z-fighting.
  ground.position.set((box.min.x + box.max.x) / 2, Math.min(box.min.y, -0.08) - 0.04, (box.min.z + box.max.z) / 2);
  ground.receiveShadow = true;
  scene.add(ground);
  return ground;
}

const draco = new DRACOLoader().setDecoderPath('./vendor/draco/');
const loader = new GLTFLoader().setDRACOLoader(draco);

function loadGLB(url) {
  return new Promise((resolve, reject) => loader.load(url, resolve, undefined, reject));
}

let modelInfo = {};
const loaded = (async () => {
  let choice = await chooseModel();
  let gltf;
  try {
    gltf = await loadGLB(choice.url);
  } catch (e) {
    if (choice.note === 'local' && await exists('/v4/amd_t2_entrance.glb')) {
      choice = { url: '/v4/amd_t2_entrance.glb', note: 'v4 (local glb unreadable: ' + e.message + ')' };
      try { gltf = await loadGLB(choice.url); }
      catch (e2) {
        choice = { url: '/v3/amd_t2_entrance.glb', note: 'v3 (local and v4 glb unreadable: ' + e2.message + ')' };
        gltf = await loadGLB(choice.url);
      }
    } else if (choice.note === 'local' || choice.note === 'v4') {
      choice = { url: '/v3/amd_t2_entrance.glb', note: 'v3 (' + choice.note + ' glb unreadable: ' + e.message + ')' };
      gltf = await loadGLB(choice.url);
    } else throw e;
  }
  const root = gltf.scene;
  scene.add(root);
  root.updateWorldMatrix(true, true);
  addGroundPlane(root);

  let hasAds = false;
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true;
    o.receiveShadow = true;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    if (mats.some((m) => m && /^Mat_AdScreen_[123]/.test(m.name))) hasAds = true;
    for (const m of mats) {
      if (m && /^(Mat_Glass_Curtain|Mat_Aluminum_Fascia|Mat_Glass_Tempered_Cover)$/.test(m.name)) {
        m.envMapIntensity = 1.35;
      }
    }
  });

  let adRoot = root;
  let placeholderAdded = false;
  if (!hasAds && !choice.url.includes('placeholder')) {
    const ph = await loadGLB('./test/placeholder_screens.glb');
    // park placeholder screens off to the side of the terminal
    ph.scene.position.set(0, 0, 0);
    scene.add(ph.scene);
    adRoot = ph.scene;
    placeholderAdded = true;
  }

  root.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (!m) continue;
      if (m.name === 'Mat_Mullion_Aluminum') {
        m.metalness = 0.6;
        m.roughness = 0.35;
        m.color.set('#9aa3ad');
        m.needsUpdate = true;
      }
      if (m.name === 'Mat_Asphalt_Road') {
        // Keep the dark grey textured road; tint the texture toward #2b2e33.
        m.color.set('#2b2e33');
      }
    }
  });

  carousel = new PosterAds(adRoot, { night: NIGHT, lightParent: scene, renderer });
  await carousel.ready();
  if (FIXED_TIME !== null) { carousel.time = FIXED_TIME; carousel.update(0); }

  // FIDS boards: real Mat_FIDS screens when the model has them, otherwise one placeholder 16:9 board.
  fids = new FIDSBoard(root, {
    night: NIGHT,
    placeholderParent: scene,
    placeholderPosition: [0, (camWalkTop(root)) + 2.4, 6.9],
  });

  stats.drawsBefore = countDraws(scene);
  if (USE_BATCH) {
    batchInfo = batchStaticMeshes(scene, { minInstances: 3 });
  }
  if (USE_BATCH) batchAdScreens(scene);
  if (USE_BATCH) batchFids(scene);
  stats.drawsAfter = countDraws(scene);

  setupWarmLights(root);
  const cam = placeCamera(root);
  setNight(NIGHT);
  renderer.shadowMap.needsUpdate = true;

  modelInfo = { url: choice.url, note: choice.note, hasAds, placeholderAdded, camera: cam };
  window.__ads = {
    carousel, fids, scene, renderer, camera, controls, composer, ssao, bloom, setNight, applySun,
    stats, modelInfo, batchInfo, sun, THREE, glowFound, fillLights, getEnvUpdates: () => envUpdates, rebuildEnvironment,
  };
})();
window.__ready = loaded;

document.getElementById('night').onclick = () => setNight(!nightOn);
const sunSlider = document.getElementById('sun');
document.getElementById('sunval').textContent = sunSlider.value + '°';
let envTimer = 0;
let envPending = false;
function scheduleEnv() {
  envPending = true;
  if (envTimer) return;
  envTimer = setTimeout(() => {
    envTimer = 0;
    if (!envPending) return;
    envPending = false;
    rebuildEnvironment();
  }, 160);
}
sunSlider.addEventListener('input', () => {
  applySun(parseFloat(sunSlider.value), { refreshEnv: false });
  scheduleEnv();
  document.getElementById('sunval').textContent = sunSlider.value + '°';
});
sunSlider.addEventListener('change', () => {
  envPending = false;
  if (envTimer) { clearTimeout(envTimer); envTimer = 0; }
  rebuildEnvironment(); // final update on release
});
applySun(parseFloat(sunSlider.value));

// ---------------------------------------------------------------- loop
const clock = new THREE.Clock();
let fpsAcc = 0, fpsN = 0;
function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 0.1);
  if (carousel && FIXED_TIME === null) carousel.update(dt);
  if (fids) fids.update();
  controls.update();

  const shadowsRefreshing = renderer.shadowMap.needsUpdate;
  renderer.info.reset();
  if (USE_POST) composer.render();
  else renderer.render(scene, camera);
  stats.totalDrawCalls = renderer.info.render.calls;
  if (!USE_POST && !shadowsRefreshing) stats.mainDrawCalls = renderer.info.render.calls;

  fpsAcc += dt; fpsN++;
  if (fpsAcc >= 0.5) {
    stats.fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0;
    perf.textContent = `${stats.fps.toFixed(0)} FPS\ndraw calls ${stats.mainDrawCalls} scene · +${stats.postDrawCalls} post`;
  }
  if (carousel && hud.style.display !== 'none') {
    const st = carousel.getState();
    hud.textContent = `${modelInfo.url || ''}\nnight ${nightOn ? 'on' : 'off'} · t=${carousel.time.toFixed(1)}s · uploads ${carousel.stats.textureUploads}\n` +
      st.map((c) => `${c.key} a=${c.aspect} → ${c.current}${c.fade ? ` (fade ${c.fade})` : ''}`).join('\n');
  }
}
frame();

// Measure main-scene draw calls separately from post passes, once the scene is ready.
loaded.then(() => {
  renderer.shadowMap.needsUpdate = true;
  renderer.render(scene, camera); // refresh shadow map once
  renderer.shadowMap.needsUpdate = false;
  renderer.info.reset();
  renderer.render(scene, camera); // steady-state main scene, shadows not re-rendered
  stats.mainDrawCalls = renderer.info.render.calls;
  renderer.info.reset();
  if (USE_POST) composer.render(); else renderer.render(scene, camera);
  stats.totalDrawCalls = renderer.info.render.calls;
  stats.postDrawCalls = stats.totalDrawCalls - stats.mainDrawCalls;
  // shadow map refresh happened during the measurement render; keep it static afterwards
  renderer.shadowMap.needsUpdate = false;
});

addEventListener('resize', () => {
  const w = innerWidth, h = innerHeight;
  camera.aspect = w / h;
  camera.fov = 38;
  camera.updateProjectionMatrix(); // keep the requested 38 degree fov after resize
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_PR));
  renderer.setSize(w, h);
  composer.setPixelRatio(renderer.getPixelRatio());
  composer.setSize(w, h);
});
