/**
 * PosterAds — rotating poster images on Mat_AdScreen_1..3.
 *
 * Loads ./ads/ad_01.jpg .. ad_08.jpg once each (missing files are skipped).
 * UVs are rewritten so each poster is upright and not mirrored, then cover-cropped
 * with texture.repeat/offset so the image is not stretched.
 * Cross-fades in the shader between two poster textures; no canvas re-uploads.
 */
import * as THREE from 'three';
import { materialIndexOf, analyzeMeshSlot, describeCluster, splitMeshFaces, AD_SCREEN_MATERIALS } from './AdCarousel.js';

export const POSTER_FILES = [
  { file: 'ad_01.jpg', label: 'Etihad' },
  { file: 'ad_02.jpg', label: 'DAMAC' },
  { file: 'ad_03.jpg', label: 'DAMAC' },
  { file: 'ad_04.jpg', label: 'Emaar Valia' },
  { file: 'ad_05.jpg', label: 'Emirates' },
  { file: 'ad_06.jpg', label: 'IndiGo' },
  { file: 'ad_07.jpg', label: 'Emaar Creek Beach' },
  { file: 'ad_08.jpg', label: 'ad_08' },
];

// Forecourt totems, left to right, and the poster each one starts on.
const TOTEM_START = [
  { match: /LED_Totem_1/, label: 'Emirates', file: 'ad_05.jpg' },
  { match: /LED_Totem_2/, label: 'IndiGo', file: 'ad_06.jpg' },
  { match: /LED_Totem_3/, label: 'Emaar', file: 'ad_04.jpg' },
  { match: /LED_Totem_4/, label: 'Etihad', file: 'ad_01.jpg' },
];

const INTERVAL = 9;
const FADE = 1.1;

function loadOne(loader, url) {
  return new Promise((resolve) => {
    loader.load(url, (tex) => resolve(tex), undefined, () => resolve(null));
  });
}

function averageColor(image) {
  const c = document.createElement('canvas');
  c.width = 16; c.height = 16;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(image, 0, 0, 16, 16);
  const d = ctx.getImageData(0, 0, 16, 16).data;
  let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; }
  return new THREE.Color(r / n / 255, g / n / 255, b / n / 255);
}

function uprightUV(desc, s, t) {
  const [sMin, tMin, sMax, tMax] = desc.uvBounds;
  const sr = (sMax - sMin) || 1;
  const tr = (tMax - tMin) || 1;
  const qx = (s - sMin) / sr;
  const qy = (t - tMin) / tr;
  const [tlx, tly] = desc.TL;
  const [trx, try_] = desc.TR;
  const [blx, bly] = desc.BL;
  const exx = trx - tlx, exy = try_ - tly;
  const eyx = blx - tlx, eyy = bly - tly;
  const det = exx * eyy - eyx * exy;
  if (Math.abs(det) < 1e-12) return [qx, qy];
  const dx = qx - tlx, dy = qy - tly;
  const u = (dx * eyy - dy * eyx) / det;
  const v = (exx * dy - exy * dx) / det;
  return [u, v];
}

function coverCrop(tex, posterAspect, screenAspect) {
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  if (posterAspect > screenAspect) {
    const rx = screenAspect / posterAspect;
    tex.repeat.set(rx, 1);
    tex.offset.set((1 - rx) / 2, 0);
  } else {
    const ry = posterAspect / screenAspect;
    tex.repeat.set(1, ry);
    tex.offset.set(0, (1 - ry) / 2);
  }
  tex.needsUpdate = true;
}

function totemOf(name) {
  for (let i = 0; i < TOTEM_START.length; i++) if (TOTEM_START[i].match.test(name || '')) return i;
  return -1;
}

export class PosterAds {
  constructor(root, options = {}) {
    this.root = root;
    this.opts = options;
    this.renderer = options.renderer || null;
    this.night = options.night !== false;
    this.sunElevationDeg = options.sunElevationDeg ?? 45;
    this.time = 0;
    this.screens = [];
    this.channels = [];
    this.posters = [];
    this.lights = [];
    this.stats = { textureUploads: 0 };
    this._disposed = false;
    this._collect();
  }

  async ready() {
    const loader = new THREE.TextureLoader();
    const maxAniso = this.renderer ? this.renderer.capabilities.getMaxAnisotropy() : 8;
    const loaded = await Promise.all(POSTER_FILES.map(async (p) => {
      const tex = await loadOne(loader, './ads/' + p.file);
      if (!tex) return null;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = maxAniso;
      tex.flipY = false; // match glTF UV convention; orientation is baked into rewritten UVs
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      const img = tex.image;
      return {
        file: p.file,
        label: p.label,
        texture: tex,
        aspect: img && img.height ? img.width / img.height : 1,
        color: img ? averageColor(img) : new THREE.Color(0xffffff),
      };
    }));
    this.posters = loaded.filter(Boolean);
    if (this._disposed) return this;
    this._buildChannels();
    this._buildLights();
    this._apply(true);
    return this;
  }

  _collect() {
    const names = AD_SCREEN_MATERIALS;
    this.root.updateWorldMatrix(true, true);
    const found = [];
    this.root.traverse((obj) => {
      if (!obj.isMesh || !obj.material) return;
      if (Array.isArray(obj.material)) {
        obj.material.forEach((m, slot) => {
          const mi = materialIndexOf(m && m.name, names);
          if (mi >= 0) found.push({ mesh: obj, slot, material: m, matIndex: mi });
        });
      } else {
        const mi = materialIndexOf(obj.material.name, names);
        if (mi >= 0) found.push({ mesh: obj, slot: null, material: obj.material, matIndex: mi });
      }
    });

    const pending = [];
    for (const f of found) {
      const clusters = analyzeMeshSlot(f.mesh, f.slot);
      if (!clusters.length) continue;
      clusters.sort((x, y) => y.area - x.area);
      const faces = [];
      for (const c of clusters) {
        if (c.area < clusters[0].area * 0.15) continue;
        const desc = describeCluster(c);
        faces.push({ desc, area: c.area });
      }
      if (!faces.length) faces.push({ desc: describeCluster(clusters[0]), area: clusters[0].area });
      pending.push({ f, faces, original: f.mesh.material });
    }

    const byMesh = new Map();
    for (const p of pending) {
      if (!byMesh.has(p.f.mesh)) byMesh.set(p.f.mesh, []);
      byMesh.get(p.f.mesh).push(p);
    }
    for (const [mesh, list] of byMesh) {
      if (!list.some((p) => p.faces.length > 1)) continue;
      // splitMeshFaces expects faces with key/ids; only call if compatible
      try { splitMeshFaces(mesh, list); } catch { /* single face fallback */ }
    }

    for (const p of pending) {
      for (const face of p.faces) {
        this.screens.push({
          mesh: p.f.mesh,
          slot: face.slot !== undefined ? face.slot : p.f.slot,
          material: p.f.material,
          matIndex: p.f.matIndex,
          original: p.original,
          desc: face.desc,
          totem: totemOf(p.f.mesh.name),
        });
      }
    }
  }

  _rewriteUVs(screen) {
    const mesh = screen.mesh;
    if (!mesh.userData.__posterUvDone) {
      mesh.geometry = mesh.geometry.clone();
      mesh.userData.__posterUvDone = true;
    }
    const uv = mesh.geometry.attributes.uv;
    if (!uv) return;
    const desc = screen.desc;
    for (let i = 0; i < uv.count; i++) {
      const [u, v] = uprightUV(desc, uv.getX(i), uv.getY(i));
      uv.setXY(i, u, v);
    }
    uv.needsUpdate = true;
  }

  _buildChannels() {
    const byKey = new Map();
    const arrayClones = new Map();
    for (const s of this.screens) {
      this._rewriteUVs(s);
      // One channel per forecourt totem so the four totems can start on different posters.
      // Front and back of the same totem share that channel. Other ad screens share by aspect.
      const aspectKey = s.desc.aspect.toFixed(2);
      const key = s.totem >= 0 ? `totem${s.totem}|${aspectKey}` : `other|${s.matIndex}|${aspectKey}`;
      let ch = byKey.get(key);
      if (!ch) {
        ch = {
          key, totem: s.totem, aspect: s.desc.aspect, screens: [], material: null,
          textures: [], current: 0, next: 0, fade: 0, start: 0,
        };
        byKey.set(key, ch);
        this.channels.push(ch);
      }
      ch.screens.push(s);
      if (!ch.material) {
        const m = s.material.clone();
        m.name = `${s.material.name}__poster_${key.replace(/[^a-z0-9]+/gi, '_')}`;
        ch.material = m;
      }
      if (s.slot === null) s.mesh.material = ch.material;
      else {
        let arr = arrayClones.get(s.mesh);
        if (!arr) { arr = s.mesh.material.slice(); arrayClones.set(s.mesh, arr); s.mesh.material = arr; }
        arr[s.slot] = ch.material;
      }
      s.assigned = ch;
    }

    const n = this.posters.length;
    for (const ch of this.channels) {
      ch.textures = this.posters.map((p) => {
        const t = p.texture.clone();
        t.colorSpace = THREE.SRGBColorSpace;
        t.flipY = false;
        t.anisotropy = p.texture.anisotropy;
        coverCrop(t, p.aspect, ch.aspect || 1);
        return t;
      });
      if (ch.totem >= 0) {
        const want = TOTEM_START[ch.totem].file;
        const idx = this.posters.findIndex((p) => p.file === want);
        ch.start = idx >= 0 ? idx : 0;
      } else {
        ch.start = ch.screens[0].matIndex % Math.max(n, 1);
      }
      const m = ch.material;
      const first = ch.textures[ch.start] || null;
      m.map = first;
      m.emissiveMap = first;
      m.color.set(0xffffff);
      m.emissive.set(0xffffff);
      m.roughness = 0.14;
      m.metalness = 0;
      m.emissiveIntensity = this._emissive();
      this._shader(ch);
      m.needsUpdate = true;
    }
  }

  _shader(ch) {
    const m = ch.material;
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uPosterB = { value: ch.textures[ch.start] || null };
      shader.uniforms.uPosterFade = { value: 0 };
      shader.uniforms.uLedStrength = { value: 0.12 };
      ch.shader = shader;
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <map_fragment>', `
#ifdef USE_MAP
  vec4 sampledDiffuseColor = mix(texture2D(map, vMapUv), texture2D(uPosterB, vMapUv), uPosterFade);
  diffuseColor *= sampledDiffuseColor;
#endif`)
        .replace('#include <emissivemap_fragment>', `
#ifdef USE_EMISSIVEMAP
  vec4 emissiveA = texture2D(emissiveMap, vEmissiveMapUv);
  vec4 emissiveB = texture2D(uPosterB, vEmissiveMapUv);
  vec3 poster = mix(emissiveA.rgb, emissiveB.rgb, uPosterFade);
  vec2 ledUv = vEmissiveMapUv * vec2(180.0, 180.0);
  vec2 f = fract(ledUv);
  vec2 g = min(f, 1.0 - f);
  float line = 1.0 - smoothstep(0.0, 0.12, min(g.x, g.y));
  totalEmissiveRadiance *= poster * (1.0 - uLedStrength * line);
#endif`)
        .replace('void main() {', 'uniform sampler2D uPosterB;\nuniform float uPosterFade;\nuniform float uLedStrength;\nvoid main() {');
    };
    m.customProgramCacheKey = () => 'posterCrossfade';
  }

  _emissive() {
    if (this.night) return 1.25;
    // bright daylight 0.55, dusk 1.25. Elevation ~72 is bright, ~12 is low sun.
    const t = THREE.MathUtils.clamp((40 - this.sunElevationDeg) / 28, 0, 1);
    const s = t * t * (3 - 2 * t);
    return THREE.MathUtils.lerp(0.55, 1.25, s);
  }

  setNight(on) {
    this.night = !!on;
    this._applyIntensity();
    this._updateLights();
  }

  setSunElevation(deg) {
    this.sunElevationDeg = deg;
    this._applyIntensity();
  }

  _applyIntensity() {
    const v = this._emissive();
    for (const ch of this.channels) if (ch.material) ch.material.emissiveIntensity = v;
  }

  _buildLights() {
    const parent = this.opts.lightParent || this.root.parent || this.root;
    const picks = this.channels.filter((ch) => ch.totem >= 0);
    for (const ch of picks) {
      const s = ch.screens[0];
      const light = new THREE.PointLight(0xffffff, 0, 9, 2);
      light.position.copy(s.desc.center).addScaledVector(s.desc.normal, 1.2);
      light.castShadow = false;
      light.name = 'PosterAccent_' + ch.key;
      parent.add(light);
      this.lights.push({ light, channel: ch });
    }
  }

  _updateLights() {
    for (const l of this.lights) {
      const ch = l.channel;
      const a = this.posters[ch.current];
      const b = this.posters[ch.next];
      if (!a) continue;
      l.light.color.copy(a.color);
      if (b && ch.fade > 0) l.light.color.lerp(b.color, ch.fade);
      l.light.intensity = this.night ? 12 : 0;
      l.light.visible = true;
    }
  }

  _state(ch) {
    const n = this.posters.length;
    if (!n) return { current: 0, next: 0, fade: 0 };
    const cycle = Math.floor(this.time / INTERVAL);
    const local = this.time - cycle * INTERVAL;
    const current = (ch.start + cycle) % n;
    const next = (current + 1) % n;
    let fade = 0;
    const fadeStart = INTERVAL - FADE;
    if (local > fadeStart) {
      const x = (local - fadeStart) / FADE;
      fade = x * x * (3 - 2 * x);
    }
    return { current, next, fade };
  }

  _apply() {
    for (const ch of this.channels) {
      const st = this._state(ch);
      ch.current = st.current;
      ch.next = st.next;
      ch.fade = st.fade;
      const a = ch.textures[st.current];
      const b = ch.textures[st.next];
      if (!a) continue;
      if (ch.material.map !== a) {
        ch.material.map = a;
        ch.material.emissiveMap = a;
      }
      if (ch.shader) {
        ch.shader.uniforms.uPosterB.value = b || a;
        ch.shader.uniforms.uPosterFade.value = st.fade;
      }
    }
    this._updateLights();
  }

  update(dt) {
    if (this._disposed) return;
    this.time += dt;
    this._apply();
  }

  getState() {
    return this.channels.map((ch) => ({
      key: ch.key,
      totem: ch.totem,
      aspect: +ch.aspect.toFixed(3),
      meshes: ch.screens.map((s) => s.mesh.name),
      current: this.posters[ch.current] ? this.posters[ch.current].label : null,
      next: this.posters[ch.next] ? this.posters[ch.next].label : null,
      fade: +ch.fade.toFixed(3),
      start: this.posters[ch.start] ? this.posters[ch.start].file : null,
    }));
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    const restored = new Set();
    for (const s of this.screens) {
      if (restored.has(s.mesh)) continue;
      restored.add(s.mesh);
      s.mesh.material = s.original;
    }
    for (const ch of this.channels) {
      for (const t of ch.textures) t.dispose();
      if (ch.material) ch.material.dispose();
    }
    for (const p of this.posters) p.texture.dispose();
    for (const l of this.lights) {
      l.light.removeFromParent();
      l.light.dispose();
    }
  }
}
