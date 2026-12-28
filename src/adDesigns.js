/**
 * Programmatic airport billboard designs for the AMD T2 ad carousel.
 * Each design is drawn in an "upright" pixel space whose aspect matches the physical screen,
 * so nothing is stretched. All artwork and lettering are original shapes/typography.
 */

export const AD_NAMES = ['Gujarat Tourism', 'Adani Airports', 'Bulgaria Air', 'Ahmedabad Duty Free'];

/** Dominant colour of each ad (sRGB hex), used to tint the night bounce lights. */
export const AD_COLORS = [0xff8a3d, 0x1f8fd1, 0x1fa36b, 0xd9ad55];

const SANS = '"Manrope", "Inter", "Noto Sans", sans-serif';
const DISPLAY = '"Outfit", "Manrope", "Inter", sans-serif';
const SERIF = '"Playfair Display", "Libre Baskerville", serif';
const GROTESK = '"Space Grotesk", "Manrope", sans-serif';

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

function fitFont(ctx, str, weight, size, family, maxW, spacing = 0) {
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
  const { weight = 700, size = 40, family = SANS, color = '#fff', align = 'left', baseline = 'alphabetic', spacing = 0, maxW = Infinity, alpha = 1 } = o;
  ctx.save();
  fitFont(ctx, str, weight, size, family, maxW, spacing);
  ctx.fillStyle = color;
  ctx.globalAlpha *= alpha;
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
  ctx.fillText(str, x, y);
  ctx.restore();
}

function pill(ctx, label, cx, cy, h, o = {}) {
  const { bg = '#fff', fg = '#000', weight = 700, family = SANS, spacing = 0.12, padX = 0.9 } = o;
  ctx.save();
  ctx.font = `${weight} ${h * 0.42}px ${family}`;
  ctx.letterSpacing = `${spacing * h * 0.42}px`;
  const tw = ctx.measureText(label).width;
  const w = tw + h * padX * 2;
  rr(ctx, cx - w / 2, cy - h / 2, w, h, h / 2);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, cx + spacing * h * 0.21, cy + h * 0.02);
  ctx.restore();
  return w;
}

function noise(ctx, W, H, alpha, seed = 7) {
  const t = document.createElement('canvas');
  t.width = t.height = 128;
  const tc = t.getContext('2d');
  const img = tc.createImageData(128, 128);
  let s = seed;
  for (let i = 0; i < img.data.length; i += 4) {
    s = (s * 16807) % 2147483647;
    const v = s % 256;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  tc.putImageData(img, 0, 0);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.globalCompositeOperation = 'overlay';
  ctx.fillStyle = ctx.createPattern(t, 'repeat');
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

function vignette(ctx, W, H, strength = 0.35) {
  ctx.save();
  ctx.fillStyle = rad(ctx, W / 2, H / 2, Math.min(W, H) * 0.35, Math.max(W, H) * 0.75, [[0, 'rgba(0,0,0,0)'], [1, `rgba(0,0,0,${strength})`]]);
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

// ---------------------------------------------------------------- 1. Gujarat Tourism
function drawGujarat(ctx, W, H, portrait) {
  ctx.fillStyle = lin(ctx, 0, 0, 0, H, portrait
    ? [[0, '#1b1140'], [0.22, '#4a1f63'], [0.42, '#b8426a'], [0.56, '#f28a4b'], [0.64, '#ffd08a']]
    : [[0, '#1d1245'], [0.3, '#5a2366'], [0.55, '#c94a63'], [0.72, '#f79a52'], [0.8, '#ffd08a']]);
  ctx.fillRect(0, 0, W, H);

  const horizon = portrait ? H * 0.64 : H * 0.76;
  const sunX = portrait ? W * 0.68 : W * 0.74;
  const sunY = horizon - (portrait ? H * 0.07 : H * 0.1);
  const sunR = portrait ? W * 0.13 : H * 0.13;

  let s = 11;
  ctx.save();
  for (let i = 0; i < 70; i++) {
    s = (s * 16807) % 2147483647; const x = (s % 1000) / 1000 * W;
    s = (s * 16807) % 2147483647; const y = (s % 1000) / 1000 * horizon * 0.45;
    s = (s * 16807) % 2147483647; const a = 0.25 + (s % 100) / 160;
    ctx.globalAlpha = a * (1 - y / (horizon * 0.5));
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(x, y, Math.max(1, W * 0.0016), 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();

  ctx.fillStyle = rad(ctx, sunX, sunY, sunR * 0.6, sunR * 4.2, [[0, 'rgba(255,214,140,0.75)'], [0.4, 'rgba(255,150,90,0.28)'], [1, 'rgba(255,120,80,0)']]);
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = rad(ctx, sunX, sunY - sunR * 0.2, 0, sunR, [[0, '#fff6dc'], [0.7, '#ffd58a'], [1, '#ff9f5a']]);
  ctx.beginPath(); ctx.arc(sunX, sunY, sunR, 0, Math.PI * 2); ctx.fill();

  ctx.fillStyle = lin(ctx, 0, horizon, 0, H, [[0, '#f6dcc4'], [0.25, '#efe3e6'], [1, '#c9c2dc']]);
  ctx.fillRect(0, horizon, W, H - horizon);
  ctx.fillStyle = lin(ctx, 0, horizon, 0, H, [[0, 'rgba(255,190,120,0.55)'], [1, 'rgba(255,190,120,0)']]);
  ctx.beginPath();
  ctx.moveTo(sunX - sunR * 0.9, horizon); ctx.lineTo(sunX + sunR * 0.9, horizon);
  ctx.lineTo(sunX + sunR * 2.2, H); ctx.lineTo(sunX - sunR * 2.2, H);
  ctx.closePath(); ctx.fill();

  ctx.save();
  ctx.strokeStyle = 'rgba(120,100,140,0.22)';
  ctx.lineWidth = Math.max(1, W * 0.0015);
  s = 5;
  for (let i = 0; i < 26; i++) {
    s = (s * 16807) % 2147483647; const x = (s % 1000) / 1000 * W;
    s = (s * 16807) % 2147483647; const y = horizon + (s % 1000) / 1000 * (H - horizon);
    const depth = (y - horizon) / (H - horizon);
    const r = (portrait ? W : H) * (0.02 + depth * 0.06);
    ctx.beginPath();
    for (let k = 0; k < 6; k++) {
      const a = k * Math.PI / 3 + 0.3;
      const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r * 0.35;
      k ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
    }
    ctx.closePath(); ctx.stroke();
  }
  ctx.restore();

  const hillBase = horizon;
  ctx.fillStyle = 'rgba(58,26,70,0.85)';
  ctx.beginPath();
  ctx.moveTo(0, hillBase);
  ctx.bezierCurveTo(W * 0.08, hillBase - H * 0.05, W * 0.16, hillBase - H * 0.06, W * 0.26, hillBase - H * 0.015);
  ctx.bezierCurveTo(W * 0.32, hillBase, W * 0.36, hillBase, W * 0.42, hillBase);
  ctx.closePath(); ctx.fill();

  drawLion(ctx, portrait ? W * 0.2 : W * 0.13, hillBase, (portrait ? W * 0.3 : H * 0.26), '#2a1238');

  const pad = W * (portrait ? 0.08 : 0.06);
  if (portrait) {
    text(ctx, 'GUJARAT TOURISM', W / 2, H * 0.075, { weight: 700, size: W * 0.052, family: SANS, align: 'center', spacing: 0.42, maxW: W * 0.8, color: '#ffe6c2' });
    ctx.strokeStyle = 'rgba(255,230,194,0.6)'; ctx.lineWidth = Math.max(1.5, W * 0.003);
    ctx.beginPath(); ctx.moveTo(W * 0.36, H * 0.098); ctx.lineTo(W * 0.64, H * 0.098); ctx.stroke();
    text(ctx, 'Where the', W / 2, H * 0.17, { weight: 500, size: W * 0.075, family: SERIF, align: 'center', color: '#fff3e4' });
    text(ctx, 'horizon', W / 2, H * 0.245, { weight: 600, size: W * 0.15, family: SERIF, align: 'center', color: '#ffffff', maxW: W * 0.86 });
    text(ctx, 'turns white', W / 2, H * 0.315, { weight: 500, size: W * 0.11, family: SERIF, align: 'center', color: '#ffe1b8', maxW: W * 0.86 });

    const cardY = H * 0.79, cardH = H * 0.125, gap = W * 0.04;
    const cardW = (W - pad * 2 - gap) / 2;
    infoCard(ctx, pad, cardY, cardW, cardH, 'RANN OF KUTCH', 'The great white salt desert', W);
    infoCard(ctx, pad + cardW + gap, cardY, cardW, cardH, 'GIR', 'Home of the Asiatic lion', W);
    text(ctx, 'DISCOVER GUJARAT  ·  PLAN YOUR JOURNEY', W / 2, H * 0.955, { weight: 600, size: W * 0.034, family: SANS, align: 'center', spacing: 0.22, color: '#3a2350', maxW: W * 0.84 });
  } else {
    text(ctx, 'GUJARAT TOURISM', pad, H * 0.13, { weight: 700, size: H * 0.05, family: SANS, spacing: 0.42, color: '#ffe6c2' });
    text(ctx, 'Where the horizon', pad, H * 0.33, { weight: 500, size: H * 0.13, family: SERIF, color: '#fff3e4', maxW: W * 0.55 });
    text(ctx, 'turns white', pad, H * 0.49, { weight: 600, size: H * 0.17, family: SERIF, color: '#ffffff', maxW: W * 0.5 });
    const bx = W * 0.66;
    labelLine(ctx, bx, H * 0.2, W * 0.28, 'RANN OF KUTCH', 'The great white salt desert', H);
    labelLine(ctx, bx, H * 0.36, W * 0.28, 'GIR', 'Home of the Asiatic lion', H);
    text(ctx, 'DISCOVER GUJARAT', pad, H * 0.62, { weight: 600, size: H * 0.04, family: SANS, spacing: 0.26, color: '#ffe6c2' });
  }
  noise(ctx, W, H, 0.06);
}

function infoCard(ctx, x, y, w, h, title, sub, W) {
  ctx.save();
  rr(ctx, x, y, w, h, h * 0.16);
  ctx.fillStyle = 'rgba(32,14,52,0.55)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,220,180,0.35)';
  ctx.lineWidth = Math.max(1, W * 0.002);
  ctx.stroke();
  text(ctx, title, x + w / 2, y + h * 0.44, { weight: 800, size: h * 0.24, family: SANS, align: 'center', spacing: 0.12, color: '#ffd9a3', maxW: w * 0.86 });
  text(ctx, sub, x + w / 2, y + h * 0.72, { weight: 500, size: h * 0.15, family: SANS, align: 'center', color: '#f4e9f7', maxW: w * 0.88 });
  ctx.restore();
}

function labelLine(ctx, x, y, w, title, sub, H) {
  ctx.save();
  ctx.fillStyle = '#ffd08a';
  ctx.fillRect(x, y - H * 0.035, H * 0.07, Math.max(2, H * 0.007));
  text(ctx, title, x, y + H * 0.035, { weight: 800, size: H * 0.062, family: SANS, spacing: 0.12, color: '#fff4e2', maxW: w });
  text(ctx, sub, x, y + H * 0.095, { weight: 500, size: H * 0.042, family: SANS, color: '#f6dccb', maxW: w });
  ctx.restore();
}

/** Stylised side-profile Asiatic lion silhouette, feet at (x, baseY), length L. Original shape. */
function drawLion(ctx, x, baseY, L, color) {
  ctx.save();
  ctx.translate(x, baseY);
  ctx.scale(L, L);
  ctx.fillStyle = color;
  ctx.fillRect(-0.36, -0.3, 0.055, 0.3);
  ctx.fillRect(-0.25, -0.3, 0.05, 0.3);
  ctx.fillRect(0.2, -0.3, 0.055, 0.3);
  ctx.fillRect(0.31, -0.3, 0.05, 0.3);
  ctx.strokeStyle = color; ctx.lineWidth = 0.022; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-0.38, -0.36); ctx.quadraticCurveTo(-0.56, -0.34, -0.52, -0.12); ctx.stroke();
  ctx.beginPath(); ctx.arc(-0.52, -0.1, 0.03, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-0.4, -0.36);
  ctx.bezierCurveTo(-0.4, -0.5, -0.1, -0.52, 0.12, -0.5);
  ctx.bezierCurveTo(0.3, -0.5, 0.4, -0.46, 0.4, -0.34);
  ctx.lineTo(0.36, -0.26);
  ctx.bezierCurveTo(0.1, -0.22, -0.2, -0.23, -0.36, -0.27);
  ctx.closePath(); ctx.fill();
  ctx.beginPath();
  for (let k = 0; k < 18; k++) {
    const a = (k / 18) * Math.PI * 2;
    const r = k % 2 ? 0.19 : 0.25;
    const px = 0.36 + Math.cos(a) * r * 0.95, py = -0.47 + Math.sin(a) * r;
    k ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
  }
  ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.ellipse(0.47, -0.47, 0.12, 0.1, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(0.58, -0.44, 0.06, 0.045, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

// ---------------------------------------------------------------- 2. Adani Airports
function drawAdani(ctx, W, H, portrait) {
  ctx.fillStyle = lin(ctx, 0, 0, W, H, [[0, '#041a33'], [0.55, '#07355c'], [1, '#0b5d8f']]);
  ctx.fillRect(0, 0, W, H);

  ctx.save();
  const cx = portrait ? W * 0.5 : W * 0.78;
  const cy = portrait ? H * 0.66 : H * 0.55;
  const R = portrait ? W * 0.95 : H * 0.95;
  for (let i = 0; i < 9; i++) {
    const r = R * (0.35 + i * 0.11);
    ctx.strokeStyle = `rgba(${120 + i * 10},${200 + i * 5},255,${0.2 - i * 0.015})`;
    ctx.lineWidth = Math.max(1.5, (portrait ? W : H) * (0.006 - i * 0.0004));
    ctx.beginPath();
    ctx.ellipse(cx, cy, r, r * 0.42, -0.18, Math.PI * 0.95, Math.PI * 2.05);
    ctx.stroke();
  }
  ctx.restore();
  ctx.fillStyle = rad(ctx, cx, cy, 0, R * 0.8, [[0, 'rgba(80,200,255,0.22)'], [1, 'rgba(80,200,255,0)']]);
  ctx.fillRect(0, 0, W, H);

  ctx.save();
  ctx.fillStyle = 'rgba(160,220,255,0.18)';
  const step = (portrait ? W : H) * 0.045;
  for (let y = step; y < H * 0.3; y += step) for (let x = step; x < W; x += step) {
    ctx.beginPath(); ctx.arc(x, y, Math.max(1, step * 0.05), 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();

  const pad = W * (portrait ? 0.09 : 0.06);
  const mark = (x, y, s) => {
    ctx.save();
    ctx.translate(x, y);
    const cols = ['#5fd3ff', '#2aa7e6', '#ffffff'];
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = cols[i];
      const bh = s * (0.45 + i * 0.275);
      rr(ctx, i * s * 0.36, s - bh, s * 0.24, bh, s * 0.06);
      ctx.fill();
    }
    ctx.restore();
  };

  if (portrait) {
    mark(pad, H * 0.06, W * 0.1);
    text(ctx, 'ADANI AIRPORTS', pad + W * 0.15, H * 0.06 + W * 0.068, { weight: 700, size: W * 0.05, family: DISPLAY, spacing: 0.2, color: '#e8f6ff', maxW: W * 0.66 });
    text(ctx, 'WELCOME TO', pad, H * 0.27, { weight: 600, size: W * 0.07, family: DISPLAY, spacing: 0.36, color: '#7fdcff' });
    text(ctx, 'Ahmedabad', pad, H * 0.36, { weight: 700, size: W * 0.165, family: DISPLAY, color: '#ffffff', maxW: W - pad * 2 });
    const by = H * 0.41, bh = H * 0.13;
    rr(ctx, pad, by, W * 0.36, bh, bh * 0.18);
    ctx.fillStyle = lin(ctx, pad, by, pad + W * 0.36, by + bh, [[0, '#ffb347'], [1, '#ff7a3d']]);
    ctx.fill();
    text(ctx, 'T2', pad + W * 0.18, by + bh * 0.53, { weight: 800, size: bh * 0.72, family: DISPLAY, align: 'center', baseline: 'middle', color: '#06203a' });
    text(ctx, 'TERMINAL 2', pad + W * 0.41, by + bh * 0.42, { weight: 700, size: W * 0.052, family: DISPLAY, spacing: 0.18, color: '#ffffff' });
    text(ctx, 'International & Domestic', pad + W * 0.41, by + bh * 0.74, { weight: 500, size: W * 0.04, family: SANS, color: '#bfe6fa', maxW: W * 0.5 });

    text(ctx, 'A warm welcome to the', W / 2, H * 0.86, { weight: 500, size: W * 0.05, family: SANS, align: 'center', color: '#d6effc' });
    text(ctx, 'heart of Gujarat', W / 2, H * 0.905, { weight: 600, size: W * 0.062, family: SERIF, align: 'center', color: '#ffffff' });
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.fillRect(pad, H * 0.94, W - pad * 2, Math.max(1, W * 0.002));
    text(ctx, 'SVPIA  ·  AMD', W / 2, H * 0.968, { weight: 600, size: W * 0.034, family: SANS, align: 'center', spacing: 0.3, color: '#9fd8f5' });
  } else {
    mark(pad, H * 0.09, H * 0.1);
    text(ctx, 'ADANI AIRPORTS', pad + H * 0.15, H * 0.09 + H * 0.068, { weight: 700, size: H * 0.052, family: DISPLAY, spacing: 0.2, color: '#e8f6ff' });
    text(ctx, 'WELCOME TO', pad, H * 0.4, { weight: 600, size: H * 0.065, family: DISPLAY, spacing: 0.36, color: '#7fdcff' });
    text(ctx, 'Ahmedabad', pad, H * 0.6, { weight: 700, size: H * 0.2, family: DISPLAY, color: '#ffffff', maxW: W * 0.55 });
    const bx = pad, by = H * 0.68, bh = H * 0.2;
    rr(ctx, bx, by, H * 0.36, bh, bh * 0.18);
    ctx.fillStyle = lin(ctx, bx, by, bx + H * 0.36, by + bh, [[0, '#ffb347'], [1, '#ff7a3d']]);
    ctx.fill();
    text(ctx, 'T2', bx + H * 0.18, by + bh * 0.54, { weight: 800, size: bh * 0.72, family: DISPLAY, align: 'center', baseline: 'middle', color: '#06203a' });
    text(ctx, 'TERMINAL 2', bx + H * 0.44, by + bh * 0.45, { weight: 700, size: H * 0.06, family: DISPLAY, spacing: 0.18, color: '#ffffff' });
    text(ctx, 'A warm welcome to the heart of Gujarat', bx + H * 0.44, by + bh * 0.8, { weight: 500, size: H * 0.046, family: SANS, color: '#c4e9fb' });
    text(ctx, 'SVPIA · AMD', W - pad, H * 0.14, { weight: 600, size: H * 0.04, family: SANS, align: 'right', spacing: 0.3, color: '#9fd8f5' });
  }
  vignette(ctx, W, H, 0.3);
  noise(ctx, W, H, 0.05);
}

// ---------------------------------------------------------------- 3. Bulgaria Air
function drawBulgaria(ctx, W, H, portrait) {
  ctx.fillStyle = lin(ctx, 0, 0, W * 0.3, H, [[0, '#f7fbf8'], [0.6, '#e6f3ec'], [1, '#cfe8da']]);
  ctx.fillRect(0, 0, W, H);

  ctx.save();
  ctx.beginPath();
  if (portrait) {
    ctx.moveTo(0, H * 0.5);
    ctx.bezierCurveTo(W * 0.3, H * 0.44, W * 0.7, H * 0.5, W, H * 0.42);
    ctx.lineTo(W, H); ctx.lineTo(0, H);
  } else {
    ctx.moveTo(W * 0.56, 0);
    ctx.bezierCurveTo(W * 0.5, H * 0.35, W * 0.56, H * 0.7, W * 0.5, H);
    ctx.lineTo(W, H); ctx.lineTo(W, 0);
  }
  ctx.closePath();
  ctx.fillStyle = lin(ctx, 0, H * 0.4, W, H, [[0, '#0d4a36'], [1, '#062a1f']]);
  ctx.fill();
  ctx.restore();

  const hub = portrait ? [W * 0.5, H * 0.72] : [W * 0.74, H * 0.58];
  const dests = portrait
    ? [[W * 0.14, H * 0.62], [W * 0.3, H * 0.9], [W * 0.82, H * 0.6], [W * 0.72, H * 0.9], [W * 0.9, H * 0.8]]
    : [[W * 0.58, H * 0.3], [W * 0.62, H * 0.82], [W * 0.92, H * 0.25], [W * 0.93, H * 0.78], [W * 0.8, H * 0.9]];
  ctx.save();
  ctx.lineWidth = Math.max(1.5, (portrait ? W : H) * 0.004);
  for (const [dx, dy] of dests) {
    ctx.strokeStyle = 'rgba(150,240,190,0.55)';
    ctx.setLineDash([ctx.lineWidth * 2.2, ctx.lineWidth * 2.2]);
    ctx.beginPath();
    ctx.moveTo(hub[0], hub[1]);
    ctx.quadraticCurveTo((hub[0] + dx) / 2, Math.min(hub[1], dy) - H * (portrait ? 0.08 : 0.16), dx, dy);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#b9f5d3';
    ctx.beginPath(); ctx.arc(dx, dy, ctx.lineWidth * 1.8, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = '#ffcf5a';
  ctx.beginPath(); ctx.arc(hub[0], hub[1], ctx.lineWidth * 3, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(255,207,90,0.5)';
  ctx.beginPath(); ctx.arc(hub[0], hub[1], ctx.lineWidth * 6, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();

  const ribbon = (x, y, s) => {
    ctx.save();
    ctx.translate(x, y);
    const cols = ['#1f9d63', '#ffffff', '#d7263d'];
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = cols[i];
      ctx.strokeStyle = 'rgba(10,60,40,0.25)';
      ctx.beginPath();
      const yy = i * s * 0.3;
      ctx.moveTo(0, yy + s * 0.22);
      ctx.lineTo(s * 0.75, yy);
      ctx.lineTo(s * 0.95, yy);
      ctx.lineTo(s * 0.2, yy + s * 0.22);
      ctx.closePath();
      ctx.fill();
      if (i === 1) { ctx.lineWidth = Math.max(1, s * 0.015); ctx.stroke(); }
    }
    ctx.restore();
  };

  const pad = W * (portrait ? 0.09 : 0.06);
  if (portrait) {
    ribbon(pad, H * 0.055, W * 0.13);
    text(ctx, 'BULGARIA AIR', pad + W * 0.17, H * 0.055 + W * 0.075, { weight: 700, size: W * 0.052, family: GROTESK, spacing: 0.16, color: '#0d3b2b', maxW: W * 0.64 });
    text(ctx, 'Direct', pad, H * 0.22, { weight: 700, size: W * 0.17, family: GROTESK, color: '#0b3a29', maxW: W - pad * 2 });
    text(ctx, 'International', pad, H * 0.295, { weight: 500, size: W * 0.125, family: GROTESK, color: '#14603f', maxW: W - pad * 2 });
    text(ctx, 'Connections', pad, H * 0.37, { weight: 700, size: W * 0.135, family: GROTESK, color: '#0b3a29', maxW: W - pad * 2 });
    ctx.fillStyle = '#d7263d';
    ctx.fillRect(pad, H * 0.395, W * 0.18, Math.max(3, W * 0.01));
    pill(ctx, 'FLY FROM AHMEDABAD', W * 0.5, H * 0.93, H * 0.05, { bg: '#ffffff', fg: '#0b3a29', spacing: 0.18 });
    text(ctx, 'AMD', hub[0], hub[1] + H * 0.035, { weight: 700, size: W * 0.04, family: GROTESK, align: 'center', spacing: 0.2, color: '#ffcf5a' });
  } else {
    ribbon(pad, H * 0.08, H * 0.13);
    text(ctx, 'BULGARIA AIR', pad + H * 0.17, H * 0.08 + H * 0.075, { weight: 700, size: H * 0.055, family: GROTESK, spacing: 0.16, color: '#0d3b2b' });
    text(ctx, 'Direct', pad, H * 0.45, { weight: 700, size: H * 0.19, family: GROTESK, color: '#0b3a29' });
    text(ctx, 'International', pad, H * 0.6, { weight: 500, size: H * 0.13, family: GROTESK, color: '#14603f' });
    text(ctx, 'Connections', pad, H * 0.76, { weight: 700, size: H * 0.15, family: GROTESK, color: '#0b3a29' });
    ctx.fillStyle = '#d7263d';
    ctx.fillRect(pad, H * 0.82, H * 0.2, Math.max(3, H * 0.012));
    text(ctx, 'FLY FROM AHMEDABAD', pad + H * 0.25, H * 0.845, { weight: 700, size: H * 0.042, family: GROTESK, spacing: 0.2, color: '#0d3b2b' });
    text(ctx, 'AMD', hub[0], hub[1] + H * 0.07, { weight: 700, size: H * 0.045, family: GROTESK, align: 'center', spacing: 0.2, color: '#ffcf5a' });
  }
  noise(ctx, W, H, 0.04);
}

// ---------------------------------------------------------------- 4. Ahmedabad Duty Free
function drawDutyFree(ctx, W, H, portrait) {
  ctx.fillStyle = rad(ctx, W * 0.5, portrait ? H * 0.42 : H * 0.5, 0, Math.max(W, H) * 0.8, [[0, '#2a2233'], [0.55, '#15111c'], [1, '#08060b']]);
  ctx.fillRect(0, 0, W, H);

  ctx.save();
  const fx = W * 0.5, fy = portrait ? H * 1.02 : H * 1.25;
  ctx.strokeStyle = 'rgba(217,173,85,0.16)';
  ctx.lineWidth = Math.max(1, W * 0.0015);
  const rays = 36;
  for (let i = 0; i <= rays; i++) {
    const a = Math.PI + (i / rays) * Math.PI;
    ctx.beginPath();
    ctx.moveTo(fx, fy);
    ctx.lineTo(fx + Math.cos(a) * Math.max(W, H) * 1.6, fy + Math.sin(a) * Math.max(W, H) * 1.6);
    ctx.stroke();
  }
  for (let k = 1; k <= 5; k++) {
    ctx.beginPath();
    ctx.arc(fx, fy, Math.max(W, H) * 0.16 * k, Math.PI, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  const gold = () => lin(ctx, 0, 0, W, H, [[0, '#f6e2a8'], [0.45, '#d9ad55'], [0.7, '#f3d98f'], [1, '#b8893a']]);

  const bottle = (x, y, s, alpha) => {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    ctx.strokeStyle = gold();
    ctx.lineWidth = Math.max(1.5, s * 0.025);
    rr(ctx, -s * 0.32, -s * 0.55, s * 0.64, s * 0.75, s * 0.06); ctx.stroke();
    ctx.strokeRect(-s * 0.08, -s * 0.72, s * 0.16, s * 0.17);
    ctx.fillStyle = gold();
    rr(ctx, -s * 0.14, -s * 0.86, s * 0.28, s * 0.15, s * 0.03); ctx.fill();
    ctx.globalAlpha = alpha * 0.35;
    ctx.fillStyle = gold();
    rr(ctx, -s * 0.26, -s * 0.3, s * 0.52, s * 0.44, s * 0.04); ctx.fill();
    ctx.restore();
  };
  const bag = (x, y, s, alpha) => {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    ctx.strokeStyle = gold();
    ctx.lineWidth = Math.max(1.5, s * 0.025);
    ctx.beginPath();
    ctx.moveTo(-s * 0.36, -s * 0.5); ctx.lineTo(s * 0.36, -s * 0.5); ctx.lineTo(s * 0.42, s * 0.3); ctx.lineTo(-s * 0.42, s * 0.3);
    ctx.closePath(); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, -s * 0.5, s * 0.16, Math.PI, Math.PI * 2); ctx.stroke();
    ctx.restore();
  };

  const pad = W * (portrait ? 0.09 : 0.06);
  ctx.save();
  ctx.strokeStyle = 'rgba(217,173,85,0.55)';
  ctx.lineWidth = Math.max(1.5, (portrait ? W : H) * 0.004);
  const m = (portrait ? W : H) * 0.035;
  ctx.strokeRect(m, m, W - 2 * m, H - 2 * m);
  ctx.restore();

  if (portrait) {
    bottle(W * 0.3, H * 0.2, W * 0.26, 0.9);
    bottle(W * 0.55, H * 0.225, W * 0.2, 0.7);
    bag(W * 0.76, H * 0.22, W * 0.24, 0.75);
    text(ctx, 'AHMEDABAD', W / 2, H * 0.43, { weight: 600, size: W * 0.075, family: SANS, align: 'center', spacing: 0.5, color: '#e9cf8e', maxW: W * 0.8 });
    ctx.save(); ctx.fillStyle = gold();
    fitFont(ctx, 'DUTY FREE', 600, W * 0.2, SERIF, W * 0.82, 0.04);
    ctx.textAlign = 'center'; ctx.fillText('DUTY FREE', W / 2, H * 0.53);
    ctx.restore();
    ctx.strokeStyle = 'rgba(217,173,85,0.7)'; ctx.lineWidth = Math.max(1, W * 0.0025);
    ctx.beginPath(); ctx.moveTo(W * 0.2, H * 0.575); ctx.lineTo(W * 0.46, H * 0.575); ctx.moveTo(W * 0.54, H * 0.575); ctx.lineTo(W * 0.8, H * 0.575); ctx.stroke();
    ctx.save(); ctx.translate(W * 0.5, H * 0.575); ctx.rotate(Math.PI / 4); ctx.fillStyle = '#e9cf8e'; ctx.fillRect(-W * 0.012, -W * 0.012, W * 0.024, W * 0.024); ctx.restore();
    text(ctx, 'Fragrance  ·  Spirits  ·  Fashion  ·  Gifts', W / 2, H * 0.625, { weight: 500, size: W * 0.042, family: SANS, align: 'center', color: '#f1e6cf', maxW: W * 0.82 });
    text(ctx, 'Tax-free shopping', W / 2, H * 0.75, { weight: 500, size: W * 0.085, family: SERIF, align: 'center', color: '#ffffff' });
    text(ctx, 'before you fly', W / 2, H * 0.805, { weight: 500, size: W * 0.085, family: SERIF, align: 'center', color: '#ffffff' });
    pill(ctx, 'DEPARTURES  ·  ARRIVALS', W / 2, H * 0.9, H * 0.048, { bg: '#d9ad55', fg: '#120d08', spacing: 0.2 });
  } else {
    text(ctx, 'AHMEDABAD', pad + W * 0.02, H * 0.25, { weight: 600, size: H * 0.07, family: SANS, spacing: 0.5, color: '#e9cf8e' });
    ctx.save(); ctx.fillStyle = gold();
    fitFont(ctx, 'DUTY FREE', 600, H * 0.27, SERIF, W * 0.55, 0.04);
    ctx.textAlign = 'left'; ctx.fillText('DUTY FREE', pad + W * 0.02, H * 0.52);
    ctx.restore();
    ctx.strokeStyle = 'rgba(217,173,85,0.7)'; ctx.lineWidth = Math.max(1, H * 0.004);
    ctx.beginPath(); ctx.moveTo(pad + W * 0.02, H * 0.59); ctx.lineTo(pad + W * 0.3, H * 0.59); ctx.stroke();
    text(ctx, 'Tax-free shopping before you fly', pad + W * 0.02, H * 0.7, { weight: 500, size: H * 0.075, family: SERIF, color: '#ffffff' });
    text(ctx, 'Fragrance  ·  Spirits  ·  Fashion  ·  Gifts', pad + W * 0.02, H * 0.79, { weight: 500, size: H * 0.045, family: SANS, color: '#f1e6cf' });
    pill(ctx, 'DEPARTURES · ARRIVALS', pad + W * 0.02 + H * 0.36, H * 0.89, H * 0.075, { bg: '#d9ad55', fg: '#120d08', spacing: 0.2 });
    bottle(W * 0.72, H * 0.55, H * 0.5, 0.9);
    bottle(W * 0.82, H * 0.6, H * 0.38, 0.7);
    bag(W * 0.91, H * 0.58, H * 0.42, 0.75);
  }
  vignette(ctx, W, H, 0.35);
  noise(ctx, W, H, 0.06);
}

const DRAW = [drawGujarat, drawAdani, drawBulgaria, drawDutyFree];

/** Renders design `index` into a new canvas of size w x h (pixels), laid out for that aspect. */
export function renderAd(index, w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  DRAW[index](ctx, w, h, h > w * 1.05);
  return c;
}

/** Loads the fonts used by the designs (system fonts; resolves even if some are missing). */
export async function loadAdFonts() {
  if (!document.fonts) return;
  const specs = ['700 40px Manrope', '700 40px Outfit', '600 40px "Playfair Display"', '700 40px "Space Grotesk"', '500 40px "Playfair Display"'];
  await Promise.all(specs.map((s) => document.fonts.load(s).catch(() => {})));
  await document.fonts.ready;
}
