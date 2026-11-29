/*
 * softgl.js - a small software WebGL2 implementation.
 *
 * It covers exactly the API surface EMİR DRIVE uses (VAOs, buffers, FBOs,
 * RGBA16F textures, uniform upload, drawArrays) and rasterises triangles with
 * a depth buffer. Instead of compiling GLSL it reproduces the renderer's
 * shaders in JavaScript, so the offline check renders the same look as the
 * device build. Only used by tools/html5check.js - never shipped in the APK.
 */
'use strict';

const W = (o) => o;
let nextId = 1;

class Texture {
  constructor(w, h) { this.id = nextId++; this.w = w; this.h = h; this.data = new Float32Array(w * h * 4); }
}
class Framebuffer {
  constructor() { this.id = nextId++; this.color = null; this.depth = null; }
}

class SoftGL {
  constructor(canvas) {
    this.canvas = canvas;
    this.__errors = [];
    this.textures = new Map();
    this.framebuffers = new Map();
    this.programs = new Map();
    this.shaders = new Map();
    this.buffers = new Map();
    this.vaos = new Map();
    this.renderbuffers = new Map();
    this.state = {
      framebuffer: null, program: null, vao: null, buffer: null,
      depthTest: true, blend: false, cull: true, depthMask: true,
      activeTexture: 0, units: {}, viewport: [0, 0, canvas.width, canvas.height],
      clearColor: [0, 0, 0, 1]
    };
    this.defaultFb = new Framebuffer();
    this.defaultFb.color = new Texture(canvas.width, canvas.height);
    this.defaultFb.depth = new Float32Array(canvas.width * canvas.height);
    this.state.framebuffer = this.defaultFb;
    this.errorCode = 0;
    // constants
    const C = {
      DEPTH_TEST: 2929, BLEND: 3042, CULL_FACE: 2884, LEQUAL: 515, BACK: 1029,
      COLOR_BUFFER_BIT: 16384, DEPTH_BUFFER_BIT: 256,
      ARRAY_BUFFER: 34962, STATIC_DRAW: 35044, FLOAT: 5126,
      TEXTURE_2D: 3553, TEXTURE0: 33984, TEXTURE1: 33985, TEXTURE2: 33986, TEXTURE3: 33987, RGBA: 6408, HALF_FLOAT: 5131,
      RGBA16F: 34842, LINEAR: 9729, CLAMP_TO_EDGE: 33071,
      TEXTURE_MIN_FILTER: 10241, TEXTURE_MAG_FILTER: 10240, TEXTURE_WRAP_S: 10242, TEXTURE_WRAP_T: 10243,
      FRAMEBUFFER: 36160, COLOR_ATTACHMENT0: 36064, DEPTH_ATTACHMENT: 36096,
      RENDERBUFFER: 36161, DEPTH_COMPONENT24: 33190,
      VERTEX_SHADER: 35633, FRAGMENT_SHADER: 35632, COMPILE_STATUS: 35713, LINK_STATUS: 35714,
      ACTIVE_UNIFORMS: 35718, SRC_ALPHA: 770, ONE_MINUS_SRC_ALPHA: 771, TRIANGLES: 4
    };
    Object.assign(this, C);
  }

  /* ---------------------------------------------------------- resources -- */
  createShader(type) { const s = { id: nextId++, type, src: '' }; this.shaders.set(s.id, s); return s; }
  shaderSource(s, src) { s.src = src; }
  compileShader(s) { s.ok = !/error/i.test(s.src); }
  getShaderParameter(s, p) { return p === this.COMPILE_STATUS ? true : 0; }
  getShaderInfoLog() { return ''; }
  createProgram() { const p = { id: nextId++, shaders: [], uniforms: new Map(), locs: new Map() }; this.programs.set(p.id, p); return p; }
  attachShader(p, s) { p.shaders.push(s); }
  linkProgram(p) {
    const fs = p.shaders.filter((s) => s.type === this.FRAGMENT_SHADER)[0];
    const vs = p.shaders.filter((s) => s.type === this.VERTEX_SHADER)[0];
    p.fsSrc = fs ? fs.src : '';
    p.vsSrc = vs ? vs.src : '';
    if (/uCamPos/.test(p.fsSrc)) p.kind = 'scene';
    else if (/uThreshold/.test(p.fsSrc)) p.kind = 'bright';
    else if (/uDir/.test(p.fsSrc)) p.kind = 'blur';
    else if (/uScene/.test(p.fsSrc)) p.kind = 'composite';
    else p.kind = 'other';
    const names = [...(p.fsSrc + '\n' + p.vsSrc).matchAll(/uniform\s+\w+\s+(\w+)/g)].map((m) => m[1]);
    for (const n of names) p.uniforms.set(n, null);
  }
  getProgramParameter(p, k) { return k === this.LINK_STATUS ? true : p.uniforms.size; }
  getProgramInfoLog() { return ''; }
  getActiveUniform(p, i) {
    const keys = [...p.uniforms.keys()];
    return { name: keys[i] || 'u' + i, size: 1 };
  }
  getUniformLocation(p, name) { p.locs.set(name, name); return name; }
  useProgram(p) { this.state.program = p; if (false) console.error('USEPROG', p.kind, p.uniforms.size, p.vsSrc.length); }

  createBuffer() { const b = { id: nextId++, data: null }; this.buffers.set(b.id, b); return b; }
  bindBuffer(t, b) { this.state.buffer = b; }
  bufferData(t, data, usage) { if (this.state.buffer) this.state.buffer.data = data; }
  createVertexArray() { const v = { id: nextId++, attribs: {} }; this.vaos.set(v.id, v); return v; }
  bindVertexArray(v) { this.state.vao = v; }
  enableVertexAttribArray(loc) { if (this.state.vao) this.state.vao.attribs[loc] = { buffer: this.state.buffer, size: 3, stride: 0, offset: 0 }; }
  vertexAttribPointer(loc, size, type, norm, stride, offset) {
    if (this.state.vao) this.state.vao.attribs[loc] = { buffer: this.state.buffer, size, stride, offset };
  }

  createTexture() { const t = { id: nextId++, w: 1, h: 1, data: new Float32Array(4) }; this.textures.set(t.id, t); return t; }
  bindTexture(target, t) { this.state.units[this.state.activeTexture] = t; }
  activeTexture(u) { this.state.activeTexture = u - this.TEXTURE0; }
  texParameteri() {}
  texImage2D(target, level, internal, w, h, border, fmt, type, data) {
    const t = this.state.units[this.state.activeTexture];
    if (!t) return;
    t.w = w; t.h = h;
    t.data = data ? new Float32Array(data) : new Float32Array(w * h * 4);
  }
  createFramebuffer() { const f = new Framebuffer(); this.framebuffers.set(f.id, f); return f; }
  bindFramebuffer(target, f) { this.state.framebuffer = f || this.defaultFb; }
  framebufferTexture2D(target, attachment, texTarget, t, level) { this.state.framebuffer.color = t; }
  createRenderbuffer() { const r = { id: nextId++, data: null, w: 0, h: 0 }; this.renderbuffers.set(r.id, r); return r; }
  bindRenderbuffer(t, r) { this.state.renderbuffer = r; }
  renderbufferStorage(t, fmt, w, h) { const r = this.state.renderbuffer; if (r) { r.w = w; r.h = h; r.data = new Float32Array(w * h); } }
  framebufferRenderbuffer(target, attach, t, r) { this.state.framebuffer.depth = r ? r.data : null; }
  deleteFramebuffer(f) { this.framebuffers.delete(f.id); }
  deleteTexture(t) { this.textures.delete(t.id); }
  deleteRenderbuffer(r) { this.renderbuffers.delete(r.id); }

  viewport(x, y, w, h) { this.state.viewport = [x, y, w, h]; }
  clearColor(r, g, b, a) { this.state.clearColor = [r, g, b, a]; }
  enable(cap) { if (cap === this.DEPTH_TEST) this.state.depthTest = true; if (cap === this.BLEND) this.state.blend = true; if (cap === this.CULL_FACE) this.state.cull = true; }
  disable(cap) { if (cap === this.DEPTH_TEST) this.state.depthTest = false; if (cap === this.BLEND) this.state.blend = false; if (cap === this.CULL_FACE) this.state.cull = false; }
  depthFunc() {}
  cullFace() {}
  blendFunc() {}
  depthMask(m) { this.state.depthMask = m; }
  getParameter(p) { return 4096; }

  clear(mask) {
    const fb = this.state.framebuffer;
    const c = this.state.clearColor;
    if (mask & this.COLOR_BUFFER_BIT) {
      const d = fb.color.data;
      for (let i = 0; i < d.length; i += 4) { d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = c[3]; }
    }
    if ((mask & this.DEPTH_BUFFER_BIT) && fb.depth) fb.depth.fill(1);
  }

  /* ------------------------------------------------------------ uniforms -- */
  uniform1f(loc, v) { if (loc) this.state.program.uniforms.set(loc, v); }
  uniform1i(loc, v) { if (loc) this.state.program.uniforms.set(loc, v); }
  uniform2f(loc, a, b) { if (loc) this.state.program.uniforms.set(loc, [a, b]); }
  uniform3fv(loc, v) { if (loc) this.state.program.uniforms.set(loc, [v[0], v[1], v[2]]); }
  uniform2fv(loc, v) { if (loc) this.state.program.uniforms.set(loc, v); }
  uniform4fv(loc, v) { if (loc) this.state.program.uniforms.set(loc, v); }
  uniformMatrix4fv(loc, t, m) {
    if (!loc) return;
    this.state.program.uniforms.set(loc, new Float32Array(m));
  }

  /* -------------------------------------------------------------- draws -- */
  drawArrays(mode, first, count) {
    const p = this.state.program;
    if (!p) return;
    if (p.kind === 'scene') this._drawScene(first, count);
    else if (p.kind === 'bright') this._passBright();
    else if (p.kind === 'blur') this._passBlur();
    else if (p.kind === 'composite') this._passComposite();
  }

  _dbgWhy(v, m) { return 'verts=' + (v ? v.length : 'null') + ' mvp=' + (m ? 'yes' : 'no'); }

  _vertices() {
    const vao = this.state.vao;
    if (!vao) return null;
    const a0 = vao.attribs[0];
    if (!a0 || !a0.buffer) return null;
    const data = a0.buffer.data;
    const stride = (a0.stride || 60) / 4;
    const n = data.length / stride | 0;
    const out = new Float32Array(n * 15);
    for (let i = 0; i < n; i++) {
      out[i * 15] = data[i * stride];
      out[i * 15 + 1] = data[i * stride + 1];
      out[i * 15 + 2] = data[i * stride + 2];
      const a1 = vao.attribs[1], a2 = vao.attribs[2], a3 = vao.attribs[3], a4 = vao.attribs[4];
      if (a1) { out[i * 15 + 3] = data[i * stride + a1.offset / 4]; out[i * 15 + 4] = data[i * stride + a1.offset / 4 + 1]; out[i * 15 + 5] = data[i * stride + a1.offset / 4 + 2]; }
      if (a2) { for (let k = 0; k < 4; k++) out[i * 15 + 6 + k] = data[i * stride + a2.offset / 4 + k]; }
      if (a3) { for (let k = 0; k < 3; k++) out[i * 15 + 10 + k] = data[i * stride + a3.offset / 4 + k]; }
      if (a4) { for (let k = 0; k < 2; k++) out[i * 15 + 13 + k] = data[i * stride + a4.offset / 4 + k]; }
    }
    return out;
  }

  _drawScene(first, count) {
    const fb = this.state.framebuffer;
    const cam = this.state.program.uniforms;
    const mvp = cam.get('uViewProj');
    const model = cam.get('uModel');
    const offset = cam.get('uOffset') || [0, 0, 0];
    const verts = this._vertices();
    if (!verts || !mvp) { this.__dbg = this.__dbg || this._dbgWhy(verts, mvp); return; }
    this.__dbg = this.__dbg || (verts ? 'ok:' + (verts.length / 15) : 'novs');
    const n = Math.min(count, verts.length / 15);
    const [vx, vy, vw, vh] = this.state.viewport;
    const color = fb.color.data;
    const depth = fb.depth || new Float32Array(fb.color.w * fb.color.h).fill(1);
    fb.depth = depth;
    const U = (k, d) => { const v = cam.get(k); return v === null || v === undefined ? d : v; };
    const camPos = U('uCamPos', [0, 0, 0]);
    const sunDir = U('uSunDir', [0, 1, 0]);
    const sunColor = U('uSunColor', [1, 1, 1]);
    const skyColor = U('uSkyColor', [0.1, 0.1, 0.2]);
    const groundColor = U('uGroundColor', [0.02, 0.02, 0.02]);
    const neonA = U('uNeonA', [0, 0, 0]);
    const neonB = U('uNeonB', [0, 0, 0]);
    const fogD = U('uFogDensity', 0.01);
    const time = U('uTime', 0);
    const headlight = U('uHeadlight', 0);
    const carPos = U('uCarPos', [0, 0, 0]);
    const carDir = U('uCarDir', [1, 0, 0]);
    const blend = this.state.blend;
    const meshAlpha = U('uAlpha', 1);

    const project = (x, y, z) => {
      const cx = mvp[0] * x + mvp[4] * y + mvp[8] * z + mvp[12];
      const cy = mvp[1] * x + mvp[5] * y + mvp[9] * z + mvp[13];
      const cz = mvp[2] * x + mvp[6] * y + mvp[10] * z + mvp[14];
      const cw = mvp[3] * x + mvp[7] * y + mvp[11] * z + mvp[15];
      return [cx, cy, cz, cw];
    };

    this.__st = this.__st || { tris: 0, drawn: 0, px: 0, behind: 0, culled: 0 };
    const hasModel = model && (model[0] !== 1 || model[5] !== 1 || model[10] !== 1 || model[12] || model[13] || model[14]);
    /* rasterise one screen-space triangle (already near-clipped) */
    const emitTri = (ta, tb, tc) => {
      const t = [ta, tb, tc];
      const scr = t.map((v) => {
        const w = v.clip[3];
        return [
          vx + (v.clip[0] / w * 0.5 + 0.5) * vw,
          vy + (1 - (v.clip[1] / w * 0.5 + 0.5)) * vh,
          v.clip[2] / w,
          1 / w
        ];
      });
      const a = scr[0], b = scr[1], c = scr[2];
      const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      if (process.env.TRIDBG) { const ar = Math.abs(area); if (ar > 20000 && (this.__big = (this.__big || 0) + 1) <= 3) console.error('BIG', ar.toFixed(0), JSON.stringify(t.map(q => q.pos.map(n => +n.toFixed(2))))); }
      if (!(Math.abs(area) >= 1e-9)) return;
      if (this.state.cull && area < 0) { this.__st.culled++; return; }
      const minX = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0])));
      const maxX = Math.min(vw - 1, Math.ceil(Math.max(a[0], b[0], c[0])));
      const minY = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1])));
      const maxY = Math.min(vh - 1, Math.ceil(Math.max(a[1], b[1], c[1])));
      if (maxX < minX || maxY < minY) return;
      const inv = 1 / area;
      for (let py = minY; py <= maxY; py++) {
        for (let px = minX; px <= maxX; px++) {
          const cx = px + 0.5, cy = py + 0.5;
          const w0 = ((b[0] - cx) * (c[1] - cy) - (b[1] - cy) * (c[0] - cx)) * inv;
          const w1 = ((c[0] - cx) * (a[1] - cy) - (c[1] - cy) * (a[0] - cx)) * inv;
          const w2 = 1 - w0 - w1;
          if (w0 < -0.001 || w1 < -0.001 || w2 < -0.001) continue;
          const z = w0 * a[2] + w1 * b[2] + w2 * c[2];
          const dOff = py * vw + px;
          if (this.state.depthTest && z > depth[dOff] + 1e-7) continue;
          // perspective-correct interpolation
          const iw = w0 * a[3] + w1 * b[3] + w2 * c[3];
          const l0 = w0 * a[3] / iw, l1 = w1 * b[3] / iw, l2 = w2 * c[3] / iw;
          const P = [
            t[0].pos[0] * l0 + t[1].pos[0] * l1 + t[2].pos[0] * l2,
            t[0].pos[1] * l0 + t[1].pos[1] * l1 + t[2].pos[1] * l2,
            t[0].pos[2] * l0 + t[1].pos[2] * l1 + t[2].pos[2] * l2
          ];
          const N = [
            t[0].nrm[0] * l0 + t[1].nrm[0] * l1 + t[2].nrm[0] * l2,
            t[0].nrm[1] * l0 + t[1].nrm[1] * l1 + t[2].nrm[1] * l2,
            t[0].nrm[2] * l0 + t[1].nrm[2] * l1 + t[2].nrm[2] * l2
          ];
          let nl = Math.hypot(N[0], N[1], N[2]) || 1;
          N[0] /= nl; N[1] /= nl; N[2] /= nl;
          // double-sided shading: face the normal towards the camera
          const toCam = [camPos[0] - P[0], camPos[1] - P[1], camPos[2] - P[2]];
          if (N[0] * toCam[0] + N[1] * toCam[1] + N[2] * toCam[2] < 0) {
            N[0] = -N[0]; N[1] = -N[1]; N[2] = -N[2];
          }
          const col = [
            t[0].col[0] * l0 + t[1].col[0] * l1 + t[2].col[0] * l2,
            t[0].col[1] * l0 + t[1].col[1] * l1 + t[2].col[1] * l2,
            t[0].col[2] * l0 + t[1].col[2] * l1 + t[2].col[2] * l2,
            t[0].col[3] * l0 + t[1].col[3] * l1 + t[2].col[3] * l2
          ];
          const emi = [
            t[0].emi[0] * l0 + t[1].emi[0] * l1 + t[2].emi[0] * l2,
            t[0].emi[1] * l0 + t[1].emi[1] * l1 + t[2].emi[1] * l2,
            t[0].emi[2] * l0 + t[1].emi[2] * l1 + t[2].emi[2] * l2
          ];
          const metal = t[0].pr[0] * l0 + t[1].pr[0] * l1 + t[2].pr[0] * l2;
          const rough = Math.max(0.04, t[0].pr[1] * l0 + t[1].pr[1] * l1 + t[2].pr[1] * l2);
          const shaded = shadeScene({ P, N, col, emi, metal, rough, camPos, sunDir, sunColor, skyColor, groundColor, neonA, neonB, fogD, time, headlight, carPos, carDir });
          const o = dOff * 4;
          if (blend) {
            const a4 = Math.max(0, Math.min(1, col[3] * meshAlpha));
            color[o] = color[o] * (1 - a4) + shaded[0] * a4;
            color[o + 1] = color[o + 1] * (1 - a4) + shaded[1] * a4;
            color[o + 2] = color[o + 2] * (1 - a4) + shaded[2] * a4;
            color[o + 3] = 1;
          } else {
            color[o] = shaded[0];
            color[o + 1] = shaded[1];
            color[o + 2] = shaded[2];
            color[o + 3] = 1;
          }
          this.__st.px++;
          if (this.state.depthMask) depth[dOff] = z;
        }
      }
    };

    for (let i = 0; i + 2 < n; i += 3) {
      const base = i * 15;
      const tri = [];
      for (let k = 0; k < 3; k++) {
        const o = base + k * 15;
        let X = verts[o] + offset[0], Y = verts[o + 1] + offset[1], Z = verts[o + 2] + offset[2];
        let NX = verts[o + 3], NY = verts[o + 4], NZ = verts[o + 5];
        if (hasModel) {
          const wx = model[0] * X + model[4] * Y + model[8] * Z + model[12];
          const wy = model[1] * X + model[5] * Y + model[9] * Z + model[13];
          const wz = model[2] * X + model[6] * Y + model[10] * Z + model[14];
          X = wx; Y = wy; Z = wz;
          const nx = model[0] * NX + model[4] * NY + model[8] * NZ;
          const ny = model[1] * NX + model[5] * NY + model[9] * NZ;
          const nz = model[2] * NX + model[6] * NY + model[10] * NZ;
          NX = nx; NY = ny; NZ = nz;
        }
        const p = project(X, Y, Z);
        tri.push({
          clip: p,
          pos: [X, Y, Z],
          nrm: [NX, NY, NZ],
          col: [verts[o + 6], verts[o + 7], verts[o + 8], verts[o + 9]],
          emi: [verts[o + 10], verts[o + 11], verts[o + 12]],
          pr: [verts[o + 13], verts[o + 14]]
        });
      }
      this.__st.tris++;
      // near-plane clipping (w > EPS) like the real pipeline: a road quad that
      // runs behind the camera must still be drawn up to the cut, not dropped
      let poly = tri;
      if (tri.some((v) => v.clip[3] <= NEAR_W)) {
        if (tri.every((v) => v.clip[3] <= NEAR_W)) { this.__st.behind++; continue; }
        poly = clipNear(tri, NEAR_W);
        if (poly.length < 3) { this.__st.behind++; continue; }
        for (let t = 1; t + 1 < poly.length; t++) emitTri(poly[0], poly[t], poly[t + 1]);
        continue;
      }
      emitTri(tri[0], tri[1], tri[2]);
    }
  }

  _passBright() {
    this.__lastScene = this.state.units[0];
    const src = this.state.units[0] || { data: new Float32Array(4), w: 1, h: 1 };
    const fb = this.state.framebuffer;
    const thr = this.state.program.uniforms.get('uThreshold') || 0.8;
    const d = fb.color.data, s = src.data;
    for (let i = 0; i < d.length; i += 4) {
      const l = 0.2126 * s[i] + 0.7152 * s[i + 1] + 0.0722 * s[i + 2];
      const k = smoothstep(thr, thr + 0.8, l);
      d[i] = s[i] * k; d[i + 1] = s[i + 1] * k; d[i + 2] = s[i + 2] * k; d[i + 3] = 1;
    }
  }

  _passBlur() {
    const src = this.state.units[0];
    const fb = this.state.framebuffer;
    const dir = this.state.program.uniforms.get('uDir') || [0, 0];
    const w = src.w, h = src.h;
    const weights = [0.227027, 0.194594, 0.121621, 0.054054, 0.016216];
    const d = fb.color.data, s = src.data;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let r = 0, g = 0, b = 0;
        for (let k = 0; k < 5; k++) {
          const ox = Math.round(dir[0] * k * 1.35 * w), oy = Math.round(dir[1] * k * 1.35 * h);
          for (const sgn of (k === 0 ? [1] : [1, -1])) {
            const xx = Math.min(w - 1, Math.max(0, x + ox * sgn));
            const yy = Math.min(h - 1, Math.max(0, y + oy * sgn));
            const o = (yy * w + xx) * 4;
            const wt = weights[k] / (k === 0 ? 1 : 1);
            r += s[o] * wt; g += s[o + 1] * wt; b += s[o + 2] * wt;
          }
        }
        const o = (y * w + x) * 4;
        d[o] = r; d[o + 1] = g; d[o + 2] = b; d[o + 3] = 1;
      }
    }
  }

  _passComposite() {
    const scene = this.state.units[0];
    const bloom = this.state.units[1];
    const fb = this.state.framebuffer;
    const u = this.state.program.uniforms;
    const strength = u.get('uBloomStrength') || 0.8;
    const exposure = u.get('uExposure') || 1;
    const time = u.get('uTime') || 0;
    const damage = u.get('uDamage') || 0;
    const speedBlur = u.get('uSpeedBlur') || 0;
    const flash = u.get('uFlash') || 0;
    const w = fb.color.w, h = fb.color.h;
    const out = fb.color.data;
    const sw = scene.w, sh = scene.h;
    const sd = scene.data;
    const bl = bloom || { data: new Float32Array(4), w: 1, h: 1 };
    const bd = bl.data, bw = bl.w, bh = bl.h;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const u0 = x / w, v0 = 1 - y / h;
        let r = 0, g = 0, b = 0;
        const dx = u0 - 0.5, dy = v0 - 0.5;
        const rad = Math.hypot(dx, dy);
        const strengthBlur = speedBlur * 0.045 * smoothstep(0.15, 0.75, rad);
        for (let s = 0; s < 5; s++) {
          const t = s / 5;
          const uu = u0 - dx * strengthBlur * t;
          const vv = v0 - dy * strengthBlur * t;
          const sx = Math.min(sw - 1, Math.max(0, Math.round(uu * sw)));
          const sy = Math.min(sh - 1, Math.max(0, Math.round((1 - vv) * sh)));
          const o = (sy * sw + sx) * 4;
          r += sd[o]; g += sd[o + 1]; b += sd[o + 2];
        }
        r /= 5; g /= 5; b /= 5;
        const bx = Math.min(bw - 1, Math.max(0, Math.round(u0 * bw)));
        const by = Math.min(bh - 1, Math.max(0, Math.round((1 - v0) * bh)));
        const bo = (by * bw + bx) * 4;
        r += bd[bo] * strength; g += bd[bo + 1] * strength; b += bd[bo + 2] * strength;
        const vign = 1 - damage * smoothstep(0.25, 0.85, rad) * 0.85;
        r *= vign; g *= vign; b *= vign;
        r += flash * (0.6 - rad * 0.4); g += flash * (0.6 - rad * 0.4); b += flash * (0.6 - rad * 0.4);
        r *= exposure; g *= exposure; b *= exposure;
        const toned = aces([r, g, b]);
        // grade
        const coolK = smoothstep(0.5, 0.0, toned[1]) * 0.35;
        const warmK = smoothstep(0.5, 1.0, toned[1]) * 0.35;
        let cr = toned[0] * (1 - coolK) + toned[0] * 0.92 * coolK;
        let cg = toned[1] * (1 - coolK) + toned[1] * 0.98 * coolK;
        let cb = toned[2] * (1 - coolK) + toned[2] * 1.12 * coolK;
        cr = cr * (1 - warmK) + cr * 1.06 * warmK;
        cg = cg * (1 - warmK) + cg * 1.01 * warmK;
        cb = cb * (1 - warmK) + cb * 0.94 * warmK;
        const grain = ((Math.sin(x * 12.9898 + y * 78.233 + Math.floor(time * 24) * 3.7) * 43758.5453) % 1 - 0.5) * 0.010;
        const o = (y * w + x) * 4;
        out[o] = toSRGB(cr) + grain;
        out[o + 1] = toSRGB(cg) + grain;
        out[o + 2] = toSRGB(cb) + grain;
        out[o + 3] = 1;
      }
    }
  }
}

function smoothstep(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
function aces(c) {
  const f = (x) => Math.max(0, Math.min(1, (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14)));
  return [f(c[0]), f(c[1]), f(c[2])];
}
function toSRGB(c) {
  return c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(Math.max(0, c), 1 / 2.4) - 0.055;
}
const NEAR_W = 0.05;

/* clip a triangle against the w = NEAR_W plane, returning a polygon (Sutherland-Hodgman) */
function clipNear(t, eps) {
  const out = [];
  for (let i = 0; i < t.length; i++) {
    const cur = t[i], nxt = t[(i + 1) % t.length];
    const dc = cur.clip[3] - eps, dn = nxt.clip[3] - eps;
    if (dc >= 0) out.push(cur);
    if ((dc >= 0) !== (dn >= 0)) {
      const k = dc / (dc - dn);
      const mixArr = (p, q) => p.map((v, j) => v + (q[j] - v) * k);
      out.push({
        clip: mixArr(cur.clip, nxt.clip),
        pos: mixArr(cur.pos, nxt.pos),
        nrm: mixArr(cur.nrm, nxt.nrm),
        col: mixArr(cur.col, nxt.col),
        emi: mixArr(cur.emi, nxt.emi),
        pr: mixArr(cur.pr, nxt.pr)
      });
    }
  }
  return out;
}

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };

function shadeScene(p) {
  const N = p.N;
  if (process.env.FLAT) return [0.5 + 0.5 * N[0], 0.5 + 0.5 * N[1], 0.5 + 0.5 * N[2]];
  const V = norm([p.camPos[0] - p.P[0], p.camPos[1] - p.P[1], p.camPos[2] - p.P[2]]);
  const L = norm(p.sunDir);
  const diff = Math.max(dot(N, L), 0);
  const up = N[1] * 0.5 + 0.5;
  const amb = [
    p.groundColor[0] + (p.skyColor[0] - p.groundColor[0]) * up,
    p.groundColor[1] + (p.skyColor[1] - p.groundColor[1]) * up,
    p.groundColor[2] + (p.skyColor[2] - p.groundColor[2]) * up
  ];
  const base = [p.col[0], p.col[1], p.col[2]];
  const metal = Math.max(0, Math.min(1, p.metal));
  const rough = Math.max(0.04, Math.min(1, p.rough));
  const H = norm([L[0] + V[0], L[1] + V[1], L[2] + V[2]]);
  const isGround = N[1] > 0.35;
  let spec = Math.pow(Math.max(dot(N, H), 0), 8 + 212 * (1 - rough));
  if (isGround) spec *= 0.05;
  const fres = Math.pow(1 - Math.max(dot(N, V), 0), 4);
  // reflection vector
  const dnv = dot(N, V);
  const R = [2 * dnv * N[0] - V[0], 2 * dnv * N[1] - V[1], 2 * dnv * N[2] - V[2]];
  const horizon = Math.exp(-Math.abs(R[1]) * 3.0);
  const env = [
    p.skyColor[0] + (p.sunColor[0] * 1.2 - p.skyColor[0]) * horizon * 0.85,
    p.skyColor[1] + (p.sunColor[1] * 1.2 - p.skyColor[1]) * horizon * 0.85,
    p.skyColor[2] + (p.sunColor[2] * 1.2 - p.skyColor[2]) * horizon * 0.85
  ];
  const nA = smoothstep(0.25, 0.0, Math.abs(R[0])) * 0.35;
  const nB = smoothstep(0.2, 0.0, Math.abs(R[0] - 0.35)) * 0.25;
  for (let i = 0; i < 3; i++) env[i] += p.neonA[i] * nA + p.neonB[i] * nB;
  let r = base[0] * (amb[0] + p.sunColor[0] * diff) + spec * p.sunColor[0] * (0.35 + metal * 1.5);
  let g = base[1] * (amb[1] + p.sunColor[1] * diff) + spec * p.sunColor[1] * (0.35 + metal * 1.5);
  let b = base[2] * (amb[2] + p.sunColor[2] * diff) + spec * p.sunColor[2] * (0.35 + metal * 1.5);
  // metals tint reflections with their base colour
  const blen = Math.hypot(base[0], base[1], base[2]) || 1e-4;
  const tint = [0, 1, 2].map((i) => {
    const t = (base[i] / blen) * blen * 2.2;
    return Math.min(2, Math.max(0, t)) * metal + (1 - metal);
  });
  const envT = [env[0] * tint[0], env[1] * tint[1], env[2] * tint[2]];
  let mixK = fres * (0.35 + 0.55 * metal) * (1 - rough * 0.65);
  // ground planes: the pseudo-sunset reflection turns the tarmac into a pale
  // sand slab, so flatten it and let the neon city tint the wet road instead
  const groundK = isGround ? 1 : 0;
  if (groundK) mixK *= 0.10;
  r = r * (1 - mixK) + envT[0] * mixK + envT[0] * metal * 0.22 * (1 - rough);
  g = g * (1 - mixK) + envT[1] * mixK + envT[1] * metal * 0.22 * (1 - rough);
  b = b * (1 - mixK) + envT[2] * mixK + envT[2] * metal * 0.22 * (1 - rough);
  // headlight cone
  const toCar = [p.P[0] - p.carPos[0], p.P[1] - p.carPos[1], p.P[2] - p.carPos[2]];
  const along = dot(toCar, p.carDir);
  const lat = Math.hypot(toCar[0] - p.carDir[0] * along, toCar[1] - p.carDir[1] * along, toCar[2] - p.carDir[2] * along);
  const cone = smoothstep(26, 2, along) * smoothstep(4.6 + along * 0.14, 0, lat) * (along >= 0 ? 1 : 0);
  const pole = smoothstep(0.60, 0.05, lat / Math.max(0.001, 2.6 + along * 0.12)) *
    smoothstep(3, 7, along) * smoothstep(30, 6, along);
  const lampFlat = 1 - smoothstep(2, 6, along);
  if (cone > 0 || pole > 0) {
    const tl = Math.hypot(toCar[0], toCar[1], toCar[2]) || 1;
    const ndl = Math.max(0, -(N[0] * toCar[0] + N[1] * toCar[1] + N[2] * toCar[2]) / tl);
    const k = p.headlight * (cone * 0.10 + pole * 0.16 + lampFlat * 0.03) * (0.35 + 0.65 * ndl);
    r += k * 0.50; g += k * 0.62; b += k * 0.85;
  }
  // emissive
  const tw = 0.92 + 0.08 * Math.sin(p.time * 9 + p.P[0] * 3 + p.P[2] * 2);
  const emiE = Math.max(p.emi[0], p.emi[1], p.emi[2]);
  const emiK = emiE > 3 ? 3 / emiE : 1;
  r += p.emi[0] * tw * emiK; g += p.emi[1] * tw * emiK; b += p.emi[2] * tw * emiK;
  if (groundK) {
    const mod16 = (v) => ((v % 16) + 16) % 16;
    const dz = (o) => Math.abs(mod16(p.P[2] + o) - 8);
    const lzL = dz(10), lzR = dz(16);
    const ax = Math.min(Math.abs(p.P[0] - 9.75), Math.abs(p.P[0] + 9.75));
    const poolL = Math.exp(-lzL * lzL * 0.10 - ax * ax * 0.14);
    const poolR = Math.exp(-lzR * lzR * 0.10 - ax * ax * 0.14);
    const lamp = (poolL + poolR) * 0.32;
    const band = (Math.exp(-lzL * lzL * 0.020) + Math.exp(-lzR * lzR * 0.020)) *
      Math.exp(-ax * ax * 0.030) * 0.07;
    r += 1.00 * (lamp + band) + (p.skyColor[0] * 1.7 + p.neonA[0] * 0.09) * 0.16;
    g += 0.80 * (lamp + band) + (p.skyColor[1] * 1.7 + p.neonA[1] * 0.09) * 0.16;
    b += 0.55 * (lamp + band) + (p.skyColor[2] * 1.7 + p.neonA[2] * 0.09) * 0.16;
  }
  if (groundK) { r *= 0.55; g *= 0.55; b *= 0.55; }
  // wet sheen
  const wet = smoothstep(0.4, 1.0, 1 - rough) * (groundK ? 0.02 : 0.10);
  r += envT[0] * wet; g += envT[1] * wet; b += envT[2] * wet;
  // fog
  const dist = Math.hypot(p.camPos[0] - p.P[0], p.camPos[1] - p.P[1], p.camPos[2] - p.P[2]);
  const fog = Math.min(0.92, 1 - Math.exp(-Math.pow(dist * p.fogD, 2)));
  const fogCol = [
    p.skyColor[0] + (p.neonA[0] * 0.6 - p.skyColor[0]) * 0.25,
    p.skyColor[1] + (p.neonA[1] * 0.6 - p.skyColor[1]) * 0.25,
    p.skyColor[2] + (p.neonA[2] * 0.6 - p.skyColor[2]) * 0.25
  ];
  return [r + (fogCol[0] - r) * fog, g + (fogCol[1] - g) * fog, b + (fogCol[2] - b) * fog];
}

function rasterise(gl) {
  const fb = gl.defaultFb;
  return fb.color.data;
}

module.exports = { SoftGL, rasterise };
