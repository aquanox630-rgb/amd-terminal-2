/**
 * Seven rotating vertical totem ads (Emirates, Air India, IndiGo, Etihad & Qatar, Akasa & AI Express,
 * Emaar, DAMAC). Art is drawn on 1024x1792 portrait canvases; landscape screens get a dedicated
 * landscape layout (not a stretched portrait). Logos load asynchronously from ./logos/<name>.png;
 * while missing, crisp high-contrast fallback typography is used. Logos are trademarks of their
 * owners and are only drawn if the user supplies the files.
 */

export const AD_NAMES = [
  'Emirates', 'Air India', 'IndiGo', 'Etihad & Qatar Airways', 'Akasa Air & Air India Express',
  'Emaar Properties Dubai', 'DAMAC Properties Dubai',
];
export const AD_COLORS = [0xd71921, 0xc8102e, 0x1b3fd1, 0xb08d57, 0xff7a1a, 0xc9a45c, 0x2f6f8f];

export const LOGO_FILES = ['adani', 'indigo', 'airindia', 'emirates', 'etihad', 'qatar', 'akasa', 'emaar', 'damac'];
const logos = new Map();

/** Starts loading logos without blocking. onLogo() is called whenever one arrives. */
export function loadLogos(onLogo, base = './logos/') {
  for (const name of LOGO_FILES) {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => { if (img.naturalWidth > 0) { logos.set(name, img); onLogo && onLogo(name); } };
    img.onerror = () => {};
    img.src = base + name + '.png';
  }
}
export function loadedLogos() { return [...logos.keys()]; }

const SANS = '"Manrope", "Inter", "Noto Sans", sans-serif';
const DISPLAY = '"Outfit", "Manrope", sans-serif';
const SERIF = '"Playfair Display", "Libre Baskerville", serif';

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
function lin(ctx, x0, y0, x1, y1, stops) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  for (const [t, c] of stops) g.addColorStop(t, c);
  return g;
}
function rad(ctx, x, y, r0, r1, stops) {
  const g = ctx.createRadialGradient(x, y, r0, x, y, r1);
  for (const [t, c] of stops) g.addColorStop(t, c);
  return g;
}
function fit(ctx, str, weight, size, family, maxW, spacing = 0) {
  let s = size;
  for (let i = 0; i < 40; i++) {
    ctx.font = `${weight} ${s}px ${family}`;
    ctx.letterSpacing = `${spacing * s}px`;
    if (ctx.measureText(str).width <= maxW) break;
    s *= 0.95;
  }
  return s;
}
function text(ctx, str, x, y, o = {}) {
  const { weight = 700, size = 40, family = SANS, color = '#fff', align = 'left', baseline = 'alphabetic', spacing = 0, maxW = Infinity } = o;
  ctx.save();
  fit(ctx, str, weight, size, family, maxW, spacing);
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
  ctx.fillText(str, x, y);
  const w = ctx.measureText(str).width;
  ctx.restore();
  return w;
}

/**
 * Draws a logo if loaded, fitted inside the box (x, y, w, h), otherwise fallback typography.
 * plate: optional background plate colour behind a logo (logos may be dark-on-transparent).
 */
function logo(ctx, name, x, y, w, h, fallback, o = {}) {
  const img = logos.get(name);
  if (img) {
    const s = Math.min(w / img.naturalWidth, h / img.naturalHeight);
    const dw = img.naturalWidth * s, dh = img.naturalHeight * s;
    let dx = x;
    if (o.align === 'center') dx = x + (w - dw) / 2;
    if (o.align === 'right') dx = x + w - dw;
    const dy = y + (h - dh) / 2;
    ctx.save();
    if (o.plate) {
      rr(ctx, dx - h * 0.12, dy - h * 0.12, dw + h * 0.24, dh + h * 0.24, h * 0.12);
      ctx.fillStyle = o.plate; ctx.fill();
    }
    ctx.drawImage(img, dx, dy, dw, dh);
    ctx.restore();
    return;
  }
  const { color = '#fff', weight = 800, family = DISPLAY, spacing = 0.08, align = 'left' } = o;
  const tx = align === 'center' ? x + w / 2 : align === 'right' ? x + w : x;
  text(ctx, fallback, tx, y + h / 2, { weight, family, spacing, color, align, baseline: 'middle', size: h * 0.62, maxW: w });
}

function pill(ctx, label, cx, cy, h, bg, fg, spacing = 0.14) {
  ctx.save();
  ctx.font = `700 ${h * 0.42}px ${SANS}`;
  ctx.letterSpacing = `${spacing * h * 0.42}px`;
  const tw = ctx.measureText(label).width;
  const w = tw + h * 1.6;
  rr(ctx, cx - w / 2, cy - h / 2, w, h, h / 2);
  ctx.fillStyle = bg; ctx.fill();
  ctx.fillStyle = fg;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, cx + spacing * h * 0.21, cy + h * 0.02);
  ctx.restore();
}

function plane(ctx, x, y, s, rot, color) {
  ctx.save();
  ctx.translate(x, y); ctx.rotate(rot); ctx.scale(s, s);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0.5, 0); ctx.lineTo(0.1, -0.06); ctx.lineTo(-0.15, -0.38); ctx.lineTo(-0.25, -0.38);
  ctx.lineTo(-0.12, -0.06); ctx.lineTo(-0.38, -0.05); ctx.lineTo(-0.46, -0.17); ctx.lineTo(-0.5, -0.17);
  ctx.lineTo(-0.46, 0); ctx.lineTo(-0.5, 0.17); ctx.lineTo(-0.46, 0.17); ctx.lineTo(-0.38, 0.05);
  ctx.lineTo(-0.12, 0.06); ctx.lineTo(-0.25, 0.38); ctx.lineTo(-0.15, 0.38); ctx.lineTo(0.1, 0.06);
  ctx.closePath(); ctx.fill();
  ctx.restore();
}

function routeArc(ctx, x0, y0, x1, y1, bend, color, lw) {
  ctx.save();
  ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.setLineDash([lw * 2.5, lw * 2.2]);
  ctx.beginPath(); ctx.moveTo(x0, y0);
  ctx.quadraticCurveTo((x0 + x1) / 2 + bend, (y0 + y1) / 2 - Math.abs(bend) * 0.4, x1, y1);
  ctx.stroke();
  ctx.restore();
}

function airportBrand(ctx, x, y, h, color, align = 'left') {
  // small airport branding element (uses adani.png when present)
  const w = h * 3.6;
  const bx = align === 'right' ? x - w : align === 'center' ? x - w / 2 : x;
  logo(ctx, 'adani', bx, y, w, h, 'ADANI AIRPORTS  ·  AMD T2', { color, align: 'left', weight: 700, spacing: 0.22, family: SANS });
}

// ------------------------------------------------------------------ designs
// Each painter receives (ctx, W, H, portrait).

function emirates(ctx, W, H, P) {
  ctx.fillStyle = lin(ctx, 0, 0, W * 0.4, H, [[0, '#e3222b'], [0.5, '#c8101a'], [1, '#7a0710']]);
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = rad(ctx, W * 0.8, H * 0.2, 0, Math.max(W, H) * 0.7, [[0, 'rgba(255,205,120,0.28)'], [1, 'rgba(255,205,120,0)']]);
  ctx.fillRect(0, 0, W, H);
  const gold = lin(ctx, 0, 0, W, H, [[0, '#f8e3a8'], [0.5, '#d4af5a'], [1, '#f3d68c']]);
  // gold frame
  ctx.strokeStyle = gold; ctx.lineWidth = Math.max(2, W * 0.006);
  const m = W * 0.045; ctx.strokeRect(m, m * (P ? 0.6 : 1), W - 2 * m, H - 2 * m * (P ? 0.6 : 1));

  // Dubai skyline silhouette
  const base = P ? H * 0.80 : H * 0.86;
  ctx.save();
  ctx.fillStyle = 'rgba(60,4,10,0.55)';
  ctx.beginPath(); ctx.moveTo(0, base);
  const bw = W / 14;
  for (let i = 0; i < 14; i++) {
    const hgt = H * (0.04 + ((i * 37) % 11) / 11 * (P ? 0.12 : 0.2));
    ctx.lineTo(i * bw, base - hgt); ctx.lineTo((i + 0.8) * bw, base - hgt);
  }
  ctx.lineTo(W, base); ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.closePath(); ctx.fill();
  // Burj-like spire
  ctx.beginPath();
  const bx = P ? W * 0.72 : W * 0.86;
  ctx.moveTo(bx - W * 0.025, base); ctx.lineTo(bx - W * 0.012, base - H * (P ? 0.2 : 0.36));
  ctx.lineTo(bx, base - H * (P ? 0.27 : 0.48)); ctx.lineTo(bx + W * 0.012, base - H * (P ? 0.2 : 0.36));
  ctx.lineTo(bx + W * 0.025, base); ctx.closePath(); ctx.fill();
  ctx.restore();

  if (P) {
    logo(ctx, 'emirates', W * 0.1, H * 0.06, W * 0.8, H * 0.075, 'EMIRATES', { align: 'center', color: '#fff', spacing: 0.3, family: SERIF, weight: 700 });
    text(ctx, 'EK  ·  DAILY NONSTOP', W / 2, H * 0.19, { align: 'center', size: W * 0.045, spacing: 0.36, color: '#f6dc9a', weight: 700 });
    text(ctx, 'Fly Dubai', W / 2, H * 0.30, { align: 'center', size: W * 0.17, family: SERIF, weight: 600, color: '#ffffff', maxW: W * 0.84 });
    text(ctx, '& beyond', W / 2, H * 0.375, { align: 'center', size: W * 0.13, family: SERIF, weight: 500, color: '#f8e3a8', maxW: W * 0.84 });
    routeArc(ctx, W * 0.2, H * 0.52, W * 0.8, H * 0.46, -W * 0.1, 'rgba(255,230,170,0.85)', W * 0.006);
    plane(ctx, W * 0.52, H * 0.455, W * 0.11, -0.25, '#fff4d6');
    text(ctx, 'AMD', W * 0.2, H * 0.565, { align: 'center', size: W * 0.05, spacing: 0.2, color: '#ffe9b8' });
    text(ctx, 'DXB', W * 0.8, H * 0.505, { align: 'center', size: W * 0.05, spacing: 0.2, color: '#ffe9b8' });
    text(ctx, 'Daily nonstop from', W / 2, H * 0.65, { align: 'center', size: W * 0.058, weight: 500, color: '#ffe9e0' });
    text(ctx, 'Ahmedabad Terminal 2', W / 2, H * 0.695, { align: 'center', size: W * 0.072, weight: 800, color: '#ffffff', maxW: W * 0.84 });
    text(ctx, 'to Dubai & beyond', W / 2, H * 0.738, { align: 'center', size: W * 0.062, weight: 600, color: '#f8e3a8' });
    airportBrand(ctx, W / 2, H * 0.92, H * 0.022, 'rgba(255,235,200,0.9)', 'center');
  } else {
    logo(ctx, 'emirates', W * 0.06, H * 0.1, W * 0.3, H * 0.14, 'EMIRATES', { color: '#fff', spacing: 0.3, family: SERIF, weight: 700 });
    text(ctx, 'Fly Dubai & beyond', W * 0.06, H * 0.52, { size: H * 0.19, family: SERIF, weight: 600, color: '#fff', maxW: W * 0.56 });
    text(ctx, 'Daily nonstop from Ahmedabad Terminal 2 to Dubai & beyond', W * 0.06, H * 0.66, { size: H * 0.062, weight: 600, color: '#f8e3a8', maxW: W * 0.56 });
    routeArc(ctx, W * 0.68, H * 0.62, W * 0.92, H * 0.3, -W * 0.04, 'rgba(255,230,170,0.85)', H * 0.008);
    plane(ctx, W * 0.83, H * 0.39, H * 0.14, -0.7, '#fff4d6');
    text(ctx, 'AMD', W * 0.68, H * 0.7, { align: 'center', size: H * 0.06, spacing: 0.2, color: '#ffe9b8' });
    text(ctx, 'DXB', W * 0.92, H * 0.26, { align: 'center', size: H * 0.06, spacing: 0.2, color: '#ffe9b8' });
    airportBrand(ctx, W * 0.94, H * 0.84, H * 0.045, 'rgba(255,235,200,0.9)', 'right');
  }
}

function airindia(ctx, W, H, P) {
  ctx.fillStyle = lin(ctx, 0, 0, W, H, [[0, '#3b0a2a'], [0.45, '#7a1236'], [1, '#c8102e']]);
  ctx.fillRect(0, 0, W, H);
  // radiating gold arcs
  ctx.save();
  ctx.strokeStyle = 'rgba(232,190,110,0.18)';
  ctx.lineWidth = Math.max(1.5, W * 0.004);
  for (let i = 1; i <= 9; i++) {
    ctx.beginPath(); ctx.arc(W * (P ? 0.5 : 0.85), H * (P ? 1.02 : 0.5), Math.max(W, H) * 0.09 * i, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.restore();
  const gold = '#e8be6e';
  if (P) {
    logo(ctx, 'airindia', W * 0.1, H * 0.06, W * 0.8, H * 0.08, 'AIR INDIA', { align: 'center', color: '#fff', spacing: 0.28, family: DISPLAY });
    text(ctx, 'AI  ·  NONSTOP', W / 2, H * 0.2, { align: 'center', size: W * 0.045, spacing: 0.4, color: gold, weight: 700 });
    text(ctx, 'London', W / 2, H * 0.31, { align: 'center', size: W * 0.16, family: SERIF, weight: 600, color: '#fff', maxW: W * 0.84 });
    text(ctx, 'Gatwick', W / 2, H * 0.385, { align: 'center', size: W * 0.16, family: SERIF, weight: 600, color: '#fff', maxW: W * 0.84 });
    text(ctx, '& Dubai', W / 2, H * 0.455, { align: 'center', size: W * 0.11, family: SERIF, weight: 500, color: gold });
    routeArc(ctx, W * 0.18, H * 0.62, W * 0.5, H * 0.55, -W * 0.05, 'rgba(255,225,170,0.8)', W * 0.006);
    routeArc(ctx, W * 0.5, H * 0.55, W * 0.82, H * 0.62, W * 0.05, 'rgba(255,225,170,0.8)', W * 0.006);
    plane(ctx, W * 0.5, H * 0.545, W * 0.1, -Math.PI / 2, '#fff1d0');
    text(ctx, 'LGW', W * 0.18, H * 0.665, { align: 'center', size: W * 0.045, spacing: 0.2, color: gold });
    text(ctx, 'AMD', W * 0.5, H * 0.6, { align: 'center', size: W * 0.045, spacing: 0.2, color: '#fff' });
    text(ctx, 'DXB', W * 0.82, H * 0.665, { align: 'center', size: W * 0.045, spacing: 0.2, color: gold });
    text(ctx, 'Nonstop to London Gatwick & Dubai', W / 2, H * 0.77, { align: 'center', size: W * 0.056, weight: 700, color: '#fff', maxW: W * 0.86 });
    text(ctx, 'from AMD T2', W / 2, H * 0.815, { align: 'center', size: W * 0.056, weight: 600, color: gold });
    airportBrand(ctx, W / 2, H * 0.92, H * 0.022, 'rgba(255,235,210,0.9)', 'center');
  } else {
    logo(ctx, 'airindia', W * 0.06, H * 0.1, W * 0.3, H * 0.14, 'AIR INDIA', { color: '#fff', spacing: 0.28, family: DISPLAY });
    text(ctx, 'London Gatwick & Dubai', W * 0.06, H * 0.52, { size: H * 0.17, family: SERIF, weight: 600, color: '#fff', maxW: W * 0.62 });
    text(ctx, 'Nonstop from AMD T2', W * 0.06, H * 0.66, { size: H * 0.075, weight: 600, color: gold });
    plane(ctx, W * 0.82, H * 0.45, H * 0.16, -0.5, '#fff1d0');
    airportBrand(ctx, W * 0.94, H * 0.84, H * 0.045, 'rgba(255,235,210,0.9)', 'right');
  }
}

function indigo(ctx, W, H, P) {
  ctx.fillStyle = lin(ctx, 0, 0, W, H, [[0, '#001B94'], [1, '#000f5c']]);
  ctx.fillRect(0, 0, W, H);
  // dot grid motif
  ctx.save();
  const step = W * (P ? 0.07 : 0.035);
  for (let y = step * 0.5; y < H; y += step) for (let x = step * 0.5; x < W; x += step) {
    const k = (x / W + y / H) / 2;
    ctx.fillStyle = `rgba(120,160,255,${0.08 + 0.18 * k})`;
    ctx.beginPath(); ctx.arc(x, y, step * 0.09, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
  if (P) {
    logo(ctx, 'indigo', W * 0.1, H * 0.06, W * 0.8, H * 0.075, 'IndiGo', { align: 'center', color: '#fff', spacing: 0.02, family: DISPLAY, weight: 800 });
    text(ctx, '6E  ·  NONSTOP', W / 2, H * 0.19, { align: 'center', size: W * 0.045, spacing: 0.4, color: '#9fc0ff', weight: 700 });
    text(ctx, '35+', W / 2, H * 0.37, { align: 'center', size: W * 0.36, family: DISPLAY, weight: 800, color: '#ffffff' });
    text(ctx, 'destinations', W / 2, H * 0.44, { align: 'center', size: W * 0.1, family: DISPLAY, weight: 600, color: '#bcd2ff' });
    pill(ctx, 'DOMESTIC  &  INTERNATIONAL', W / 2, H * 0.52, H * 0.045, '#ffffff', '#001B94');
    text(ctx, '35+ nonstop domestic &', W / 2, H * 0.64, { align: 'center', size: W * 0.058, weight: 600, color: '#ffffff', maxW: W * 0.86 });
    text(ctx, 'international destinations', W / 2, H * 0.685, { align: 'center', size: W * 0.058, weight: 600, color: '#ffffff', maxW: W * 0.86 });
    text(ctx, 'from Ahmedabad', W / 2, H * 0.735, { align: 'center', size: W * 0.062, weight: 800, color: '#9fc0ff' });
    plane(ctx, W * 0.5, H * 0.83, W * 0.12, -0.3, 'rgba(255,255,255,0.9)');
    airportBrand(ctx, W / 2, H * 0.92, H * 0.022, 'rgba(220,230,255,0.9)', 'center');
  } else {
    logo(ctx, 'indigo', W * 0.06, H * 0.1, W * 0.26, H * 0.14, 'IndiGo', { color: '#fff', family: DISPLAY, weight: 800 });
    text(ctx, '35+', W * 0.06, H * 0.62, { size: H * 0.36, family: DISPLAY, weight: 800, color: '#fff' });
    text(ctx, 'nonstop domestic & international', W * 0.30, H * 0.46, { size: H * 0.075, weight: 600, color: '#fff', maxW: W * 0.62 });
    text(ctx, 'destinations from Ahmedabad', W * 0.30, H * 0.57, { size: H * 0.075, weight: 600, color: '#bcd2ff', maxW: W * 0.62 });
    airportBrand(ctx, W * 0.94, H * 0.84, H * 0.045, 'rgba(220,230,255,0.9)', 'right');
  }
}

function etihadQatar(ctx, W, H, P) {
  ctx.fillStyle = lin(ctx, 0, 0, W, H, [[0, '#f4efe6'], [1, '#e3d8c6']]);
  ctx.fillRect(0, 0, W, H);
  // split accent panels
  ctx.fillStyle = '#bd955a';
  ctx.fillRect(0, 0, P ? W : W * 0.025, P ? H * 0.018 : H);
  ctx.fillStyle = '#5c0632';
  if (P) ctx.fillRect(0, H * 0.982, W, H * 0.018); else ctx.fillRect(W * 0.975, 0, W * 0.025, H);
  const dark = '#2a1d24';
  if (P) {
    logo(ctx, 'etihad', W * 0.1, H * 0.06, W * 0.36, H * 0.06, 'ETIHAD', { color: '#8a6a34', spacing: 0.26, family: DISPLAY });
    logo(ctx, 'qatar', W * 0.54, H * 0.06, W * 0.36, H * 0.06, 'QATAR', { color: '#5c0632', spacing: 0.26, family: DISPLAY, align: 'right' });
    text(ctx, 'SEAMLESS', W / 2, H * 0.22, { align: 'center', size: W * 0.05, spacing: 0.42, color: '#8a6a34', weight: 700 });
    text(ctx, 'Connections', W / 2, H * 0.30, { align: 'center', size: W * 0.135, family: SERIF, weight: 600, color: dark, maxW: W * 0.86 });
    text(ctx, 'via Abu Dhabi', W / 2, H * 0.37, { align: 'center', size: W * 0.085, family: SERIF, weight: 500, color: '#8a6a34' });
    text(ctx, '& Doha', W / 2, H * 0.425, { align: 'center', size: W * 0.085, family: SERIF, weight: 500, color: '#5c0632' });
    // hub diagram
    const cy = H * 0.60;
    routeArc(ctx, W * 0.5, H * 0.50, W * 0.22, cy, -W * 0.08, 'rgba(138,106,52,0.8)', W * 0.006);
    routeArc(ctx, W * 0.5, H * 0.50, W * 0.78, cy, W * 0.08, 'rgba(92,6,50,0.8)', W * 0.006);
    routeArc(ctx, W * 0.22, cy, W * 0.5, H * 0.70, -W * 0.06, 'rgba(138,106,52,0.5)', W * 0.005);
    routeArc(ctx, W * 0.78, cy, W * 0.5, H * 0.70, W * 0.06, 'rgba(92,6,50,0.5)', W * 0.005);
    ctx.fillStyle = dark; ctx.beginPath(); ctx.arc(W * 0.5, H * 0.50, W * 0.018, 0, Math.PI * 2); ctx.fill();
    text(ctx, 'AMD', W * 0.5, H * 0.485, { align: 'center', size: W * 0.04, spacing: 0.2, color: dark });
    ctx.fillStyle = '#bd955a'; ctx.beginPath(); ctx.arc(W * 0.22, cy, W * 0.016, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#5c0632'; ctx.beginPath(); ctx.arc(W * 0.78, cy, W * 0.016, 0, Math.PI * 2); ctx.fill();
    text(ctx, 'AUH', W * 0.22, cy + H * 0.035, { align: 'center', size: W * 0.04, spacing: 0.2, color: '#8a6a34' });
    text(ctx, 'DOH', W * 0.78, cy + H * 0.035, { align: 'center', size: W * 0.04, spacing: 0.2, color: '#5c0632' });
    text(ctx, 'Seamless connections via', W / 2, H * 0.79, { align: 'center', size: W * 0.052, weight: 600, color: dark });
    text(ctx, 'Abu Dhabi & Doha', W / 2, H * 0.83, { align: 'center', size: W * 0.066, weight: 800, color: dark });
    airportBrand(ctx, W / 2, H * 0.92, H * 0.022, '#5a4a50', 'center');
  } else {
    logo(ctx, 'etihad', W * 0.06, H * 0.1, W * 0.2, H * 0.12, 'ETIHAD', { color: '#8a6a34', spacing: 0.26 });
    logo(ctx, 'qatar', W * 0.29, H * 0.1, W * 0.2, H * 0.12, 'QATAR', { color: '#5c0632', spacing: 0.26 });
    text(ctx, 'Seamless connections', W * 0.06, H * 0.5, { size: H * 0.16, family: SERIF, weight: 600, color: dark, maxW: W * 0.6 });
    text(ctx, 'via Abu Dhabi & Doha', W * 0.06, H * 0.66, { size: H * 0.1, family: SERIF, weight: 500, color: '#5c0632' });
    plane(ctx, W * 0.8, H * 0.5, H * 0.18, -0.4, '#8a6a34');
    airportBrand(ctx, W * 0.94, H * 0.84, H * 0.045, '#5a4a50', 'right');
  }
}

function akasaAix(ctx, W, H, P) {
  ctx.fillStyle = lin(ctx, 0, 0, W, H * 0.55, [[0, '#ff8a1f'], [1, '#ff6a00']]);
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = lin(ctx, 0, H * 0.5, W, H, [[0, '#4b1d5c'], [1, '#2a0f36']]);
  ctx.beginPath();
  if (P) { ctx.moveTo(0, H * 0.5); ctx.bezierCurveTo(W * 0.35, H * 0.45, W * 0.65, H * 0.55, W, H * 0.48); }
  else { ctx.moveTo(W * 0.55, 0); ctx.bezierCurveTo(W * 0.5, H * 0.4, W * 0.58, H * 0.7, W * 0.52, H); ctx.lineTo(W, H); ctx.lineTo(W, 0); }
  if (P) { ctx.lineTo(W, H); ctx.lineTo(0, H); }
  ctx.closePath(); ctx.fill();
  if (P) {
    logo(ctx, 'akasa', W * 0.1, H * 0.055, W * 0.38, H * 0.06, 'AKASA AIR', { color: '#ffffff', spacing: 0.16, family: DISPLAY });
    logo(ctx, 'airindia', W * 0.52, H * 0.055, W * 0.38, H * 0.06, 'AIR INDIA EXPRESS', { color: '#ffffff', spacing: 0.1, family: DISPLAY, align: 'right' });
    text(ctx, 'Direct', W * 0.1, H * 0.23, { size: W * 0.18, family: DISPLAY, weight: 800, color: '#ffffff' });
    text(ctx, 'international', W * 0.1, H * 0.30, { size: W * 0.115, family: DISPLAY, weight: 600, color: '#fff1e0', maxW: W * 0.8 });
    text(ctx, 'flights', W * 0.1, H * 0.365, { size: W * 0.15, family: DISPLAY, weight: 800, color: '#ffffff' });
    plane(ctx, W * 0.7, H * 0.2, W * 0.16, -0.5, 'rgba(255,255,255,0.92)');
    text(ctx, 'Direct international flights', W / 2, H * 0.64, { align: 'center', size: W * 0.062, weight: 700, color: '#ffffff', maxW: W * 0.86 });
    text(ctx, 'from SVPIA Terminal 2', W / 2, H * 0.69, { align: 'center', size: W * 0.062, weight: 700, color: '#ffc58a' });
    pill(ctx, 'QP  ·  IX', W / 2, H * 0.79, H * 0.05, '#ffffff', '#3a1448');
    airportBrand(ctx, W / 2, H * 0.92, H * 0.022, 'rgba(255,230,210,0.9)', 'center');
  } else {
    logo(ctx, 'akasa', W * 0.05, H * 0.09, W * 0.2, H * 0.11, 'AKASA AIR', { color: '#fff', spacing: 0.16 });
    logo(ctx, 'airindia', W * 0.27, H * 0.09, W * 0.22, H * 0.11, 'AIR INDIA EXPRESS', { color: '#fff', spacing: 0.1 });
    text(ctx, 'Direct international flights', W * 0.05, H * 0.5, { size: H * 0.13, family: DISPLAY, weight: 800, color: '#fff', maxW: W * 0.46 });
    text(ctx, 'from SVPIA Terminal 2', W * 0.05, H * 0.64, { size: H * 0.08, weight: 700, color: '#fff1e0' });
    plane(ctx, W * 0.77, H * 0.5, H * 0.2, -0.4, '#ffffff');
    airportBrand(ctx, W * 0.95, H * 0.86, H * 0.045, 'rgba(255,230,210,0.9)', 'right');
  }
}

function skyline(ctx, W, base, H, color, P) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.moveTo(0, base);
  const n = P ? 12 : 22;
  const bw = W / n;
  for (let i = 0; i < n; i++) {
    const hgt = H * (0.05 + ((i * 53) % 13) / 13 * (P ? 0.16 : 0.3));
    ctx.lineTo(i * bw + bw * 0.1, base - hgt);
    ctx.lineTo(i * bw + bw * 0.75, base - hgt);
    ctx.lineTo(i * bw + bw * 0.75, base);
    ctx.lineTo((i + 1) * bw, base);
  }
  ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.closePath(); ctx.fill();
  ctx.restore();
}

function emaar(ctx, W, H, P) {
  ctx.fillStyle = lin(ctx, 0, 0, 0, H, [[0, '#0b1020'], [0.55, '#1a1f36'], [1, '#2c2740']]);
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = rad(ctx, W * 0.5, P ? H * 0.62 : H * 0.7, 0, Math.max(W, H) * 0.6, [[0, 'rgba(230,190,120,0.35)'], [1, 'rgba(230,190,120,0)']]);
  ctx.fillRect(0, 0, W, H);
  skyline(ctx, W, P ? H * 0.78 : H * 0.84, H, 'rgba(8,10,20,0.85)', P);
  const gold = lin(ctx, 0, 0, W, 0, [[0, '#f3dca0'], [0.5, '#c9a45c'], [1, '#f3dca0']]);
  if (P) {
    logo(ctx, 'emaar', W * 0.2, H * 0.06, W * 0.6, H * 0.07, 'EMAAR', { align: 'center', color: '#f3dca0', spacing: 0.4, family: SERIF, weight: 600 });
    text(ctx, 'PROPERTIES  ·  DUBAI', W / 2, H * 0.165, { align: 'center', size: W * 0.04, spacing: 0.36, color: '#d9c28e', weight: 600 });
    text(ctx, 'Downtown', W / 2, H * 0.28, { align: 'center', size: W * 0.14, family: SERIF, weight: 600, color: '#ffffff', maxW: W * 0.86 });
    text(ctx, 'Dubai', W / 2, H * 0.35, { align: 'center', size: W * 0.14, family: SERIF, weight: 600, color: '#ffffff' });
    ctx.fillStyle = gold; ctx.fillRect(W * 0.4, H * 0.385, W * 0.2, Math.max(2, H * 0.0025));
    text(ctx, '& Dubai Creek Harbour', W / 2, H * 0.435, { align: 'center', size: W * 0.072, family: SERIF, weight: 500, color: '#f3dca0', maxW: W * 0.86 });
    text(ctx, 'Luxury residences', W / 2, H * 0.52, { align: 'center', size: W * 0.06, weight: 600, color: '#ffffff' });
    pill(ctx, 'GOLDEN VISA ELIGIBLE', W / 2, H * 0.60, H * 0.046, '#c9a45c', '#14101a', 0.2);
    airportBrand(ctx, W / 2, H * 0.93, H * 0.02, 'rgba(230,215,180,0.85)', 'center');
  } else {
    logo(ctx, 'emaar', W * 0.06, H * 0.1, W * 0.24, H * 0.13, 'EMAAR', { color: '#f3dca0', spacing: 0.4, family: SERIF, weight: 600 });
    text(ctx, 'Downtown Dubai & Dubai Creek Harbour', W * 0.06, H * 0.48, { size: H * 0.12, family: SERIF, weight: 600, color: '#fff', maxW: W * 0.66 });
    text(ctx, 'Luxury residences  •  Golden Visa eligible', W * 0.06, H * 0.62, { size: H * 0.07, weight: 600, color: '#f3dca0' });
    airportBrand(ctx, W * 0.94, H * 0.86, H * 0.045, 'rgba(230,215,180,0.85)', 'right');
  }
}

function damac(ctx, W, H, P) {
  ctx.fillStyle = lin(ctx, 0, 0, W, H, [[0, '#06283d'], [0.5, '#0d4f6e'], [1, '#1b7a96']]);
  ctx.fillRect(0, 0, W, H);
  // water ripples
  ctx.save();
  ctx.strokeStyle = 'rgba(190,235,245,0.16)';
  ctx.lineWidth = Math.max(1.5, W * 0.003);
  const top = P ? H * 0.66 : H * 0.7;
  for (let i = 0; i < 12; i++) {
    const y = top + i * (H - top) / 12;
    ctx.beginPath();
    for (let x = 0; x <= W; x += W / 24) {
      const yy = y + Math.sin(x / W * Math.PI * 4 + i) * H * 0.006;
      x === 0 ? ctx.moveTo(x, yy) : ctx.lineTo(x, yy);
    }
    ctx.stroke();
  }
  ctx.restore();
  skyline(ctx, W, top, H, 'rgba(3,20,32,0.75)', P);
  if (P) {
    logo(ctx, 'damac', W * 0.2, H * 0.06, W * 0.6, H * 0.07, 'DAMAC', { align: 'center', color: '#ffffff', spacing: 0.42, family: DISPLAY, weight: 700 });
    text(ctx, 'PROPERTIES  ·  DUBAI', W / 2, H * 0.165, { align: 'center', size: W * 0.04, spacing: 0.36, color: '#bfe6f0', weight: 600 });
    text(ctx, 'Waterfront', W / 2, H * 0.29, { align: 'center', size: W * 0.14, family: SERIF, weight: 600, color: '#ffffff', maxW: W * 0.86 });
    text(ctx, 'luxury living', W / 2, H * 0.365, { align: 'center', size: W * 0.12, family: SERIF, weight: 500, color: '#d8f3f8', maxW: W * 0.86 });
    text(ctx, 'in Dubai Marina', W / 2, H * 0.43, { align: 'center', size: W * 0.08, family: SERIF, weight: 500, color: '#ffffff' });
    rr(ctx, W * 0.1, H * 0.50, W * 0.8, H * 0.12, W * 0.03);
    ctx.fillStyle = 'rgba(255,255,255,0.10)'; ctx.fill();
    ctx.strokeStyle = 'rgba(220,245,250,0.45)'; ctx.lineWidth = Math.max(1.5, W * 0.003); ctx.stroke();
    text(ctx, 'Exclusive showcase', W / 2, H * 0.55, { align: 'center', size: W * 0.052, weight: 700, color: '#ffffff' });
    text(ctx, 'for Gujarat flyers', W / 2, H * 0.592, { align: 'center', size: W * 0.052, weight: 600, color: '#d8f3f8' });
    airportBrand(ctx, W / 2, H * 0.93, H * 0.02, 'rgba(220,240,245,0.85)', 'center');
  } else {
    logo(ctx, 'damac', W * 0.06, H * 0.1, W * 0.24, H * 0.13, 'DAMAC', { color: '#fff', spacing: 0.42, family: DISPLAY });
    text(ctx, 'Waterfront luxury living in Dubai Marina', W * 0.06, H * 0.48, { size: H * 0.12, family: SERIF, weight: 600, color: '#fff', maxW: W * 0.8 });
    text(ctx, 'Exclusive showcase for Gujarat flyers', W * 0.06, H * 0.62, { size: H * 0.07, weight: 600, color: '#d8f3f8' });
    airportBrand(ctx, W * 0.94, H * 0.86, H * 0.045, 'rgba(220,240,245,0.85)', 'right');
  }
}

const PAINT = [emirates, airindia, indigo, etihadQatar, akasaAix, emaar, damac];

/**
 * Renders ad `index`. Portrait requests use the 1024x1792 master; landscape requests use a
 * dedicated landscape layout at the requested aspect.
 */
export function renderAd(index, w, h) {
  const portrait = h > w * 1.05;
  const c = document.createElement('canvas');
  if (portrait) {
    c.width = 1024; c.height = 1792;
  } else {
    c.width = 2048; c.height = Math.round(2048 * h / w);
  }
  const ctx = c.getContext('2d');
  PAINT[index](ctx, c.width, c.height, portrait);
  return c;
}

export async function loadAdFonts() {
  if (!document.fonts) return;
  const specs = ['700 40px Manrope', '800 40px Outfit', '600 40px "Playfair Display"', '500 40px "Playfair Display"'];
  await Promise.all(specs.map((s) => document.fonts.load(s).catch(() => {})));
  await document.fonts.ready;
}
