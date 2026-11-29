#!/usr/bin/env node
/*
 * Offline smoke test for EMİR DRIVE.
 *
 * Runs the engine in Node with a stub DOM + a software WebGL2 context (see
 * tools/softgl.js), renders real PNG frames with a pure-JS rasteriser and
 * rasterises the 2D HUD canvas so the menu / gameplay screens can be reviewed
 * without a browser (the sandbox has no Chromium download access).
 *
 *   node tools/html5check.js --seconds 12 --out art/game
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const zlib = require('zlib');

const ROOT = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
function arg(name, def) {
  const i = args.indexOf('--' + name);
  return i >= 0 ? args[i + 1] : def;
}
const OUT = path.resolve(ROOT, arg('out', 'art/game'));
const SECONDS = parseFloat(arg('seconds', '10'));
const W = parseInt(arg('width', '960'), 10);
const H = parseInt(arg('height', '540'), 10);
const SHOT_EVERY = parseFloat(arg('shotEvery', '2'));

fs.mkdirSync(OUT, { recursive: true });

/* ------------------------------------------------------------------ PNG --- */
function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td), 0);
  return Buffer.concat([len, td, crc]);
}
function writePNG(file, w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    rgba.copy ? rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4)
      : Buffer.from(rgba.buffer, y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 6 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
  fs.writeFileSync(file, png);
}

/* -------------------------------------------------------------- canvas --- */
const { SoftGL, rasterise } = require('./softgl.js');

class StubCanvas {
  constructor(w, h) {
    this.width = w; this.height = h;
    this.style = {};
    this._gl = null;
    this._ctx = null;
    this._pixels = null;
    this.listeners = {};
  }
  getContext(type) {
    if (type === 'webgl2') {
      if (!this._gl) this._gl = new SoftGL(this);
      return this._gl;
    }
    if (type === '2d') {
      if (!this._ctx) this._ctx = make2D(this);
      return this._ctx;
    }
    return null;
  }
  getBoundingClientRect() { return { left: 0, top: 0, width: this.width, height: this.height }; }
  addEventListener(t, f) { (this.listeners[t] = this.listeners[t] || []).push(f); }
  removeEventListener() {}
  setPointerCapture() {}
  focus() {}
  toDataURL() { return ''; }
}

/* ------------------------------------------------------ software 2D ctx --- */
function make2D(canvas) {
  const state = {
    canvas,
    fillStyle: '#000',
    strokeStyle: '#fff',
    lineWidth: 1,
    globalAlpha: 1,
    font: '16px sans-serif',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    shadowBlur: 0,
    shadowColor: '#000',
    ops: [],
    saveStack: []
  };
  const api = {
    canvas,
    get fillStyle() { return state.fillStyle; },
    set fillStyle(v) { state.fillStyle = v; },
    get strokeStyle() { return state.strokeStyle; },
    set strokeStyle(v) { state.strokeStyle = v; },
    get lineWidth() { return state.lineWidth; },
    set lineWidth(v) { state.lineWidth = v; },
    get globalAlpha() { return state.globalAlpha; },
    set globalAlpha(v) { state.globalAlpha = v; },
    get font() { return state.font; },
    set font(v) { state.font = v; },
    get textAlign() { return state.textAlign; },
    set textAlign(v) { state.textAlign = v; },
    get textBaseline() { return state.textBaseline; },
    set textBaseline(v) { state.textBaseline = v; },
    get shadowBlur() { return state.shadowBlur; },
    set shadowBlur(v) { state.shadowBlur = v; },
    get shadowColor() { return state.shadowColor; },
    set shadowColor(v) { state.shadowColor = v; },
    clearRect(x, y, w, h) { state.ops.push(['clear', x, y, w, h]); },
    fillRect(x, y, w, h) { state.ops.push(['rect', x, y, w, h, state.fillStyle, state.globalAlpha]); },
    strokeRect(x, y, w, h) { state.ops.push(['srect', x, y, w, h, state.strokeStyle, state.lineWidth, state.globalAlpha]); },
    beginPath() { state.ops.push(['bp']); },
    closePath() { state.ops.push(['cp']); },
    moveTo(x, y) { state.ops.push(['m', x, y]); },
    lineTo(x, y) { state.ops.push(['l', x, y]); },
    arc(x, y, r, a0, a1) { state.ops.push(['arc', x, y, r, a0, a1]); },
    quadraticCurveTo(cx, cy, x, y) { state.ops.push(['q', cx, cy, x, y]); },
    fill() { state.ops.push(['fill', state.fillStyle, state.globalAlpha]); },
    stroke() { state.ops.push(['stroke', state.strokeStyle, state.lineWidth, state.globalAlpha]); },
    fillText(t, x, y) { state.ops.push(['text', String(t), x, y, state.fillStyle, state.font, state.textAlign, state.textBaseline, state.globalAlpha, state.shadowBlur, state.shadowColor]); },
    strokeText(t, x, y) { state.ops.push(['stext', String(t), x, y, state.strokeStyle, state.font, state.textAlign, state.textBaseline, state.globalAlpha, state.lineWidth]); },
    measureText(t) {
      const m = /(\d+(?:\.\d+)?)px/.exec(state.font);
      const size = m ? parseFloat(m[1]) : 16;
      return { width: String(t).length * size * 0.56 };
    },
    save() { state.saveStack.push(Object.assign({}, state)); },
    restore() { const s = state.saveStack.pop(); if (s) Object.assign(state, s); },
    translate(x, y) { state.ops.push(['tr', x, y]); },
    rotate(a) { state.ops.push(['rot', a]); },
    scale(x, y) { state.ops.push(['sc', x, y]); },
    createLinearGradient(x0, y0, x1, y1) {
      const stops = [];
      return { __grad: true, x0, y0, x1, y1, stops,
        addColorStop(o, c) { stops.push([o, c]); } };
    },
    createRadialGradient() {
      const stops = [];
      return { __grad: true, stops, addColorStop(o, c) { stops.push([o, c]); } };
    },
    setTransform() { state.ops.push(['ident']); }
  };
  api.__state = state;
  return api;
}

function rasterise2D(canvas) {
  const ctx = canvas._ctx;
  const w = canvas.width, h = canvas.height;
  const out = new Float32Array(w * h * 4);
  if (!ctx) return out;
  const ops = ctx.__state.ops;
  let tf = [1, 0, 0, 1, 0, 0];
  const stack = [];
  const apply = (x, y) => [tf[0] * x + tf[2] * y + tf[4], tf[1] * x + tf[3] * y + tf[5]];
  const blend = (px, py, col, alpha) => {
    const ix = Math.round(px), iy = Math.round(py);
    if (ix < 0 || iy < 0 || ix >= w || iy >= h) return;
    const o = (iy * w + ix) * 4;
    out[o] = out[o] * (1 - alpha) + col[0] * alpha;
    out[o + 1] = out[o + 1] * (1 - alpha) + col[1] * alpha;
    out[o + 2] = out[o + 2] * (1 - alpha) + col[2] * alpha;
    out[o + 3] = Math.min(1, out[o + 3] * (1 - alpha) + alpha);
  };
  let path = [];
  let cur = null;
  const parseCol = (c) => {
    if (c && c.__grad) {
      // approximate a gradient by its average colour *and average alpha*
      let r = 0, g = 0, b = 0, a = 0, n = 0;
      for (const [o, col] of c.stops) {
        const p = parseCol(col);
        r += p[0]; g += p[1]; b += p[2]; a += (p[3] === undefined ? 1 : p[3]); n++;
      }
      return n ? [r / n, g / n, b / n, a / n] : [0.1, 0.15, 0.2, 1];
    }
    if (typeof c !== 'string') return [1, 1, 1];
    if (c[0] === '#') {
      let hex = c.slice(1);
      if (hex.length === 3) hex = hex.split('').map((x) => x + x).join('');
      return [parseInt(hex.slice(0, 2), 16) / 255, parseInt(hex.slice(2, 4), 16) / 255, parseInt(hex.slice(4, 6), 16) / 255];
    }
    if (c.indexOf('transparent') === 0) return [0, 0, 0, 0];
    const m = /rgba?\(([^)]+)\)/.exec(c);
    if (m) {
      const p = m[1].split(',').map(Number);
      return [p[0] / 255, p[1] / 255, p[2] / 255, p[3] === undefined ? 1 : p[3]];
    }
    return [1, 1, 1, 1];
  };
  // the stub keeps every draw op of every frame; a real canvas is wiped by
  // clearRect each frame, so only replay the ops after the last full clear
  let start = 0;
  for (let i = ops.length - 1; i >= 0; i--) {
    const op = ops[i];
    if (op[0] === 'clear' && op[3] >= w && op[4] >= h) { start = i + 1; break; }
  }
  for (const op of ops.slice(start)) {
    switch (op[0]) {
      case 'clear': {
        for (let y = Math.max(0, op[2]); y < Math.min(h, op[2] + op[4]); y++) {
          for (let x = Math.max(0, op[1]); x < Math.min(w, op[1] + op[3]); x++) {
            const o = (y * w + x) * 4; out[o] = out[o + 1] = out[o + 2] = out[o + 3] = 0;
          }
        }
        break;
      }
      case 'rect': {
        const gs = op[5];
        const grad = gs && gs.__grad ? gs : null;
        const flat = grad ? null : parseCol(gs);
        const sample = (px, py) => {
          if (!grad) return flat;
          const dx = (grad.x1 - grad.x0) || 1e-6, dy = (grad.y1 - grad.y0) || 0;
          const len2 = dx * dx + dy * dy;
          let t = ((px - grad.x0) * dx + (py - grad.y0) * dy) / len2;
          t = Math.max(0, Math.min(1, t));
          const st = grad.stops;
          if (!st.length) return [0, 0, 0, 1];
          let a = st[0], b = st[st.length - 1];
          for (let i = 0; i < st.length - 1; i++) {
            if (t >= st[i][0] && t <= st[i + 1][0]) { a = st[i]; b = st[i + 1]; break; }
          }
          const span = (b[0] - a[0]) || 1e-6;
          const k = Math.max(0, Math.min(1, (t - a[0]) / span));
          const ca = parseCol(a[1]), cb = parseCol(b[1]);
          return [ca[0] + (cb[0] - ca[0]) * k, ca[1] + (cb[1] - ca[1]) * k,
            ca[2] + (cb[2] - ca[2]) * k,
            (ca[3] === undefined ? 1 : ca[3]) * (1 - k) + (cb[3] === undefined ? 1 : cb[3]) * k];
        };
        const y0 = Math.max(0, Math.min(op[2], op[2] + op[4])), y1 = Math.min(h, Math.max(op[2], op[2] + op[4]));
        const x0 = Math.max(0, Math.min(op[1], op[1] + op[3])), x1 = Math.min(w, Math.max(op[1], op[1] + op[3]));
        for (let y = y0; y < y1; y++) {
          for (let x = x0; x < x1; x++) {
            const o = (y * w + x) * 4;
            const col = sample(x, y);
            const a = op[6] * (col[3] === undefined ? 1 : col[3]);
            out[o] = out[o] * (1 - a) + col[0] * a;
            out[o + 1] = out[o + 1] * (1 - a) + col[1] * a;
            out[o + 2] = out[o + 2] * (1 - a) + col[2] * a;
            out[o + 3] = out[o + 3] * (1 - a) + a;
          }
        }
        break;
      }
      case 'srect': {
        const col = parseCol(op[5]), lw = Math.max(1, op[6] | 0);
        const [x, y, ww, hh] = [op[1], op[2], op[3], op[4]];
        for (let i = 0; i < lw; i++) {
          for (let xx = x; xx < x + ww; xx++) { blend(xx, y + i, col, op[7]); blend(xx, y + hh - i, col, op[7]); }
          for (let yy = y; yy < y + hh; yy++) { blend(x + i, yy, col, op[7]); blend(x + ww - i, yy, col, op[7]); }
        }
        break;
      }
      case 'bp': path = []; cur = null; break;
      case 'm': cur = apply(op[1], op[2]); path.push(cur); break;
      case 'l': if (!cur) { cur = apply(op[1], op[2]); path.push(cur); } else { cur = apply(op[1], op[2]); path.push(cur); } break;
      case 'arc': {
        const [cx, cy] = apply(op[1], op[2]);
        const r = op[3];
        for (let a = 0; a <= Math.PI * 2; a += 0.15) {
          path.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
        }
        break;
      }
      case 'q': {
        const [cx, cy] = apply(op[1], op[2]);
        const [ex, ey] = apply(op[3], op[4]);
        const sx = cur ? cur[0] : cx, sy = cur ? cur[1] : cy;
        for (let t = 0; t <= 1; t += 0.2) {
          path.push([(1 - t) * (1 - t) * sx + 2 * (1 - t) * t * cx + t * t * ex,
            (1 - t) * (1 - t) * sy + 2 * (1 - t) * t * cy + t * t * ey]);
        }
        cur = [ex, ey];
        break;
      }
      case 'fill': {
        const col = parseCol(op[1]), a = op[2];
        if (path.length < 3) break;
        let minY = 1e9, maxY = -1e9;
        for (const p of path) { minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]); }
        for (let y = Math.max(0, Math.floor(minY)); y <= Math.min(h - 1, Math.ceil(maxY)); y++) {
          const xs = [];
          for (let i = 0; i < path.length; i++) {
            const p = path[i], q = path[(i + 1) % path.length];
            if ((p[1] <= y && q[1] > y) || (q[1] <= y && p[1] > y)) {
              xs.push(p[0] + (y - p[1]) / (q[1] - p[1]) * (q[0] - p[0]));
            }
          }
          xs.sort((a2, b) => a2 - b);
          for (let i = 0; i < xs.length; i += 2) {
            for (let x = Math.max(0, Math.ceil(xs[i])); x < Math.min(w, Math.ceil(xs[i + 1])); x++) {
              const o = (y * w + x) * 4;
              out[o] = out[o] * (1 - a) + col[0] * a;
              out[o + 1] = out[o + 1] * (1 - a) + col[1] * a;
              out[o + 2] = out[o + 2] * (1 - a) + col[2] * a;
              out[o + 3] = out[o + 3] * (1 - a) + a;
            }
          }
        }
        break;
      }
      case 'stroke': {
        const col = parseCol(op[1]), lw = op[2] || 1, a = op[3];
        for (let i = 0; i < path.length - 1; i++) {
          const [x0, y0] = path[i], [x1, y1] = path[i + 1];
          const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0));
          for (let s = 0; s <= steps; s++) {
            const t = steps ? s / steps : 0;
            for (let dx = -lw / 2; dx <= lw / 2; dx += 1) {
              for (let dy = -lw / 2; dy <= lw / 2; dy += 1) {
                blend(x0 + (x1 - x0) * t + dx, y0 + (y1 - y0) * t + dy, col, a);
              }
            }
          }
        }
        break;
      }
      case 'tr': tf = [tf[0], tf[1], tf[2], tf[3], tf[4] + tf[0] * op[1] + tf[2] * op[2], tf[5] + tf[1] * op[1] + tf[3] * op[2]]; break;
      case 'ident': tf = [1, 0, 0, 1, 0, 0]; break;
      case 'text': case 'stext': {
        const isStroke = op[0] === 'stext';
        const [text, x, y, colorStr, font, align, baseline, alpha] = isStroke
          ? [op[1], op[2], op[3], op[4], op[5], op[6], op[7], op[8]] : [op[1], op[2], op[3], op[4], op[5], op[6], op[7], op[8]];
        const m = /(\d+(?:\.\d+)?)px/.exec(font || '16px');
        const size = m ? parseFloat(m[1]) : 16;
        const col = parseCol(colorStr);
        const cw = size * 0.56;
        let tw = text.length * cw;
        let ox = x;
        if (align === 'center') ox = x - tw / 2;
        else if (align === 'right' || align === 'end') ox = x - tw;
        let oy = y;
        if (baseline === 'middle') oy = y + size * 0.35;
        else if (baseline === 'top') oy = y + size;
        drawText(out, w, h, text, ox, oy, size, col, alpha, isStroke, op[9] || 1);
        break;
      }
      case 'save': stack.push(tf); break;
      case 'restore': tf = stack.pop() || [1, 0, 0, 1, 0, 0]; break;
      default: break;
    }
  }
  return out;
}

/* tiny 5x7 vector-ish font: enough to review layout */
const GLYPHS = {
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
  'A': ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  'B': ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  'C': ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  'D': ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  'E': ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  'F': ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  'G': ['01110', '10001', '10000', '10111', '10001', '10001', '01111'],
  'H': ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  'I': ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
  'J': ['00111', '00010', '00010', '00010', '00010', '10010', '01100'],
  'K': ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  'L': ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  'M': ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  'N': ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  'O': ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  'P': ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  'Q': ['01110', '10001', '10001', '10001', '10101', '10011', '01111'],
  'R': ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  'S': ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  'T': ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  'U': ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  'V': ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  'W': ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  'X': ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  'Y': ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  'Z': ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  '.': ['00000', '00000', '00000', '00000', '00000', '01100', '01100'],
  ',': ['00000', '00000', '00000', '00000', '00110', '00100', '01000'],
  ':': ['00000', '01100', '01100', '00000', '01100', '01100', '00000'],
  '/': ['00001', '00010', '00010', '00100', '01000', '01000', '10000'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  '+': ['00000', '00100', '00100', '11111', '00100', '00100', '00000'],
  '%': ['11001', '11010', '00100', '00100', '01000', '01011', '10011'],
  '!': ['00100', '00100', '00100', '00100', '00100', '00000', '00100'],
  '?': ['01110', '10001', '00001', '00110', '00100', '00000', '00100'],
  '×': ['00000', '10001', '01010', '00100', '01010', '10001', '00000'],
  '•': ['00000', '00000', '00100', '01110', '00100', '00000', '00000'],
  '›': ['01000', '00100', '00010', '00001', '00010', '00100', '01000'],
  '<': ['00001', '00010', '00100', '01000', '00100', '00010', '00001'],
  '>': ['10000', '01000', '00100', '00010', '00100', '01000', '10000'],
  '|': ['00100', '00100', '00100', '00100', '00100', '00100', '00100'],
  'İ': ['00100', '00000', '11111', '00100', '00100', '00100', '11111'],
  'Ş': ['01111', '10000', '01110', '00001', '11110', '00100', '01000'],
  'Ğ': ['01110', '00000', '01110', '10001', '10111', '10001', '01111'],
  'Ç': ['01110', '10001', '10000', '10000', '10001', '01110', '00100'],
  'Ö': ['01010', '00000', '01110', '10001', '10001', '10001', '01110'],
  'Ü': ['01010', '00000', '10001', '10001', '10001', '10001', '01110'],
  '°': ['01100', '10010', '01100', '00000', '00000', '00000', '00000']
};
function drawText(out, w, h, text, x, y, size, col, alpha, stroke, lw) {
  const px = Math.max(2, Math.round(size / 7));
  let cx = x;
  for (const raw of String(text).toUpperCase()) {
    const g = GLYPHS[raw] || GLYPHS['?'];
    for (let gy = 0; gy < 7; gy++) {
      for (let gx = 0; gx < 5; gx++) {
        if (g[gy][gx] !== '1') continue;
        for (let sy = 0; sy < px; sy++) {
          for (let sx = 0; sx < px; sx++) {
            const X = Math.round(cx + gx * px + sx), Y = Math.round(y - 7 * px + gy * px + sy);
            if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
            const o = (Y * w + X) * 4;
            const a = alpha;
            out[o] = out[o] * (1 - a) + col[0] * a;
            out[o + 1] = out[o + 1] * (1 - a) + col[1] * a;
            out[o + 2] = out[o + 2] * (1 - a) + col[2] * a;
            out[o + 3] = 1;
          }
        }
      }
    }
    cx += 6 * px;
  }
}

/* ------------------------------------------------------------- DOM stub --- */
const elements = {};
function makeEl(tag, id) {
  const el = {
    tagName: tag, id, style: {}, className: '', textContent: '', innerHTML: '',
    children: [], dataset: {}, width: 0, height: 0,
    classList: {
      _s: new Set(),
      add(...c) { c.forEach((x) => this._s.add(x)); },
      remove(...c) { c.forEach((x) => this._s.delete(x)); },
      contains(c) { return this._s.has(c); },
      toggle(c, f) { if (f === undefined) f = !this._s.has(c); f ? this._s.add(c) : this._s.delete(c); }
    },
    appendChild(c) { this.children.push(c); return c; },
    removeChild(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); },
    addEventListener(t, f) { (this._ev = this._ev || {})[t] = f; },
    removeEventListener() {},
    querySelector() { return makeEl('div', 'q'); },
    querySelectorAll() { return []; },
    getBoundingClientRect() { return { left: 0, top: 0, width: W, height: H }; },
    focus() {},
    setPointerCapture() {},
    getContext() { return null; }
  };
  if (id) elements[id] = el;
  el.style.setProperty = (k, v) => { el.style[k] = v; };
  return el;
}

const canvases = {};
const documentStub = {
  readyState: 'complete',
  title: '',
  documentElement: makeEl('html'),
  head: makeEl('head'),
  body: makeEl('body'),
  createElement(tag) {
    if (tag === 'canvas') {
      const c = new StubCanvas(W, H);
      return c;
    }
    return makeEl(tag);
  },
  getElementById(id) {
    if (id === 'gl' || id === 'hud') {
      if (!canvases[id]) canvases[id] = new StubCanvas(id === 'gl' ? W : W, id === 'gl' ? H : H);
      return canvases[id];
    }
    if (!elements[id]) elements[id] = makeEl('div', id);
    return elements[id];
  },
  querySelector(s) {
    if (s === 'canvas' || s === '#gl') return documentStub.getElementById('gl');
    return makeEl('div', 'q');
  },
  querySelectorAll() { return []; },
  addEventListener(t, f) { (documentStub._ev = documentStub._ev || {})[t] = f; },
  removeEventListener() {},
  exitFullscreen() {}
};

/* ------------------------------------------------------- fake WebAudio ---- */
class FakeParam {
  constructor(v) { this.value = v; }
  setValueAtTime(v) { this.value = v; return this; }
  exponentialRampToValueAtTime(v) { this.value = v; return this; }
  linearRampToValueAtTime(v) { this.value = v; return this; }
  setTargetAtTime(v) { this.value = v; return this; }
  cancelScheduledValues() { return this; }
}
class FakeNode {
  constructor() {
    this.gain = new FakeParam(1); this.frequency = new FakeParam(440);
    this.Q = new FakeParam(1); this.detune = new FakeParam(0);
    this.type = 'sine'; this.buffer = null; this.loop = false;
  }
  connect() { return this; }
  disconnect() { return this; }
  start() {} stop() {}
}
class FakeAudioContext {
  constructor() {
    this.sampleRate = 44100; this.currentTime = 0;
    this.state = 'running'; this.destination = new FakeNode();
  }
  createGain() { return new FakeNode(); }
  createBiquadFilter() { return new FakeNode(); }
  createOscillator() { return new FakeNode(); }
  createBufferSource() { return new FakeNode(); }
  createDynamicsCompressor() { return new FakeNode(); }
  createBuffer(ch, len) { return { getChannelData: () => new Float32Array(len) }; }
  resume() { return Promise.resolve(); }
  suspend() { return Promise.resolve(); }
}

const windowStub = {
  innerWidth: W,
  innerHeight: H,
  devicePixelRatio: 1,
  document: documentStub,
  location: { href: 'file:///android_asset/game/index.html', search: '', protocol: 'file:' },
  navigator: { userAgent: 'node-check', maxTouchPoints: 0, vibrate() { return true; } },
  addEventListener(t, f) { (windowStub._ev = windowStub._ev || {})[t] = f; },
  removeEventListener() {},
  requestAnimationFrame: null,
  cancelAnimationFrame: null,
  performance: { now: () => Number(process.hrtime.bigint() / 1000n) / 1000 },
  setTimeout, clearTimeout, setInterval, clearInterval,
  localStorage: {
    _d: {},
    getItem(k) { return this._d[k] === undefined ? null : this._d[k]; },
    setItem(k, v) { this._d[k] = String(v); },
    removeItem(k) { delete this._d[k]; }
  },
  console,
  Math, Date, JSON, Object, Array, Float32Array, Uint16Array, Uint32Array, Int32Array, Uint8Array, Int16Array, Int8Array, DataView, ArrayBuffer, Promise, Error, TextDecoder, isNaN, parseInt, parseFloat, Number, String, Boolean, Map, Set, Symbol,
  alert() {}, fullscreenElement: null,
  AudioContext: FakeAudioContext, webkitAudioContext: FakeAudioContext
};
windowStub.window = windowStub;
windowStub.self = windowStub;
windowStub.globalThis = windowStub;
windowStub.requestAnimationFrame = (cb) => setTimeout(() => cb(windowStub.performance.now()), 8);
windowStub.cancelAnimationFrame = (id) => clearTimeout(id);
windowStub.document.documentElement.requestFullscreen = () => Promise.resolve();
windowStub.document.exitFullscreen = () => Promise.resolve();

/* --------------------------------------------------------- fake fetch ----- */
const fileCache = {};
function readAsset(rel) {
  const candidates = [
    path.resolve(ROOT, rel),
    path.resolve(ROOT, 'game', rel.replace(/^\.\//, '')),
    path.resolve(ROOT, 'dist', rel.replace(/^\.\//, '')),
    path.resolve(ROOT, rel.replace(/^.*game\//, 'game/')),
    path.resolve(ROOT, rel.replace(/^.*dist\//, 'dist/'))
  ];
  for (const c of candidates) {
    if (fs.existsSync(c) && fs.statSync(c).isFile()) return fs.readFileSync(c);
  }
  throw new Error('missing asset: ' + rel);
}
windowStub.fetch = (url) => {
  const rel = String(url).replace(/^file:\/\/[^/]*/, '').replace(/^\//, '');
  try {
    const b = readAsset(rel);
    const ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
    return Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(ab), text: () => Promise.resolve(b.toString('utf8')) });
  } catch (e) {
    return Promise.reject(e);
  }
};
windowStub.XMLHttpRequest = function () {
  this.open = (m, url) => { this.url = url; };
  this.send = () => {
    try {
      const b = readAsset(String(this.url).replace(/^file:\/\/[^/]*/, '').replace(/^\//, ''));
      this.status = 200;
      this.response = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
      this.responseText = b.toString('utf8');
      this.onload && this.onload();
    } catch (e) { this.status = 404; this.onerror && this.onerror(e); }
  };
  this.setRequestHeader = () => {};
  this.getResponseHeader = () => 'arraybuffer';
  this.responseType = 'arraybuffer';
};

/* --------------------------------------------------------- run the game --- */
const files = [
  'game/js/core/math.js',
  'game/js/core/gltf.js',
  'game/js/core/renderer.js',
  'game/js/core/audio.js',
  'game/js/game/meshgen.js',
  'game/js/game/world.js',
  'game/js/game/car.js',
  'game/js/game/traffic.js',
  'game/js/game/fx.js',
  'game/js/game/hud.js',
  'game/js/game/game.js',
  'game/js/main.js'
];

const ctx = vm.createContext(windowStub);
for (const f of files) {
  const code = fs.readFileSync(path.resolve(ROOT, f), 'utf8');
  try {
    vm.runInContext(code, ctx, { filename: f });
  } catch (e) {
    console.error('LOAD FAIL', f, e.stack);
    process.exit(1);
  }
}
// expose inner state
const G = ctx.G;
G.headless = true;
if (process.env.NOBLOOM) G.debugBloom = 0;
if (process.env.ONLY) G.only = process.env.ONLY;
if (process.env.NOFAR) G.noFar = true;
if (process.env.EXPOSURE) G.debugExposure = parseFloat(process.env.EXPOSURE);
G.__debug = { elements, canvases, document: documentStub, window: windowStub };
if (G.boot) {
  G.boot();
} else {
  console.error('no boot()');
  process.exit(1);
}
async function waitReady(timeoutMs) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const g = G.instance;
    if (g && g.loaded) return true;
    await new Promise((r) => setTimeout(r, 50));
  }
  return false;
}

const readyPromise = waitReady(60000);
const shotTimes = [];
for (let t = 0; t <= SECONDS + 0.001; t += SHOT_EVERY) shotTimes.push(t);

let frame = 0;
const ACTIONS = (arg('act', '') || '').split(',').filter(Boolean).map((a) => {
  const parts = a.split(':');
  const t = parseFloat(parts[0]);
  if (parts[1] === 'press') {
    const [k, v] = (parts[2] || '').split('=');
    return { t, press: k, value: v !== '0' };
  }
  return { t, id: parts[1] || 'menuStart' };
});
const SHOT_NAMES = (arg('names', '') || '').split(',').filter(Boolean);
const dt = 1 / 60;
function step(seconds) {
  const frames = Math.round(seconds / dt);
  for (let i = 0; i < frames; i++) {
    G.Test.advance(dt);      // physics/HUD state only - cheap
    frame++;
  }
}
function capture(name) {
  const gl = canvases.gl._gl;
  let img;
  if (process.env.SCENEONLY) {
    const t = gl.__lastScene;
    img = t ? t.data : rasterise(gl);
  } else {
    img = rasterise(gl);
  }
  const hud = process.env.NOHUD ? new Float32Array(W * H * 4) : rasterise2D(canvases.hud);
  // composite HUD over the 3D frame
  for (let i = 0; i < img.length; i += 4) {
    const a = hud[i + 3];
    if (a > 0.001) {
      img[i] = img[i] * (1 - a) + hud[i] * a;
      img[i + 1] = img[i + 1] * (1 - a) + hud[i + 1] * a;
      img[i + 2] = img[i + 2] * (1 - a) + hud[i + 2] * a;
    }
    img[i + 3] = 1;
  }
  const buf = Buffer.alloc(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    buf[i * 4] = Math.max(0, Math.min(255, Math.round(Math.pow(Math.max(0, img[i * 4]), 1) * 255)));
    buf[i * 4 + 1] = Math.min(255, Math.round(img[i * 4 + 1] * 255));
    buf[i * 4 + 2] = Math.min(255, Math.round(img[i * 4 + 2] * 255));
    buf[i * 4 + 3] = 255;
  }
  const file = path.join(OUT, name + '.png');
  writePNG(file, W, H, buf);
  return file;
}

const report = [];
let last = 0;
readyPromise.then((ok) => {
if (!ok) { console.error('game did not finish loading'); process.exit(3); }
if (process.env.DEBUG) {
  const g = G.instance;
  const info = { meshes: {}, cam: g.camera.pos, state: g.state };
  for (const k of Object.keys(g.meshes)) info.meshes[k] = g.meshes[k] ? g.meshes[k].count : 0;
  console.error('MESHES', JSON.stringify(info));
}
for (const t of shotTimes) {
  for (const a of ACTIONS) if (!a.done && t >= a.t) {
    a.done = true;
    if (a.press) G.Test.press(a.press, a.value); else G.Test.act(a.id);
  }
  step(Math.max(0, t - last));
  last = t;
  G.Test.renderOnce();
  if (process.env.DEBUG) {
    const glx = canvases.gl._gl;
    const d = glx.defaultFb.color.data;
    let r = 0, g2 = 0, b = 0;
    for (let i = 0; i < d.length; i += 4) { r += d[i]; g2 += d[i + 1]; b += d[i + 2]; }
    const n = d.length / 4;
    console.error('FRAME avg', (r / n).toFixed(3), (g2 / n).toFixed(3), (b / n).toFixed(3),
      'draws', G.instance.renderer.stats.draws, 'eye', JSON.stringify(G.instance.camera.eye));
    console.error('DBG2', glx.__dbg2, 'keys', [...(glx.state.program||{}).uniforms ? [...glx.state.program.uniforms.keys()] : []]);
    console.error('SOFT', JSON.stringify(glx.__st), 'dbg', glx.__dbg, 'kind', glx.state.program && glx.state.program.kind, 'vao', !!glx.state.vao);
  }
  const st = G.Test.state();
  const shotName = SHOT_NAMES[shotTimes.indexOf(t)] || ('t' + String(Math.round(t * 10)).padStart(3, '0'));
  const f = capture(shotName);
  report.push({ t, state: st.screen, speed: Math.round((st.speed || 0) * 3.6), score: Math.round(st.score || 0), hp: st.hp, particles: st.particles, smoke: st.smoke, draws: st.draws, tris: st.tris, car: st.car, file: path.basename(f) });
}
console.log(JSON.stringify({ frames: frame, shots: report }, null, 1));

const gl = canvases.gl._gl;
const errs = (gl && gl.__errors) || [];
if (errs.length) {
  console.error('GL errors:', errs.slice(0, 5));
  process.exit(2);
}
console.log('OK frames=' + frame);
});
