// AMD Terminal 2 (Ahmedabad, AMD/VAAH) — static site server + live departures proxy.
// Run:  npm install && npm start      (from this folder; PORT env, default 3000; binds 0.0.0.0)
// Live data: set AVIATIONSTACK_KEY (Aviationstack). Without it, a deterministic fallback board is served.
// The viewer's package.json is "type": "module", so this file is an ES module.

import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import express from 'express';

const HERE = path.dirname(fileURLToPath(import.meta.url)); // .../amd-t2/threejs
const SITE_ROOT = HERE;
const V4_GLB = path.resolve(HERE, '..', 'v4', 'amd_t2_entrance.glb');
const LOCAL_GLB = path.join(HERE, 'amd_t2_entrance.glb');

// ---------------------------------------------------------------- static allowlist
const PUBLIC_FILES = new Set(['index.html', 'viewer.js']);
const PUBLIC_DIRS = ['src', 'vendor', 'logos', 'ads'];
// Specific extra public asset the viewer falls back to (placeholder ad screens) when the model has none.
const EXTRA_PUBLIC_FILES = new Set(['test/placeholder_screens.glb']);
// Paths at which the viewer may request the entrance model.
const GLB_ROUTES = new Set(['/amd_t2_entrance.glb', '/v4/amd_t2_entrance.glb']);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.ktx2': 'image/ktx2',
  '.bin': 'application/octet-stream',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.map': 'application/json; charset=utf-8',
};

function isInside(root, p) {
  const rel = path.relative(root, p);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

/** Returns a safe absolute path for an allowlisted site file, or null. */
async function resolveSiteFile(rel) {
  if (!rel || rel.includes('\0') || rel.includes('\\')) return null;
  const parts = rel.split('/');
  if (parts.some((s) => s === '' || s === '.' || s === '..' || s.startsWith('.'))) return null;
  if (parts.some((s) => s === 'node_modules')) return null;
  const allowed =
    (parts.length === 1 && PUBLIC_FILES.has(parts[0])) ||
    (parts.length >= 2 && PUBLIC_DIRS.includes(parts[0])) ||
    EXTRA_PUBLIC_FILES.has(rel);
  if (!allowed) return null;

  const abs = path.join(SITE_ROOT, ...parts);
  try {
    const [realRoot, real] = await Promise.all([fsp.realpath(SITE_ROOT), fsp.realpath(abs)]);
    if (!isInside(realRoot, real)) return null; // symlink escaping the site root
    // The real location must also stay within the allowlisted top-level entry (no symlink hopping into private dirs).
    const realRel = path.relative(realRoot, real).split(path.sep);
    if (realRel.some((s) => s.startsWith('.') || s === 'node_modules')) return null;
    const realAllowed =
      (realRel.length === 1 && PUBLIC_FILES.has(realRel[0])) ||
      (realRel.length >= 2 && PUBLIC_DIRS.includes(realRel[0])) ||
      EXTRA_PUBLIC_FILES.has(realRel.join('/'));
    if (!realAllowed) return null;
    const st = await fsp.stat(real);
    if (!st.isFile()) return null;
    return real;
  } catch {
    return null;
  }
}

async function resolveGlb() {
  // Project-folder copy first (portable), then ../v4 as a fallback when it exists.
  for (const candidate of [LOCAL_GLB, V4_GLB]) {
    try {
      const real = await fsp.realpath(candidate);
      const st = await fsp.stat(real);
      if (!st.isFile()) continue;
      // v4 file must live in the v4 folder; local copy must live in the site root.
      const okV4 = candidate === V4_GLB && isInside(await fsp.realpath(path.dirname(V4_GLB)), real);
      const okLocal = candidate === LOCAL_GLB && isInside(await fsp.realpath(SITE_ROOT), real);
      if (okV4 || okLocal) return { file: real, stat: st };
    } catch { /* try next */ }
  }
  return null;
}

async function sendFile(req, res, file, stat) {
  const type = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
  res.setHeader('Content-Type', type);
  res.setHeader('Content-Length', stat.size);
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Last-Modified', stat.mtime.toUTCString());
  if (req.method === 'HEAD') return res.end();
  const stream = fs.createReadStream(file);
  stream.on('error', () => res.destroy());
  stream.pipe(res);
}

// ---------------------------------------------------------------- IST helpers
const IST_OFFSET_MIN = 330;
const IST_OFFSET_MS = IST_OFFSET_MIN * 60_000;

/** Wall-clock IST fields for an instant. */
function istParts(ms) {
  const d = new Date(ms + IST_OFFSET_MS);
  return {
    y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(),
    hh: d.getUTCHours(), mm: d.getUTCMinutes(), ss: d.getUTCSeconds(),
  };
}
const pad = (n) => String(n).padStart(2, '0');

/** Format an instant as ISO 8601 in IST, e.g. 2026-12-28T14:30:00+05:30 */
function toIstIso(ms) {
  const p = istParts(ms);
  return p.y + '-' + pad(p.m) + '-' + pad(p.d) + 'T' + pad(p.hh) + ':' + pad(p.mm) + ':' + pad(p.ss) + '+05:30';
}

/** Instant for an IST wall-clock time. */
function istToMs(y, m, d, hh, mm, ss = 0) {
  return Date.UTC(y, m - 1, d, hh, mm, ss) - IST_OFFSET_MS;
}

// ---------------------------------------------------------------- status rules
// Consistent uppercase statuses. Relative to the effective departure (estimated time when delayed):
// more than 45 min before: API status (SCHEDULED, DELAYED, ...) | 45..15 min: BOARDING |
// 15..0 min: GATE CLOSED | after: departed (dropped, upcoming only).
// CANCELLED is always CANCELLED, never BOARDING / GATE CLOSED.
function statusFor(effectiveMs, nowMs, apiStatus = 'scheduled', delayed = false) {
  const s = String(apiStatus || '').toLowerCase();
  if (s === 'cancelled') return 'CANCELLED';
  const mins = (effectiveMs - nowMs) / 60_000;
  if (mins <= 0) return 'DEPARTED';
  if (mins <= 15) return 'GATE CLOSED';
  if (mins <= 45) return 'BOARDING';
  if (delayed || s === 'delayed') return 'DELAYED';
  if (!s || s === 'scheduled') return 'SCHEDULED';
  return s.toUpperCase();
}

// ---------------------------------------------------------------- response shape
// { time, flight, airline_iata, airline_name, destination, gate, terminal, status }
// time: ISO 8601 in IST, e.g. 2026-12-28T14:30:00+05:30 (sortable, parsed as the correct instant).
function shapeRow(ms, f, status) {
  const iso = toIstIso(ms);
  return {
    time: iso,
    flight: f.flight,
    airline_iata: f.airline_iata,
    airline_name: f.airline_name,
    destination: f.destination,
    gate: f.gate,
    terminal: f.terminal,
    status,
  };
}

// ---------------------------------------------------------------- fallback board
const FALLBACK_FLIGHTS = [
  { code: 'EK', num: '539', airline: 'Emirates', destination: 'Dubai', dest: 'DXB', gate: '4' },
  { code: 'AI', num: '159', airline: 'Air India', destination: 'London Gatwick', dest: 'LGW', gate: '6' },
  { code: '6E', num: '1405', airline: 'IndiGo', destination: 'Abu Dhabi', dest: 'AUH', gate: '2' },
  { code: 'QR', num: '535', airline: 'Qatar Airways', destination: 'Doha', dest: 'DOH', gate: '5' },
  { code: 'EY', num: '289', airline: 'Etihad Airways', destination: 'Abu Dhabi', dest: 'AUH', gate: '3' },
  { code: 'QP', num: '561', airline: 'Akasa Air', destination: 'Jeddah', dest: 'JED', gate: '7' },
  { code: 'IX', num: '173', airline: 'Air India Express', destination: 'Dubai', dest: 'DXB', gate: '1' },
  { code: 'SQ', num: '505', airline: 'Singapore Airlines', destination: 'Singapore', dest: 'SIN', gate: '8' },
  { code: 'TG', num: '344', airline: 'Thai Airways', destination: 'Bangkok', dest: 'BKK', gate: '5' },
];
// Each flight sits on a fixed 20-minute slot of a repeating 3-hour IST cycle, so its time stays
// stable across refreshes. Upcoming only: each flight shows its next slot strictly after now, so a
// flight moves to its next cycle as soon as it departs (matching the live upcoming-only feed).
const CYCLE_MIN = 180;
const SLOT_MIN = 20;

function fallbackDepartures(nowMs = Date.now()) {
  const cycleMs = CYCLE_MIN * 60_000;
  return FALLBACK_FLIGHTS.map((f, i) => {
    const phase = (i * SLOT_MIN + 5) * 60_000 - IST_OFFSET_MS;
    const sched = phase + (Math.floor((nowMs - phase) / cycleMs) + 1) * cycleMs;
    return { f, sched };
  }).sort((a, b) => a.sched - b.sched).map(({ f, sched }) => shapeRow(sched, {
    flight: f.code + ' ' + f.num,
    airline_iata: f.code,
    airline_name: f.airline,
    destination: f.destination,
    dest_iata: f.dest,
    gate: f.gate,
    terminal: '2',
  }, statusFor(sched, nowMs)));
}

// ---------------------------------------------------------------- live data (Aviationstack) + persistent disk cache
const AVIATIONSTACK_FLIGHTS = 'https://api.aviationstack.com/v1/flights';
const CACHE_FILE = path.join(HERE, 'amd_cache.json');
const CACHE_TTL_MS = 8 * 3600_000;        // refetch only on request when older than 8 h
const FAILURE_BACKOFF_MS = 3600_000;      // after a failed refetch, wait 1 h before trying again
const FETCH_TIMEOUT_MS = 10_000;

const CITIES = {
  DXB: 'Dubai', LGW: 'London Gatwick', LHR: 'London Heathrow', AUH: 'Abu Dhabi', DOH: 'Doha', JED: 'Jeddah',
  SIN: 'Singapore', BKK: 'Bangkok', SHJ: 'Sharjah', RUH: 'Riyadh', DMM: 'Dammam', KWI: 'Kuwait City',
  MCT: 'Muscat', BAH: 'Bahrain', KUL: 'Kuala Lumpur', CMB: 'Colombo', DAC: 'Dhaka', KTM: 'Kathmandu',
  IST: 'Istanbul', ADD: 'Addis Ababa', DWC: 'Dubai World Central', MED: 'Medina', NBO: 'Nairobi',
};

// Disk format: { fetched_at: <epoch ms>, fetched_at_ist: <ISO +05:30>, response: <raw Aviationstack JSON>,
//                retry_after?: <epoch ms> }. The API key is never written.
let diskState = null;      // parsed cache file
let diskLoaded = null;     // promise
let inflight = null;

async function atomicWriteJson(file, obj) {
  const tmp = path.join(path.dirname(file), '.amd_cache.' + process.pid + '.' + crypto.randomUUID() + '.tmp');
  try {
    await fsp.writeFile(tmp, JSON.stringify(obj), { mode: 0o600 });
    await fsp.rename(tmp, file);
  } catch (e) {
    await fsp.unlink(tmp).catch(() => {});
    throw e;
  }
}

function rawList(response) {
  if (response && Array.isArray(response.data)) return response.data;
  if (Array.isArray(response)) return response;
  return null;
}

function loadDisk() {
  if (!diskLoaded) {
    diskLoaded = fsp.readFile(CACHE_FILE, 'utf8').then((txt) => {
      const obj = JSON.parse(txt);
      if (obj && typeof obj === 'object') diskState = obj;
    }).catch(() => { /* missing or unreadable: treated as no cache */ });
  }
  return diskLoaded;
}

function usableCache() {
  return diskState && Number.isFinite(diskState.fetched_at) && rawList(diskState.response) !== null;
}

async function saveDisk() {
  try {
    await atomicWriteJson(CACHE_FILE, diskState);
  } catch (e) {
    console.warn('[departures] could not write cache file:', e.code || e.message);
  }
}

async function fetchUpstream(apiKey) {
  const url = new URL(AVIATIONSTACK_FLIGHTS);
  url.searchParams.set('access_key', apiKey); // URLSearchParams percent-encodes the key
  url.searchParams.set('dep_iata', 'AMD');
  let res;
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS), headers: { Accept: 'application/json' } });
  } catch (e) {
    // Never include the URL (it carries the key) in logs.
    throw new Error('network error or timeout (' + (e && e.name ? e.name : 'error') + ')');
  }
  let body;
  try {
    body = await res.json();
  } catch {
    throw new Error('invalid JSON (HTTP ' + res.status + ')');
  }
  // Aviationstack errors: { error: { code, message } } or { success: false, error: {...} }, sometimes with HTTP 200.
  if (body && typeof body === 'object' && !Array.isArray(body) && (body.error || body.success === false)) {
    const code = body.error && (body.error.code || body.error.type);
    throw new Error('API error ' + (code || 'unknown'));
  }
  if (!res.ok) throw new Error('HTTP ' + res.status);
  if (rawList(body) === null) throw new Error('unexpected API payload');
  return body;
}

/**
 * Returns { source: 'live' | 'stale' | null }. Refetches only when the cache is missing or older
 * than 8 h, and not while a persisted failure backoff is active. Concurrent calls share one fetch.
 */
async function ensureCache(apiKey) {
  await loadDisk();
  const now = Date.now();
  const fresh = usableCache() && now - diskState.fetched_at < CACHE_TTL_MS && diskState.fetched_at <= now + 60_000;
  if (fresh) return { source: 'live' };
  if (!apiKey) return { source: usableCache() ? 'stale' : null };
  if (diskState && Number.isFinite(diskState.retry_after) && now < diskState.retry_after) {
    return { source: usableCache() ? 'stale' : null };
  }
  if (!inflight) {
    inflight = fetchUpstream(apiKey)
      .then(async (body) => {
        const t = Date.now();
        diskState = { fetched_at: t, fetched_at_ist: toIstIso(t), response: body };
        await saveDisk();
        return true;
      })
      .catch(async (e) => {
        diskState = { ...(diskState || {}), retry_after: Date.now() + FAILURE_BACKOFF_MS };
        await saveDisk();
        console.warn('[departures] Aviationstack fetch failed (' + e.message + '); backing off for ' + (FAILURE_BACKOFF_MS / 60000) + ' min' + (usableCache() ? ', serving stale cache' : ', no cache, serving fallback'));
        return false;
      })
      .finally(() => { inflight = null; });
  }
  const ok = await inflight;
  if (ok) return { source: 'live' };
  return { source: usableCache() ? 'stale' : null };
}

/**
 * Aviationstack timestamps carry local airport time even though they end in +00:00
 * (see https://blog.apilayer.com/how-to-build-a-live-flight-tracker-with-the-aviationstack-api-and-vibe-code-it/
 * and github apilayer/aviationstack issue #1). The wall-clock part is read as-is and interpreted
 * as Asia/Kolkata (AMD local) time.
 */
function parseAviationstackIst(s) {
  const m = typeof s === 'string' && s.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return null;
  return istToMs(+m[1], +m[2], +m[3], +m[4], +m[5], +(m[6] || 0));
}

/** Recompute upcoming AMD departures from the raw cached response against the current IST clock. */
function upcomingFromRaw(response, nowMs) {
  const list = rawList(response) || [];
  const rows = [];
  for (const f of list) {
    if (!f || typeof f !== 'object') continue;
    const dep = f.departure || {};
    const arr = f.arrival || {};
    const fl = f.flight || {};
    const al = f.airline || {};
    if (dep.iata && String(dep.iata).toUpperCase() !== 'AMD') continue;
    if (fl.codeshared != null) continue; // codeshare duplicate of an operating flight
    const sched = parseAviationstackIst(dep.scheduled);
    if (sched === null) continue;
    const apiStatus = String(f.flight_status || '').toLowerCase();
    if (apiStatus === 'active' || apiStatus === 'landed' || dep.actual) continue; // already departed
    const est = parseAviationstackIst(dep.estimated);
    const delayMin = Number(dep.delay);
    const delayed = (Number.isFinite(delayMin) && delayMin > 0) || (est !== null && est > sched);
    // Delayed flights are judged by their estimated time when it is later than scheduled.
    const effective = delayed && est !== null && est > sched ? est : sched;
    if (effective <= nowMs) continue; // upcoming only
    const code = String(al.iata || '').toUpperCase();
    let num = fl.number != null ? String(fl.number) : '';
    if (!num && fl.iata) num = String(fl.iata).toUpperCase().replace(code, '');
    const flight = code && num ? code + ' ' + num : String(fl.iata || '').toUpperCase();
    if (!flight) continue;
    const destIata = String(arr.iata || '').toUpperCase();
    rows.push({
      _ms: sched,
      _eff: effective,
      _key: (code + num).toUpperCase() + '@' + sched,
      _status: statusFor(effective, nowMs, apiStatus, delayed),
      flight,
      airline_iata: code,
      airline_name: String(al.name || code || 'Unknown'),
      destination: CITIES[destIata] || String(arr.airport || destIata || ''),
      dest_iata: destIata,
      gate: dep.gate ? String(dep.gate) : '\u2014',
      terminal: dep.terminal ? String(dep.terminal) : '2',
    });
  }
  const seen = new Set();
  return rows
    .sort((a, b) => a._ms - b._ms)
    .filter((r) => (seen.has(r._key) ? false : (seen.add(r._key), true)))
    .map((r) => shapeRow(r._ms, r, r._status));
}

// ---------------------------------------------------------------- app
const app = express();
app.disable('x-powered-by');

app.get('/api/departures', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const apiKey = (process.env.AVIATIONSTACK_KEY || '').trim();
  try {
    const { source } = await ensureCache(apiKey);
    if (source) {
      res.setHeader('X-Data-Source', source);
      return res.json(upcomingFromRaw(diskState.response, Date.now()));
    }
  } catch (e) {
    console.warn('[departures] cache error, serving fallback:', e && e.message);
  }
  res.setHeader('X-Data-Source', 'fallback');
  res.json(fallbackDepartures(Date.now()));
});

app.get('/api/health', (req, res) => res.json({ ok: true }));

app.use(async (req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return res.status(405).type('text/plain').send('Method Not Allowed');
  let pathname;
  try {
    // Parse the raw path ourselves: new URL('//x', base) would treat it as protocol-relative.
    pathname = decodeURIComponent(req.originalUrl.split('?')[0].split('#')[0]);
  } catch {
    return res.status(400).type('text/plain').send('Bad Request');
  }
  if (pathname.includes('\0')) return res.status(400).type('text/plain').send('Bad Request');

  if (GLB_ROUTES.has(pathname)) {
    const glb = await resolveGlb();
    if (!glb) return res.status(404).type('text/plain').send('Not Found');
    return sendFile(req, res, glb.file, glb.stat);
  }

  const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const file = await resolveSiteFile(rel);
  if (!file) return res.status(404).type('text/plain').send('Not Found');
  try {
    const stat = await fsp.stat(file);
    return sendFile(req, res, file, stat);
  } catch {
    return res.status(404).type('text/plain').send('Not Found');
  }
});

app.use((err, req, res, next) => {
  console.error('[server] error:', err && err.message);
  if (!res.headersSent) res.status(500).type('text/plain').send('Internal Server Error');
});

const PORT = process.env.PORT || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const server = app.listen(PORT, HOST, () => {
  console.log('AMD T2 server listening on http://' + HOST + ':' + PORT + '/  (flight data: ' + ((process.env.AVIATIONSTACK_KEY || '').trim() ? 'live key configured' : 'fallback, AVIATIONSTACK_KEY not set') + ')');
});

export { app, server, fallbackDepartures, statusFor };
