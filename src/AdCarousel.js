/**
 * AdCarousel — live rotating airport ad screens for the AMD T2 entrance.
 *
 * Finds meshes using Mat_AdScreen_1..3, replaces their look with a CanvasTexture carousel of
 * four programmatic billboard designs, cross-fading every 8 s, staggered per screen material.
 * Handles portrait totems and landscape lightboxes, glTF UV conventions, rotated / mirrored /
 * offset UVs, multi-material meshes, and adds cheap tinted bounce lights for night.
 */
import * as THREE from 'three';
import { AD_NAMES, AD_COLORS, renderAd, loadAdFonts, loadLogos, loadedLogos } from './totemAds.js';

export const AD_SCREEN_MATERIALS = ['Mat_AdScreen_1', 'Mat_AdScreen_2', 'Mat_AdScreen_3'];

const DEFAULTS = {
  night: true,                 // bounce lights on/off
  interval: 8,                 // seconds per ad
  fadeDuration: 1.2,           // seconds of cross-fade at the end of each interval
  stagger: [0, 1, 2],          // ad offset for Mat_AdScreen_1, _2, _3
  staggerTime: 0,              // optional seconds to delay each screen's cycle (0 = synchronised fades)
  longSide: 2048,              // texture resolution along the longer screen side
  emissiveIntensity: 1.35,      // night
  dayEmissiveIntensity: 0.65,  // day
  ledGrid: true,               // subtle micro-LED pixel grid (shader overlay, no redraws)
  ledGridCells: 220,           // grid cells along the longer screen side
  ledGridStrength: 0.16,
  logoBase: './logos/',
  maxLights: 6,                // cap on bounce lights
  lightIntensity: 14,          // candela per bounce light (night)
  lightDistance: 9,            // metres
  lightParent: null,           // Object3D to attach lights to (default: the glTF root's parent or root)
  anisotropy: 4,
  materialNames: AD_SCREEN_MATERIALS,
};

const _v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
const _uv = [new THREE.Vector2(), new THREE.Vector2(), new THREE.Vector2()];
const _e1 = new THREE.Vector3(), _e2 = new THREE.Vector3(), _n = new THREE.Vector3();

export function materialIndexOf(name, names) {
  if (!name) return -1;
  for (let i = 0; i < names.length; i++) {
    // tolerate Blender duplicate suffixes such as "Mat_AdScreen_1.001"
    if (name === names[i] || name.startsWith(names[i] + '.')) return i;
  }
  return -1;
}

/**
 * Analyses the triangles of `mesh` that use material slot `slot` (null = whole geometry).
 * Returns clusters of coplanar, similarly oriented faces with UV mapping info.
 */
export function analyzeMeshSlot(mesh, slot) {
  const geo = mesh.geometry;
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  if (!pos || !uv) return [];
  const index = geo.index;
  const triCount = (index ? index.count : pos.count) / 3;

  // triangle ranges for this slot
  const ranges = [];
  if (slot === null || !geo.groups || geo.groups.length === 0) ranges.push([0, triCount * 3]);
  else for (const g of geo.groups) if (g.materialIndex === slot) ranges.push([g.start, Math.min(g.start + g.count, triCount * 3)]);

  mesh.updateWorldMatrix(true, false);
  const mw = mesh.matrixWorld;
  const flip = mw.determinant() < 0 ? -1 : 1;

  const tris = [];
  for (const [start, end] of ranges) {
    for (let i = start; i + 2 < end + 1 && i + 2 < end; i += 3) {
      for (let k = 0; k < 3; k++) {
        const vi = index ? index.getX(i + k) : i + k;
        _v[k].fromBufferAttribute(pos, vi).applyMatrix4(mw);
        _uv[k].fromBufferAttribute(uv, vi);
      }
      _e1.subVectors(_v[1], _v[0]);
      _e2.subVectors(_v[2], _v[0]);
      _n.crossVectors(_e1, _e2);
      const twiceArea = _n.length();
      if (twiceArea < 1e-10) continue;
      _n.multiplyScalar(flip / twiceArea);

      // UV -> world affine: e = du * Tu + dv * Tv
      const du1 = _uv[1].x - _uv[0].x, dv1 = _uv[1].y - _uv[0].y;
      const du2 = _uv[2].x - _uv[0].x, dv2 = _uv[2].y - _uv[0].y;
      const det = du1 * dv2 - du2 * dv1;
      let Tu = null, Tv = null;
      if (Math.abs(det) > 1e-12) {
        Tu = new THREE.Vector3().copy(_e1).multiplyScalar(dv2).addScaledVector(_e2, -dv1).divideScalar(det);
        Tv = new THREE.Vector3().copy(_e2).multiplyScalar(du1).addScaledVector(_e1, -du2).divideScalar(det);
      }

      const tri = { n: _n.clone(), a: twiceArea / 2, Tu, Tv, p: [_v[0].clone(), _v[1].clone(), _v[2].clone()], uv: [_uv[0].clone(), _uv[1].clone(), _uv[2].clone()], ids: [] };
      for (let k = 0; k < 3; k++) tri.ids.push(index ? index.getX(i + k) : i + k);
      tris.push(tri);
      continue;
      const a = twiceArea / 2;
      cl.normal.addScaledVector(_n, a);
      cl.area += a;
      if (Tu) { cl.Tu.addScaledVector(Tu, a); cl.Tv.addScaledVector(Tv, a); cl.w += a; } else cl.noUv++;
      for (let k = 0; k < 3; k++) { cl.pts.push(_v[k].clone()); cl.uvs.push(_uv[k].clone()); }
    }
  }
  // Connected components (shared vertex index or shared position) so separate screens inside one
  // mesh/primitive are analysed individually, even when they face the same way.
  const parent = tris.map((_, i) => i);
  const find = (x) => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
  const seen = new Map();
  tris.forEach((t, i) => {
    for (let k = 0; k < 3; k++) {
      const keys = ['i' + t.ids[k], 'p' + t.p[k].x.toFixed(4) + ',' + t.p[k].y.toFixed(4) + ',' + t.p[k].z.toFixed(4)];
      for (const key of keys) {
        if (seen.has(key)) { const a = find(i), b = find(seen.get(key)); if (a !== b) parent[a] = b; }
        else seen.set(key, i);
      }
    }
  });
  const comps = new Map();
  tris.forEach((t, i) => { const r = find(i); if (!comps.has(r)) comps.set(r, []); comps.get(r).push(t); });

  // Within a component, split by facing direction (front vs back of a thin box).
  const clusters = [];
  for (const comp of comps.values()) {
    const local = [];
    for (const t of comp) {
      let cl = null;
      for (const c of local) if (c.normal.dot(t.n) > 0.9) { cl = c; break; }
      if (!cl) {
        cl = { normal: new THREE.Vector3(), area: 0, Tu: new THREE.Vector3(), Tv: new THREE.Vector3(), w: 0,
               pts: [], uvs: [], ids: [], noUv: 0 };
        local.push(cl);
      }
      cl.normal.addScaledVector(t.n, t.a);
      cl.area += t.a;
      if (t.Tu) { cl.Tu.addScaledVector(t.Tu, t.a); cl.Tv.addScaledVector(t.Tv, t.a); cl.w += t.a; } else cl.noUv++;
      for (let k = 0; k < 3; k++) { cl.pts.push(t.p[k]); cl.uvs.push(t.uv[k]); cl.ids.push(t.ids[k]); }
    }
    clusters.push(...local);
  }
  for (const c of clusters) {
    c.normal.normalize();
    if (c.w > 0) { c.Tu.divideScalar(c.w); c.Tv.divideScalar(c.w); }
  }
  return clusters;
}


function faceKey(d) {
  return `${d.aspect.toFixed(2)}|${d.angle}${d.mirrored ? 'm' : ''}|${d.texAspect.toFixed(2)}`;
}

/**
 * Rewrites mesh geometry groups so that each distinct face group of an ad slot becomes its own
 * material slot (materials duplicated by reference; the carousel clones them later).
 */
export function splitMeshFaces(mesh, list) {
  const geo = mesh.geometry;
  const src = geo.index ? geo.index.array : null;
  const vcount = geo.attributes.position.count;
  const triCount = (src ? src.length : vcount) / 3;
  const wasArray = Array.isArray(mesh.material);
  const mats = wasArray ? mesh.material.slice() : [mesh.material];
  const triMat = new Int32Array(triCount);
  if (wasArray && geo.groups.length) {
    for (const g of geo.groups) {
      const a = Math.floor(g.start / 3), b = Math.min(triCount, Math.floor((g.start + g.count) / 3));
      for (let t = a; t < b; t++) triMat[t] = g.materialIndex;
    }
  }
  // vertex -> triangle lookup via corner ids
  const vertTri = new Int32Array(src ? src.length : vcount);
  for (let i = 0; i < vertTri.length; i++) vertTri[i] = Math.floor(i / 3);
  const cornerTri = (corner) => Math.floor(corner / 3);

  for (const p of list) {
    const slotIndex = p.f.slot === null ? 0 : p.f.slot;
    if (p.faces.length === 1) { p.faces[0].slot = p.f.slot; continue; }
    // map vertex id -> face group for this slot
    const idToFace = new Map();
    p.faces.forEach((face, fi) => { for (const id of face.ids) idToFace.set(id, fi); });
    p.faces.forEach((face, fi) => {
      if (fi === 0) { face.slot = wasArray ? slotIndex : 0; return; }
      face.slot = mats.length;
      mats.push(p.f.material);
    });
    for (let c = 0; c < vertTri.length; c++) {
      const t = cornerTri(c);
      if (triMat[t] !== slotIndex) continue;
      const vid = src ? src[c] : c;
      const fi = idToFace.get(vid);
      if (fi !== undefined && fi > 0) triMat[t] = p.faces[fi].slot;
    }
    // triangles of ignored small clusters stay with face 0
  }

  // rebuild index ordered by material slot and emit groups
  const order = [];
  for (let t = 0; t < triCount; t++) order.push(t);
  order.sort((a, b) => triMat[a] - triMat[b] || a - b);
  const newIndex = new (vcount > 65535 ? Uint32Array : Uint16Array)(triCount * 3);
  const groups = [];
  order.forEach((t, k) => {
    for (let j = 0; j < 3; j++) newIndex[k * 3 + j] = src ? src[t * 3 + j] : t * 3 + j;
    const m = triMat[t];
    const last = groups[groups.length - 1];
    if (last && last.materialIndex === m) last.count += 3;
    else groups.push({ start: k * 3, count: 3, materialIndex: m });
  });
  const cloned = geo.clone();
  cloned.setIndex(new THREE.BufferAttribute(newIndex, 1));
  cloned.clearGroups();
  for (const g of groups) cloned.addGroup(g.start, g.count, g.materialIndex);
  mesh.userData.__adOriginalGeometry = geo;
  mesh.geometry = cloned;
  mesh.material = mats;
  for (const p of list) {
    p.original = p.original; // original material reference (array or single) captured before split
    for (const face of p.faces) if (face.slot === undefined) face.slot = p.f.slot === null ? 0 : p.f.slot;
  }
}

const UP = new THREE.Vector3(0, 1, 0);

/**
 * Works out the physical size, aspect and how the upright ad must be placed in texture space.
 */
export function describeCluster(c) {
  const n = c.normal;
  // screen "up" = world up projected onto the screen plane (fallback for floor/ceiling screens)
  const up = new THREE.Vector3().copy(UP).addScaledVector(n, -UP.dot(n));
  if (up.lengthSq() < 1e-6) up.set(0, 0, -1).addScaledVector(n, n.z);
  up.normalize();
  // viewer looks along -n; right = forward x up = -n x up
  const right = new THREE.Vector3().crossVectors(up, n).normalize();

  let rMin = Infinity, rMax = -Infinity, uMin = Infinity, uMax = -Infinity;
  let sMin = Infinity, sMax = -Infinity, tMin = Infinity, tMax = -Infinity;
  for (let i = 0; i < c.pts.length; i++) {
    const p = c.pts[i];
    const r = p.dot(right), u = p.dot(up);
    rMin = Math.min(rMin, r); rMax = Math.max(rMax, r);
    uMin = Math.min(uMin, u); uMax = Math.max(uMax, u);
    sMin = Math.min(sMin, c.uvs[i].x); sMax = Math.max(sMax, c.uvs[i].x);
    tMin = Math.min(tMin, c.uvs[i].y); tMax = Math.max(tMax, c.uvs[i].y);
  }
  const width = rMax - rMin, height = uMax - uMin;

  // 2x2 mapping from UV to (right, up)
  let a = c.Tu.dot(right), b = c.Tv.dot(right);
  let cc = c.Tu.dot(up), d = c.Tv.dot(up);
  let det = a * d - b * cc;
  let hasUv = c.w > 0 && Math.abs(det) > 1e-12;
  if (!hasUv) { // no usable UVs: assume default glTF mapping over the face bounds
    a = width || 1; b = 0; cc = 0; d = -(height || 1); det = a * d;
    sMin = 0; sMax = 1; tMin = 0; tMax = 1;
  }
  // inverse
  const ia = d / det, ib = -b / det, ic = -cc / det, id = a / det;

  // offset of the affine map, from the first vertex
  const p0 = c.pts[0];
  const r0 = p0.dot(right), u0 = p0.dot(up);
  const s0 = hasUv ? c.uvs[0].x : (r0 - rMin) / (width || 1);
  const t0 = hasUv ? c.uvs[0].y : (uMax - u0) / (height || 1);

  // texture-space position (s, t) of a screen point (r, u)
  const toST = (r, u) => {
    const dr = r - r0, du = u - u0;
    return [s0 + ia * dr + ib * du, t0 + ic * dr + id * du];
  };

  const sRange = (sMax - sMin) || 1, tRange = (tMax - tMin) || 1;
  // corners in upright space -> texture space, normalised to the UV bounds
  const corner = (r, u) => { const [s, t] = toST(r, u); return [(s - sMin) / sRange, (t - tMin) / tRange]; };
  const TL = corner(rMin, uMax), TR = corner(rMax, uMax), BL = corner(rMin, uMin);

  // world size of one unit of the normalised texture axes
  const lenU = Math.hypot(a, cc) * sRange;
  const lenV = Math.hypot(b, d) * tRange;

  // rotation of the image relative to the screen, degrees, snapped to 90
  const ux = TR[0] - TL[0], uy = TR[1] - TL[1];
  const angle = Math.round(Math.atan2(uy, ux) / (Math.PI / 2)) * 90;
  const mirrored = ((TR[0] - TL[0]) * (BL[1] - TL[1]) - (TR[1] - TL[1]) * (BL[0] - TL[0])) < 0;

  const center = new THREE.Vector3()
    .addScaledVector(right, (rMin + rMax) / 2)
    .addScaledVector(up, (uMin + uMax) / 2);
  // recover depth along normal from first vertex
  center.addScaledVector(n, p0.dot(n));

  return {
    width, height, aspect: height > 0 ? width / height : 1,
    texAspect: lenV > 0 ? lenU / lenV : 1,
    TL, TR, BL, angle: ((angle % 360) + 360) % 360, mirrored,
    uvBounds: [sMin, tMin, sMax, tMax], hasUv, normal: n.clone(), center, area: c.area,
  };
}

export class AdCarousel {
  /**
   * @param {THREE.Object3D} root loaded glTF scene
   * @param {Partial<typeof DEFAULTS>} options
   */
  constructor(root, options = {}) {
    this.opts = Object.assign({}, DEFAULTS, options);
    this.root = root;
    this.time = 0;
    this.night = !!this.opts.night;
    this.screens = [];       // per mesh/slot assignment
    this.channels = [];      // unique (material index, aspect, orientation) textures
    this.lights = [];
    this.stats = { textureUploads: 0, redraws: 0, frames: 0 };
    this._disposed = false;
    this._adColors = AD_COLORS.map((h) => new THREE.Color(h));
    this._tmpColor = new THREE.Color();
    this._designs = new Map(); // aspectKey -> [canvas x4]

    this._collect();
    this._buildChannels();
    this._buildLights();
    this._applyState(true);
  }

  /** Resolves once fonts are loaded and the designs have been (re)rendered with them. */
  async ready() {
    if (!this._logosStarted) {
      this._logosStarted = true;
      loadLogos(() => this._onLogo(), this.opts.logoBase);
    }
    await loadAdFonts();
    if (this._disposed) return this;
    this._designs.clear();
    for (const ch of this.channels) this._prepareDesigns(ch);
    this._applyState(true);
    return this;
  }

  _onLogo() {
    if (this._disposed) return;
    this._designs.clear();
    for (const ch of this.channels) this._prepareDesigns(ch);
    this._applyState(true); // one redraw per arrived logo
    this.stats.logoRedraws = (this.stats.logoRedraws || 0) + 1;
  }

  get logos() { return loadedLogos(); }

  // ------------------------------------------------------------------ discovery
  _collect() {
    const names = this.opts.materialNames;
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

    // One entry per screen face. If a single mesh/slot holds several separate faces with different
    // aspect ratios or UV orientations (e.g. a portrait and a landscape screen sharing a material),
    // the geometry is split into material groups so each face gets its own material and texture.
    const pending = [];
    for (const f of found) {
      const clusters = analyzeMeshSlot(f.mesh, f.slot);
      if (!clusters.length) continue;
      clusters.sort((x, y) => y.area - x.area);
      const faces = [];
      for (const c of clusters) {
        if (c.area < clusters[0].area * 0.15) continue; // edge strips / bevels of thin boxes
        const desc = describeCluster(c);
        const key = faceKey(desc);
        let g = faces.find((x) => x.key === key);
        if (!g) { g = { key, desc, ids: [], area: 0 }; faces.push(g); }
        g.area += c.area;
        for (const id of c.ids) g.ids.push(id);
      }
      if (!faces.length) faces.push({ key: '', desc: describeCluster(clusters[0]), ids: null, area: clusters[0].area });
      pending.push({ f, faces, clusterCount: clusters.length, original: f.mesh.material });
    }

    // split meshes that need more than one face material
    const byMesh = new Map();
    for (const p of pending) {
      if (!byMesh.has(p.f.mesh)) byMesh.set(p.f.mesh, []);
      byMesh.get(p.f.mesh).push(p);
    }
    for (const [mesh, list] of byMesh) {
      if (!list.some((p) => p.faces.length > 1)) continue;
      splitMeshFaces(mesh, list);
    }

    for (const p of pending) {
      for (const face of p.faces) {
        this.screens.push({
          mesh: p.f.mesh, slot: face.slot !== undefined ? face.slot : p.f.slot,
          material: p.f.material, matIndex: p.f.matIndex, original: p.original,
          desc: face.desc, clusterCount: p.clusterCount,
        });
      }
    }
  }

  // ------------------------------------------------------------------ channels
  _buildChannels() {
    const byKey = new Map();
    // group assignments: same mesh may get several slots replaced -> clone material arrays once
    const arrayClones = new Map();
    for (const s of this.screens) {
      const d = s.desc;
      const aspectKey = d.aspect.toFixed(2);
      const orientKey = `${d.angle}${d.mirrored ? 'm' : ''}|${d.uvBounds.map((x) => x.toFixed(3)).join(',')}|${d.texAspect.toFixed(2)}`;
      const key = `${s.matIndex}|${aspectKey}|${orientKey}`;
      let ch = byKey.get(key);
      if (!ch) {
        ch = { key, matIndex: s.matIndex, aspectKey, desc: d, screens: [], material: null, texture: null, canvas: null, ctx: null,
               current: -1, next: -1, fade: -1, designs: null };
        byKey.set(key, ch);
        this.channels.push(ch);
      }
      ch.screens.push(s);

      if (!ch.material) {
        const m = s.material.clone();
        m.name = `${s.material.name}__ads_${aspectKey}`;
        ch.material = m;
      }
      // assign
      if (s.slot === null) {
        s.mesh.material = ch.material;
      } else {
        let arr = arrayClones.get(s.mesh);
        if (!arr) { arr = s.mesh.material.slice(); arrayClones.set(s.mesh, arr); s.mesh.material = arr; }
        arr[s.slot] = ch.material;
      }
      s.assigned = ch;
    }

    for (const ch of this.channels) {
      const d = ch.desc;
      // canvas pixels follow texture space: x = s, y = t (flipY false => first row is t = 0)
      const long = this.opts.longSide;
      const ta = d.texAspect || 1;
      let cw, chh;
      if (ta >= 1) { cw = long; chh = Math.round(long / ta); } else { chh = long; cw = Math.round(long * ta); }
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(8, cw); canvas.height = Math.max(8, chh);
      ch.canvas = canvas;
      ch.ctx = canvas.getContext('2d');

      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.flipY = false; // glTF UV convention
      tex.anisotropy = this.opts.anisotropy;
      tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
      // map the UV bounds onto [0,1] (handles offsets such as u in [2,3] and partial ranges)
      const [sMin, tMin, sMax, tMax] = d.uvBounds;
      const sr = (sMax - sMin) || 1, tr = (tMax - tMin) || 1;
      tex.repeat.set(1 / sr, 1 / tr);
      tex.offset.set(-sMin / sr, -tMin / tr);
      ch.texture = tex;

      const m = ch.material;
      // emissive-only screen: black base colour so the lit base map cannot wash out or double the ad
      if (m.map) m.map = null;
      if (m.color) m.color.set(0x000000);
      m.emissiveMap = tex;
      if (m.emissive) m.emissive.set(0xffffff);
      m.emissiveIntensity = this.night ? this.opts.emissiveIntensity : this.opts.dayEmissiveIntensity;
      if ('roughness' in m) m.roughness = Math.max(m.roughness ?? 0.5, 0.35);
      if ('metalness' in m) m.metalness = 0;
      m.toneMapped = true;
      if (this.opts.ledGrid) this._applyLedGrid(m, d);
      m.needsUpdate = true;

      this._prepareDesigns(ch);
    }
  }

  /** Pre-renders the 4 designs for this channel's aspect and bakes the UV orientation into them. */
  _prepareDesigns(ch) {
    const d = ch.desc;
    const key = d.aspect.toFixed(2);
    let upright = this._designs.get(key);
    const cw = ch.canvas.width, chh = ch.canvas.height;
    // upright resolution: long side = long side of canvas
    const long = Math.max(cw, chh);
    let uw, uh;
    if (d.aspect >= 1) { uw = long; uh = Math.round(long / d.aspect); } else { uh = long; uw = Math.round(long * d.aspect); }
    if (!upright || upright[0].width !== uw) {
      upright = AD_NAMES.map((_, i) => renderAd(i, uw, uh));
      this._designs.set(key, upright);
    }
    // affine transform upright px -> canvas px
    const [tlx, tly] = d.TL, [trx, try_] = d.TR, [blx, bly] = d.BL;
    const A = ((trx - tlx) * cw) / uw, B = ((try_ - tly) * chh) / uw;
    const C = ((blx - tlx) * cw) / uh, D = ((bly - tly) * chh) / uh;
    const E = tlx * cw, F = tly * chh;
    ch.designs = upright.map((src) => {
      const c = document.createElement('canvas');
      c.width = cw; c.height = chh;
      const ctx = c.getContext('2d');
      ctx.setTransform(A, B, C, D, E, F);
      ctx.drawImage(src, 0, 0);
      return c;
    });
  }


  /** Subtle micro-LED pixel grid injected into the emissive output. Static shader, zero redraw cost. */
  _applyLedGrid(material, d) {
    const cells = this.opts.ledGridCells;
    const aspect = d.aspect || 1;
    const cx = aspect >= 1 ? cells : Math.max(8, Math.round(cells * aspect));
    const cy = aspect >= 1 ? Math.max(8, Math.round(cells / aspect)) : cells;
    const strength = this.opts.ledGridStrength;
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uLedCells = { value: new THREE.Vector2(cx, cy) };
      shader.uniforms.uLedStrength = { value: strength };
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
#ifdef USE_EMISSIVEMAP
        {
          vec2 ledUv = vEmissiveMapUv * uLedCells;
          vec2 f = fract(ledUv);
          vec2 g = min(f, 1.0 - f);
          float line = 1.0 - smoothstep(0.0, 0.12, min(g.x, g.y));
          totalEmissiveRadiance *= 1.0 - uLedStrength * line;
        }
#endif`)
        .replace('void main() {', 'uniform vec2 uLedCells;\nuniform float uLedStrength;\nvoid main() {');
    };
    material.customProgramCacheKey = () => 'adLedGrid';
  }

  /** Day/night dimming of the screens: 0.65 by day, 1.35 at night. */
  setDisplayNight(night) {
    const v = night ? this.opts.emissiveIntensity : this.opts.dayEmissiveIntensity;
    for (const ch of this.channels) ch.material.emissiveIntensity = v;
  }

  // ------------------------------------------------------------------ lights
  _buildLights() {
    const parent = this.opts.lightParent || this.root.parent || this.root;
    this._lightParent = parent;
    // one candidate per screen face, largest first, capped
    const cands = this.screens.slice().sort((a, b) => b.desc.area - a.desc.area).slice(0, this.opts.maxLights);
    for (const s of cands) {
      const d = s.desc;
      const light = new THREE.PointLight(0xffffff, 0, this.opts.lightDistance, 2);
      const size = Math.max(d.width, d.height);
      light.position.copy(d.center).addScaledVector(d.normal, Math.min(1.5, size * 0.35));
      light.position.y = Math.max(0.6, light.position.y - d.height * 0.25);
      // convert world position into parent space
      parent.updateWorldMatrix(true, false);
      parent.worldToLocal(light.position);
      light.name = `AdBounce_${s.material.name}`;
      light.castShadow = false;
      light.visible = true;
      parent.add(light);
      this.lights.push({ light, channel: s.assigned });
    }
  }

  // ------------------------------------------------------------------ animation
  _channelState(ch) {
    const o = this.opts;
    const n = AD_NAMES.length;
    const t = this.time - o.staggerTime * ch.matIndex;
    const cycle = Math.floor(t / o.interval);
    const local = t - cycle * o.interval;
    const fadeStart = o.interval - o.fadeDuration;
    const base = (o.stagger[ch.matIndex] || 0) + cycle;
    const current = ((base % n) + n) % n;
    let fade = 0;
    if (local > fadeStart && t >= 0) {
      const x = (local - fadeStart) / o.fadeDuration;
      fade = x * x * (3 - 2 * x); // smoothstep
    }
    if (t < 0) return { current: ((o.stagger[ch.matIndex] || 0) % n + n) % n, next: 0, fade: 0 };
    return { current, next: (current + 1) % n, fade };
  }

  _draw(ch, current, next, fade) {
    const ctx = ch.ctx;
    ctx.globalAlpha = 1;
    ctx.drawImage(ch.designs[current], 0, 0);
    if (fade > 0) {
      ctx.globalAlpha = fade;
      ctx.drawImage(ch.designs[next], 0, 0);
      ctx.globalAlpha = 1;
    }
    ch.texture.needsUpdate = true;
    this.stats.textureUploads++;
    this.stats.redraws++;
  }

  _applyState(force = false) {
    for (const ch of this.channels) {
      const st = this._channelState(ch);
      const fading = st.fade > 0;
      const changed = st.current !== ch.current || st.next !== ch.next;
      if (force || changed || (fading && st.fade !== ch.fade) || (!fading && ch.fade > 0)) {
        // redraw when: forced, the shown ad changed, fading progresses, or a fade just ended
        if (force || changed || fading || ch.fade > 0) this._draw(ch, st.current, st.next, st.fade);
      }
      ch.current = st.current; ch.next = st.next; ch.fade = st.fade;

    }
    this._updateLights();
  }

  _updateLights() {
    const intensity = this.night ? this.opts.lightIntensity : 0;
    for (const l of this.lights) {
      const ch = l.channel;
      const c = this._tmpColor.copy(this._adColors[ch.current]);
      if (ch.fade > 0) c.lerp(this._adColors[ch.next], ch.fade);
      l.light.color.copy(c);
      l.light.intensity = intensity;
      l.light.visible = true; // keep light count constant so toggling night does not recompile shaders
    }
  }

  /** Advance the carousel. dt in seconds. No allocations. */
  update(dt) {
    if (this._disposed) return;
    this.time += dt;
    this.stats.frames++;
    this._applyState(false);
  }

  setNight(on) {
    this.night = !!on;
    this._updateLights();
    this.setDisplayNight(this.night);
  }

  /** Debug/inspection: what each channel currently shows. */
  getState() {
    return this.channels.map((ch) => ({
      key: ch.key, material: AD_SCREEN_MATERIALS[ch.matIndex] || String(ch.matIndex),
      aspect: +ch.desc.aspect.toFixed(3), size: [+ch.desc.width.toFixed(2), +ch.desc.height.toFixed(2)],
      orientation: { angle: ch.desc.angle, mirrored: ch.desc.mirrored, uvBounds: ch.desc.uvBounds.map((x) => +x.toFixed(3)) },
      canvas: [ch.canvas.width, ch.canvas.height],
      meshes: ch.screens.map((s) => s.mesh.name + (s.slot === null ? '' : `[${s.slot}]`)),
      current: ch.current, currentName: AD_NAMES[ch.current], next: ch.next, fade: +ch.fade.toFixed(3),
    }));
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    // restore original materials
    const restored = new Set();
    for (const s of this.screens) {
      if (restored.has(s.mesh)) continue;
      restored.add(s.mesh);
      s.mesh.material = s.original;
      const g0 = s.mesh.userData.__adOriginalGeometry;
      if (g0) { s.mesh.geometry.dispose(); s.mesh.geometry = g0; delete s.mesh.userData.__adOriginalGeometry; }
    }
    for (const ch of this.channels) {
      ch.texture.dispose();
      ch.material.dispose();
      ch.designs = null;
    }
    for (const l of this.lights) {
      l.light.removeFromParent();
      l.light.dispose();
    }
    this._designs.clear();
    this.channels.length = 0;
    this.screens.length = 0;
    this.lights.length = 0;
  }
}

/** Convenience factory. */
export function createAdCarousel(root, options) {
  return new AdCarousel(root, options);
}

export { AD_NAMES, AD_COLORS };
