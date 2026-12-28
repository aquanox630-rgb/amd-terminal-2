/**
 * FIDSBoard — live departure boards for meshes using material Mat_FIDS (16:9 screens).
 *
 * The clock is synchronised to live Ahmedabad time (Asia/Kolkata, IST).
 * SIMULATED SCHEDULE: no departure times were supplied, so scheduled times are generated
 * relative to the current IST time (next departures spread over the coming hours) and the
 * board is labelled "SIMULATED SCHEDULE". Statuses are derived from the simulated times.
 *
 * Flights are loaded from GET /api/departures (server.js). The response is a bare JSON array of
 * { flight_iata, airline_name, airline_code, destination, dest_iata, scheduled_ist, gate, status }.
 * scheduled_ist is an ISO timestamp and is displayed in Asia/Kolkata. The board refreshes every
 * 3 minutes. If the request fails or returns nothing usable, the local SIMULATED SCHEDULE is kept.
 *
 * Polled every 60 seconds via fetch('/api/departures'). The canvas is redrawn
 * (texture.needsUpdate) only when the flight data actually changes or the IST minute ticks.
 * The clock is shown as HH:MM. A subtle micro-LED grid is applied in the shader.
 */
import * as THREE from 'three';

export const FIDS_MATERIAL = 'Mat_FIDS';
export const DEPARTURES_URL = '/api/departures';
export const REFRESH_MS = 60 * 1000;

const AIRLINE_COLORS = {
  EK: '#d71921', AI: '#c8102e', '6E': '#3d5afe', QR: '#8a1c4a', EY: '#bd955a',
  QP: '#ff7a1a', IX: '#f05a28', SQ: '#f0b429', TG: '#6d3bbd',
};

/** server.js responds with a bare JSON array. Also accept a wrapped list if one appears later. */
function parseDepartureTime(value) {
  if (value == null || value === '') return null;
  const raw = String(value).trim();
  const hm = raw.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (hm) {
    const hh = Number(hm[1]);
    const mm = Number(hm[2]);
    if (hh > 23 || mm > 59) return null;
    return { label: `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`, sort: hh * 60 + mm, ms: null };
  }
  const ms = Date.parse(raw);
  if (!Number.isFinite(ms)) return null;
  const label = fmtTime.format(new Date(ms));
  const [hh, mm] = label.split(':').map(Number);
  return { label, sort: hh * 60 + mm, ms };
}

/**
 * Accepts the current /api/departures shape
 * { time, flight, airline_iata, airline_name, destination, gate, terminal, status }
 * and the previous shape
 * { flight_iata, airline_name, airline_code, destination, dest_iata, scheduled_ist, gate, status }.
 * `time` may be an ISO timestamp or an HH:MM string.
 */
export function parseDeparturesPayload(body) {
  const list = Array.isArray(body) ? body
    : body && Array.isArray(body.departures) ? body.departures
    : body && Array.isArray(body.data) ? body.data
    : null;
  if (!list) return null;
  const rows = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const flight = String(item.flight || item.flight_iata || '').trim();
    const dest = String(item.destination || item.dest_iata || '').trim();
    const parsed = parseDepartureTime(item.time ?? item.scheduled_ist);
    if (!flight || !dest || !parsed) continue;
    const code = String(item.airline_iata || item.airline_code || flight.split(/\s+/)[0] || '').trim().toUpperCase();
    rows.push({
      flight,
      airline: String(item.airline_name || code || '').trim(),
      dest,
      code,
      color: AIRLINE_COLORS[code] || '#c6a15b',
      gate: item.gate == null || item.gate === '' ? '—' : String(item.gate),
      terminal: item.terminal == null || item.terminal === '' ? '' : String(item.terminal),
      status: String(item.status || '').trim(),
      timeLabel: parsed.label,
      sort: parsed.sort,
      ms: parsed.ms,
    });
  }
  if (!rows.length) return null;
  rows.sort((a, b) => a.sort - b.sort);
  return rows;
}

export const DEPARTURES = [
  { flight: 'EK 539', airline: 'Emirates', dest: 'Dubai', code: 'EK', color: '#d71921' },
  { flight: 'AI 159', airline: 'Air India', dest: 'London Gatwick', code: 'AI', color: '#c8102e' },
  { flight: '6E 1405', airline: 'IndiGo', dest: 'Abu Dhabi', code: '6E', color: '#3d5afe' },
  { flight: 'QR 535', airline: 'Qatar Airways', dest: 'Doha', code: 'QR', color: '#8a1c4a' },
  { flight: 'EY 289', airline: 'Etihad', dest: 'Abu Dhabi', code: 'EY', color: '#bd955a' },
  { flight: 'QP 561', airline: 'Akasa Air', dest: 'Jeddah', code: 'QP', color: '#ff7a1a' },
  { flight: 'IX 173', airline: 'Air India Express', dest: 'Dubai', code: 'IX', color: '#f05a28' },
  { flight: 'SQ 505', airline: 'Singapore Airlines', dest: 'Singapore', code: 'SQ', color: '#f0b429' },
];

// Simulated offsets (minutes after "now") for the scheduled departures.
const SIM_OFFSETS = [25, 50, 80, 115, 150, 195, 240, 290];
const GATES = ['12', '14', '15', '17', '18', '21', '22', '24'];

const IST = 'Asia/Kolkata';
const fmtHM = new Intl.DateTimeFormat('en-GB', { timeZone: IST, hour: '2-digit', minute: '2-digit', hour12: false });
const fmtTime = new Intl.DateTimeFormat('en-GB', { timeZone: IST, hour: '2-digit', minute: '2-digit', hour12: false });
const fmtDate = new Intl.DateTimeFormat('en-GB', { timeZone: IST, weekday: 'short', day: '2-digit', month: 'short' });

function istParts(date) {
  const hm = fmtHM.format(date);
  return hm;
}

export class FIDSBoard {
  /**
   * @param {THREE.Object3D} root
   * @param {{night?: boolean, placeholderParent?: THREE.Object3D, placeholderPosition?: number[]}} options
   */
  constructor(root, options = {}) {
    this.root = root;
    this.opts = options;
    this.night = options.night !== false;
    this.screens = [];
    this.placeholder = null;
    this.lastMinute = '';
    this.stats = { uploads: 0, apiOk: 0, apiFail: 0 };
    this.source = 'simulated';
    this.apiRows = null;
    this._sig = '';
    this.apiUrl = options.apiUrl === undefined ? DEPARTURES_URL : options.apiUrl; // default '/api/departures'
    this._disposed = false;

    root.traverse((o) => {
      if (!o.isMesh || !o.material) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      mats.forEach((m, i) => {
        if (m && (m.name === FIDS_MATERIAL || m.name.startsWith(FIDS_MATERIAL + '.'))) {
          this.screens.push({ mesh: o, slot: Array.isArray(o.material) ? i : null, original: o.material });
        }
      });
    });
    this.foundInModel = this.screens.length > 0;

    if (!this.foundInModel && options.placeholder !== false) {
      // Placeholder 16:9 board (1.6 m x 0.9 m) used only when the model has no Mat_FIDS.
      const geo = new THREE.PlaneGeometry(1.6, 0.9);
      const mat = new THREE.MeshStandardMaterial({ name: 'Mat_FIDS_Placeholder' });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = 'FIDS_Placeholder_16x9';
      const p = options.placeholderPosition || [0, 2.2, 0];
      mesh.position.set(p[0], p[1], p[2]);
      if (options.placeholderRotationY) mesh.rotation.y = options.placeholderRotationY;
      (options.placeholderParent || root).add(mesh);
      this.placeholder = mesh;
      this.screens.push({ mesh, slot: null, original: mat, placeholder: true });
    }

    this.canvas = document.createElement('canvas');
    this.canvas.width = 2048;
    this.canvas.height = 1024;
    this.ctx = this.canvas.getContext('2d');
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.flipY = false;
    this.texture.anisotropy = 4;

    this.material = new THREE.MeshStandardMaterial({
      name: 'Mat_FIDS__board', color: 0x000000, roughness: 0.4, metalness: 0,
      emissive: 0xffffff, emissiveMap: this.texture, emissiveIntensity: this.night ? 1.35 : 0.65,
    });
    this._applyLedGrid(this.material);

    for (const s of this.screens) {
      if (s.slot === null) s.mesh.material = this.material;
      else { const arr = s.mesh.material.slice(); arr[s.slot] = this.material; s.mesh.material = arr; }
    }
    this.screenAspect = measureScreenAspect(this.screens);
    this.redraw();
    if (this.apiUrl) {
      this.refresh();
      this._timer = setInterval(() => this.refresh(), options.refreshMs || REFRESH_MS);
    }
  }

  async refresh() {
    if (this._disposed || !this.apiUrl) return;
    try {
      const res = await fetch(this.apiUrl, { cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const body = await res.json();
      const rows = parseDeparturesPayload(body);
      if (!rows) throw new Error('no usable departures');
      if (this._disposed) return;
      const sig = JSON.stringify(rows);
      const changed = this.source !== 'api' || sig !== this._sig;
      this.apiRows = rows;
      this.source = 'api';
      this._sig = sig;
      this.stats.apiOk++;
      if (changed) this.redraw();
    } catch {
      if (this._disposed) return;
      this.stats.apiFail++;
      const wasApi = this.source === 'api';
      this.apiRows = null;
      this.source = 'simulated';
      this._sig = '';
      if (wasApi) this.redraw();
    }
  }

  _applyLedGrid(material) {
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uLedCells = { value: new THREE.Vector2(320, 180) };
      shader.uniforms.uLedStrength = { value: 0.14 };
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
    material.customProgramCacheKey = () => 'fidsLedGrid';
  }

  setNight(on) {
    this.night = !!on;
    this.material.emissiveIntensity = this.night ? 1.35 : 0.65;
  }

  /** Call every frame; redraws only when the displayed IST minute changes. */
  update() {
    if (this._disposed) return;
    const minute = istParts(this._now || new Date());
    if (minute !== this.lastMinute) this.redraw();
  }

  redraw() {
    const now = this._now || new Date();
    this.lastMinute = istParts(now);
    const rows = this.source === 'api' && this.apiRows ? this.apiRows : null;
    drawBoard(this.ctx, this.canvas.width, this.canvas.height, now, rows, this.screenAspect);
    this.texture.needsUpdate = true;
    this.stats.uploads++;
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    if (this._timer) clearInterval(this._timer);
    for (const s of this.screens) s.mesh.material = s.original;
    if (this.placeholder) {
      this.placeholder.removeFromParent();
      this.placeholder.geometry.dispose();
    }
    this.texture.dispose();
    this.material.dispose();
  }
}


/** Width / height of one Mat_FIDS screen in world space. */
function measureScreenAspect(screens) {
  const screen = screens.find((s) => s.mesh && s.mesh.geometry);
  if (!screen) return 16 / 9;
  const mesh = screen.mesh;
  mesh.updateWorldMatrix(true, false);
  const geo = mesh.geometry;
  if (!geo.boundingBox) geo.computeBoundingBox();
  const box = geo.boundingBox.clone().applyMatrix4(mesh.matrixWorld);
  const size = box.getSize(new THREE.Vector3());
  const dims = [size.x, size.y, size.z].filter((v) => v > 1e-4).sort((a, b) => b - a);
  if (dims.length < 2) return 16 / 9;
  return dims[0] / dims[1];
}

function statusStyle(status) {
  const s = String(status).toUpperCase().trim();
  // Aviationstack statuses: SCHEDULED, BOARDING, GATE CLOSED, DELAYED, CANCELLED.
  if (s === 'CANCELLED' || s.includes('CANCEL')) return ['CANCELLED', '#ff6b6b'];
  if (s === 'DELAYED' || s.includes('DELAY')) return ['DELAYED', '#ffb020'];
  if (s === 'GATE CLOSED' || s.includes('GATE CLOSED')) return ['GATE CLOSED', '#ffb020'];
  if (s === 'BOARDING' || s.includes('BOARD')) return ['BOARDING', '#3ddc84'];
  if (s === 'SCHEDULED') return ['SCHEDULED', '#e6d3a3'];
  if (s.includes('DEPART')) return [s, '#8a93a6'];
  if (s.includes('GATE')) return [s, '#ffb020'];
  return [s || 'SCHEDULED', '#e6d3a3'];
}

function statusFor(minsUntil, i) {
  if (minsUntil < 0) return ['DEPARTED', '#8a93a6'];
  if (minsUntil <= 10) return ['GATE CLOSING', '#ffb020'];
  if (minsUntil <= 30) return ['BOARDING', '#3ddc84'];
  if (minsUntil <= 60) return ['GO TO GATE', '#5cc8ff'];
  return i % 5 === 3 ? ['ON TIME', '#d6dbe6'] : ['ON TIME', '#d6dbe6'];
}

export function drawBoard(ctx, W, H, now, apiRows, screenAspect = 16 / 9) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#1a1c1f';
  ctx.fillRect(0, 0, W, H);
  // 2048x1024 is 2:1. If the physical screen is a different aspect, draw in a
  // logical space whose width/height equals the screen aspect, then stretch x so
  // the mapped image is not distorted on the mesh.
  const canvasAspect = W / H;
  const targetAspect = screenAspect > 0.2 ? screenAspect : canvasAspect;
  const logicalW = H * targetAspect;
  ctx.setTransform(W / logicalW, 0, 0, 1, 0, 0);
  const W0 = W;
  W = logicalW;
  // header
  ctx.fillStyle = '#121416';
  ctx.fillRect(0, 0, W, H * 0.13);
  ctx.fillStyle = '#c6a15b';
  ctx.fillRect(0, H * 0.13, W, H * 0.006);

  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.font = `800 ${H * 0.062}px "Outfit", "Manrope", sans-serif`;
  ctx.letterSpacing = `${H * 0.006}px`;
  ctx.textAlign = 'left';
  ctx.fillText('DEPARTURES', W * 0.03, H * 0.065);
  const departuresWidth = ctx.measureText('DEPARTURES').width;
  ctx.font = `600 ${H * 0.03}px "Manrope", sans-serif`;
  ctx.fillStyle = '#cbb98a';
  ctx.letterSpacing = '0px';
  ctx.fillText('AHMEDABAD  ·  SVPIA TERMINAL 2', W * 0.03 + departuresWidth + W * 0.025, H * 0.068);

  // live IST clock
  ctx.textAlign = 'right';
  ctx.fillStyle = '#e0c27a';
  ctx.font = `700 ${H * 0.066}px "DM Mono", "Roboto Mono", monospace`;
  ctx.letterSpacing = '0px';
  ctx.fillText(fmtHM.format(now), W * 0.97, H * 0.058);
  ctx.font = `600 ${H * 0.024}px "Manrope", sans-serif`;
  ctx.fillStyle = '#cbb98a';
  ctx.fillText(`${fmtDate.format(now).toUpperCase()}  ·  IST`, W * 0.97, H * 0.104);

  // column headers
  const cols = { time: 0.03, flight: 0.15, airline: 0.29, dest: 0.50, gate: 0.76, status: 0.85 };
  const hy = H * 0.185;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#b7a57a';
  ctx.font = `700 ${H * 0.026}px "Manrope", sans-serif`;
  ctx.letterSpacing = `${H * 0.004}px`;
  ctx.fillText('TIME', W * cols.time, hy);
  ctx.fillText('FLIGHT', W * cols.flight, hy);
  ctx.fillText('AIRLINE', W * cols.airline, hy);
  ctx.fillText('DESTINATION', W * cols.dest, hy);
  ctx.fillText('GATE', W * cols.gate, hy);
  ctx.fillText('STATUS', W * cols.status, hy);
  ctx.letterSpacing = '0px';

  const rows = apiRows && apiRows.length ? apiRows.slice(0, 9) : DEPARTURES.map((d, i) => ({
    flight: d.flight, airline: d.airline, dest: d.dest, code: d.code, color: d.color,
    gate: GATES[i], status: null, ms: now.getTime() + SIM_OFFSETS[i] * 60000,
  }));
  const rowTop = H * 0.215;
  const rowH = (H * 0.72) / Math.max(rows.length, 1);
  rows.forEach((d, i) => {
    const y = rowTop + i * rowH;
    if (i % 2 === 0) { ctx.fillStyle = 'rgba(198,161,91,0.07)'; ctx.fillRect(W * 0.015, y, W * 0.97, rowH); }
    const cy = y + rowH / 2;
    const timeText = d.timeLabel || (Number.isFinite(d.ms) ? fmtTime.format(new Date(d.ms)) : '');
    ctx.font = `700 ${rowH * 0.5}px "DM Mono", "Roboto Mono", monospace`;
    ctx.fillStyle = '#e0c27a';
    ctx.fillText(timeText, W * cols.time, cy);
    // airline colour chip
    ctx.fillStyle = d.color;
    rr(ctx, W * cols.flight, cy - rowH * 0.28, W * 0.028, rowH * 0.56, rowH * 0.1);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 ${rowH * 0.34}px "Manrope", sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(d.code, W * cols.flight + W * 0.014, cy + rowH * 0.01);
    ctx.textAlign = 'left';
    ctx.font = `700 ${rowH * 0.46}px "Manrope", sans-serif`;
    ctx.fillText(d.flight, W * cols.flight + W * 0.038, cy);
    ctx.font = `500 ${rowH * 0.42}px "Manrope", sans-serif`;
    ctx.fillStyle = '#c9d3e6';
    ctx.fillText(d.airline, W * cols.airline, cy);
    ctx.font = `700 ${rowH * 0.48}px "Manrope", sans-serif`;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(d.dest.toUpperCase(), W * cols.dest, cy);
    ctx.font = `700 ${rowH * 0.46}px "DM Mono", "Roboto Mono", monospace`;
    ctx.fillStyle = '#e0c27a';
    ctx.fillText(String(d.gate), W * cols.gate, cy);
    const [label, color] = d.status ? statusStyle(d.status) : statusFor((d.ms - now.getTime()) / 60000, i);
    ctx.font = `700 ${rowH * 0.4}px "Manrope", sans-serif`;
    ctx.fillStyle = color;
    ctx.fillText(label, W * cols.status, cy);
  });

  // footer
  ctx.fillStyle = '#121416';
  ctx.fillRect(0, H * 0.945, W, H * 0.055);
  ctx.font = `600 ${H * 0.022}px "Manrope", sans-serif`;
  ctx.fillStyle = '#b7a57a';
  ctx.textAlign = 'left';
  ctx.fillText(apiRows && apiRows.length ? 'DEPARTURES  ·  TIMES IN IST' : 'SIMULATED SCHEDULE  ·  TIMES SHOWN ARE ILLUSTRATIVE', W * 0.03, H * 0.973);
  ctx.textAlign = 'right';
  ctx.fillText('PLEASE CHECK YOUR GATE', W * 0.97, H * 0.973);
}

function rr(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
