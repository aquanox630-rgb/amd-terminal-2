import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const AD_RE = /^Mat_AdScreen_[123](?:\.|__|$)/;
const FIDS_RE = /^Mat_FIDS(?:\.|_|$)/; // departure boards are never merged or instanced

function isAdMesh(mesh) {
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  return mats.some((m) => m && (AD_RE.test(m.name || '') || FIDS_RE.test(m.name || '')));
}

function materialKey(m) {
  return m.uuid;
}

/**
 * Batches static meshes under root by material.
 * Repeated meshes become InstancedMesh when they share geometry+material and there are >= 3.
 * Remaining meshes that share a material are merged in world space.
 * Ad screens (Mat_AdScreen_1..3) and FIDS boards (Mat_FIDS) are left untouched.
 * Returns stats and a restore() function.
 */
export function batchStaticMeshes(root, { minInstances = 3 } = {}) {
  root.updateWorldMatrix(true, true);
  const meshes = [];
  root.traverse((o) => {
    if (o.isMesh && !o.isInstancedMesh && !isAdMesh(o) && o.visible && o.name !== 'ViewerSky' && !(o.material && o.material.name === 'SkyShader')) meshes.push(o);
  });

  const before = countDraws(root);

  const hidden = [];
  const created = [];
  const container = new THREE.Group();
  container.name = 'BatchedStatic';

  // Merge every static mesh (single- or multi-material) by material, in world space.
  const byMat = new Map();
  const addGeo = (mat, geo, mesh) => {
    if (!byMat.has(mat.uuid)) byMat.set(mat.uuid, { material: mat, geos: [], cast: false, receive: false });
    const e = byMat.get(mat.uuid);
    e.geos.push(geo);
    e.cast ||= mesh.castShadow; e.receive ||= mesh.receiveShadow;
  };
  for (const mesh of meshes) {
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const geo = mesh.geometry;
    if (mats.length === 1 || !geo.groups.length) {
      addGeo(mats[0], worldGeometry(geo, mesh.matrixWorld, null), mesh);
    } else {
      for (const g of geo.groups) addGeo(mats[g.materialIndex] || mats[0], worldGeometry(geo, mesh.matrixWorld, g), mesh);
    }
    mesh.visible = false;
    hidden.push(mesh);
  }

  for (const e of byMat.values()) {
    let merged = null;
    if (e.geos.length === 1) merged = e.geos[0];
    else {
      const keep = commonAttributes(e.geos);
      const normalized = e.geos.map((g) => normalizeForMerge(g, keep));
      merged = mergeGeometries(normalized, false);
      for (const g of normalized) if (g !== merged) g.dispose();
    }
    if (!merged) { console.warn('merge failed for', e.material.name); continue; }
    const m = new THREE.Mesh(merged, e.material);
    m.name = `Merged_${e.material.name}`;
    m.castShadow = e.cast;
    m.receiveShadow = e.receive;
    container.add(m);
    created.push(m);
  }

  // container lives in world space: attach to scene root's parent so root transforms don't double-apply
  const parent = root.parent || root;
  if (parent !== root) {
    parent.add(container);
    // convert world matrices into parent space
    parent.updateWorldMatrix(true, false);
    const inv = new THREE.Matrix4().copy(parent.matrixWorld).invert();
    for (const c of container.children) {
      if (c.isInstancedMesh) {
        const m = new THREE.Matrix4();
        for (let i = 0; i < c.count; i++) {
          c.getMatrixAt(i, m);
          m.premultiply(inv);
          c.setMatrixAt(i, m);
        }
        c.instanceMatrix.needsUpdate = true;
        c.computeBoundingSphere();
      } else {
        c.geometry.applyMatrix4(inv);
      }
    }
  } else {
    root.add(container);
  }

  const after = countDraws(parent);
  return {
    before, after, container, hidden: hidden.length, created: created.length,
    restore() {
      for (const m of hidden) m.visible = true;
      container.removeFromParent();
      for (const c of created) {
        if (!c.isInstancedMesh) c.geometry.dispose();
        else c.dispose();
      }
    },
  };
}

/** Makes attribute sets consistent so mergeGeometries succeeds: indexed, no uv1/tangent unless all have them. */
function normalizeForMerge(g, keep) {
  let out = g;
  if (!g.index) {
    out = g.clone();
    const n = g.attributes.position.count;
    const idx = n > 65535 ? new Uint32Array(n) : new Uint16Array(n);
    for (let i = 0; i < n; i++) idx[i] = i;
    out.setIndex(new THREE.BufferAttribute(idx, 1));
  }
  for (const name of Object.keys(out.attributes)) if (!keep.has(name)) out.deleteAttribute(name);
  return out;
}

function commonAttributes(geos) {
  let keep = null;
  for (const g of geos) {
    const names = new Set(Object.keys(g.attributes));
    if (!keep) keep = names; else for (const n of [...keep]) if (!names.has(n)) keep.delete(n);
  }
  return keep || new Set();
}

function worldGeometry(geo, matrixWorld, group) {
  let g = geo.clone();
  if (group) {
    // extract the group's index range
    const index = g.index;
    if (index) {
      const sub = index.array.slice(group.start, group.start + group.count);
      g.setIndex(new THREE.BufferAttribute(sub, 1));
    } else {
      // non-indexed: slice attributes
      const ng = new THREE.BufferGeometry();
      for (const name of Object.keys(g.attributes)) {
        const attr = g.attributes[name];
        const arr = attr.array.slice(group.start * attr.itemSize, (group.start + group.count) * attr.itemSize);
        ng.setAttribute(name, new THREE.BufferAttribute(arr, attr.itemSize, attr.normalized));
      }
      g = ng;
    }
    g.clearGroups();
  }
  // drop attributes that would prevent merging if inconsistent later; keep uv, normal, color, tangent
  g.applyMatrix4(matrixWorld);
  if (matrixWorld.determinant() < 0) {
    // flipped winding: reverse index order
    if (g.index) {
      const a = g.index.array;
      for (let i = 0; i < a.length; i += 3) { const t = a[i + 1]; a[i + 1] = a[i + 2]; a[i + 2] = t; }
    }
  }
  for (const name of Object.keys(g.attributes)) {
    if (!['position', 'normal', 'uv', 'uv1', 'color', 'tangent'].includes(name)) g.deleteAttribute(name);
  }
  g.morphAttributes = {};
  g.clearGroups();
  return g;
}

export function countDraws(root) {
  let n = 0;
  root.traverse((o) => {
    if (!o.isMesh || !o.visible) return;
    let vis = true;
    for (let p = o.parent; p; p = p.parent) if (!p.visible) { vis = false; break; }
    if (!vis) return;
    if (Array.isArray(o.material)) {
      const groups = o.geometry.groups;
      n += groups && groups.length ? groups.length : o.material.length;
    } else n += 1;
  });
  return n;
}

/**
 * Merges ad-screen meshes that share the same (carousel) material into one mesh each.
 * Call after the carousel has assigned its materials. Returns { before, after, restore }.
 */
export function batchAdScreens(root) {
  root.updateWorldMatrix(true, true);
  const groups = new Map();
  root.traverse((o) => {
    if (!o.isMesh || !o.visible || Array.isArray(o.material)) return;
    if (!/__ads_/.test(o.material.name || '')) return;
    if (!groups.has(o.material.uuid)) groups.set(o.material.uuid, []);
    groups.get(o.material.uuid).push(o);
  });
  const parent = root.parent || root;
  parent.updateWorldMatrix(true, false);
  const inv = parent !== root ? new THREE.Matrix4().copy(parent.matrixWorld).invert() : new THREE.Matrix4();
  const container = new THREE.Group();
  container.name = 'BatchedAdScreens';
  const hidden = [];
  const created = [];
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    const geos = list.map((m) => worldGeometry(m.geometry, m.matrixWorld, null));
    const keep = commonAttributes(geos);
    const norm = geos.map((g) => normalizeForMerge(g, keep));
    const merged = mergeGeometries(norm, false);
    if (!merged) continue;
    merged.applyMatrix4(inv);
    const mesh = new THREE.Mesh(merged, list[0].material);
    mesh.name = `MergedAds_${list[0].material.name}`;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    container.add(mesh);
    created.push(mesh);
    for (const m of list) { m.visible = false; hidden.push(m); }
  }
  parent.add(container);
  return {
    merged: created.length, hidden: hidden.length,
    restore() {
      for (const m of hidden) m.visible = true;
      container.removeFromParent();
      for (const c of created) c.geometry.dispose();
    },
  };
}

/**
 * Merges the departure-board meshes that share the live FIDS material into one mesh.
 * Keeps the board material and UVs; does not merge them into unrelated geometry.
 */
export function batchFids(root) {
  root.updateWorldMatrix(true, true);
  const list = [];
  root.traverse((o) => {
    if (!o.isMesh || !o.visible || Array.isArray(o.material)) return;
    if ((o.material.name || '') !== 'Mat_FIDS__board') return;
    list.push(o);
  });
  if (list.length < 2) return { merged: 0 };
  const parent = root.parent || root;
  parent.updateWorldMatrix(true, false);
  const inv = parent !== root ? new THREE.Matrix4().copy(parent.matrixWorld).invert() : new THREE.Matrix4();
  const geos = list.map((m) => worldGeometry(m.geometry, m.matrixWorld, null));
  const keep = commonAttributes(geos);
  const norm = geos.map((g) => normalizeForMerge(g, keep));
  const merged = mergeGeometries(norm, false);
  if (!merged) return { merged: 0 };
  merged.applyMatrix4(inv);
  const mesh = new THREE.Mesh(merged, list[0].material);
  mesh.name = 'Merged_Mat_FIDS__board';
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  parent.add(mesh);
  for (const m of list) m.visible = false;
  return { merged: list.length };
}
