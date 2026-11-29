/* EMİR DRIVE - procedural meshes for gameplay objects (traffic, obstacles, fx) */
(function (G) {
  'use strict';

  const STRIDE = 15;

  function Builder() {
    this.v = [];
  }
  Builder.prototype.tri = function (a, b, c, col, emi, metal, rough) {
    const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let nx = ab[1] * ac[2] - ab[2] * ac[1];
    let ny = ab[2] * ac[0] - ab[0] * ac[2];
    let nz = ab[0] * ac[1] - ab[1] * ac[0];
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    for (const p of [a, b, c]) {
      this.v.push(p[0], p[1], p[2], nx, ny, nz,
        col[0], col[1], col[2], col[3] === undefined ? 1 : col[3],
        emi ? emi[0] : 0, emi ? emi[1] : 0, emi ? emi[2] : 0,
        metal === undefined ? 0.2 : metal, rough === undefined ? 0.6 : rough);
    }
  };
  /* like tri() but with one colour per vertex (for soft gradients) */
  Builder.prototype.triC = function (a, b, c, cols, emi, metal, rough) {
    const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let nx = ab[1] * ac[2] - ab[2] * ac[1];
    let ny = ab[2] * ac[0] - ab[0] * ac[2];
    let nz = ab[0] * ac[1] - ab[1] * ac[0];
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    const pts = [a, b, c];
    for (let i = 0; i < 3; i++) {
      const p = pts[i], col = cols[i];
      this.v.push(p[0], p[1], p[2], nx, ny, nz,
        col[0], col[1], col[2], col[3] === undefined ? 1 : col[3],
        emi ? emi[0] : 0, emi ? emi[1] : 0, emi ? emi[2] : 0,
        metal === undefined ? 0.2 : metal, rough === undefined ? 0.6 : rough);
    }
  };
  Builder.prototype.quad = function (a, b, c, d, col, emi, metal, rough) {
    this.tri(a, b, c, col, emi, metal, rough);
    this.tri(a, c, d, col, emi, metal, rough);
  };
  /* axis aligned box centred on (x,y,z) with half sizes */
  Builder.prototype.box = function (x, y, z, hx, hy, hz, col, opt) {
    opt = opt || {};
    const m = opt.metal === undefined ? 0.35 : opt.metal;
    const r = opt.rough === undefined ? 0.45 : opt.rough;
    const e = opt.emi;
    const p = (sx, sy, sz) => [x + sx * hx, y + sy * hy, z + sz * hz];
    // top
    this.quad(p(-1, 1, -1), p(1, 1, -1), p(1, 1, 1), p(-1, 1, 1), col, e, m, r);
    // bottom
    this.quad(p(-1, -1, 1), p(1, -1, 1), p(1, -1, -1), p(-1, -1, -1), col, e, m, r);
    // front (+x)
    this.quad(p(1, -1, 1), p(1, 1, 1), p(1, 1, -1), p(1, -1, -1), col, e, m, r);
    // back
    this.quad(p(-1, -1, -1), p(-1, 1, -1), p(-1, 1, 1), p(-1, -1, 1), col, e, m, r);
    // +z
    this.quad(p(-1, -1, 1), p(-1, 1, 1), p(1, 1, 1), p(1, -1, 1), col, e, m, r);
    // -z
    this.quad(p(1, -1, -1), p(1, 1, -1), p(-1, 1, -1), p(-1, -1, -1), col, e, m, r);
  };
  Builder.prototype.cylinder = function (x, y, z, r, h, col, opt) {
    opt = opt || {};
    const seg = opt.seg || 14;
    const m = opt.metal === undefined ? 0.6 : opt.metal;
    const ro = opt.rough === undefined ? 0.4 : opt.rough;
    const e = opt.emi;
    const axis = opt.axis || 'y';
    const pt = (a, y0) => {
      const c = Math.cos(a) * r, s = Math.sin(a) * r;
      if (axis === 'y') return [x + c, y + y0, z + s];
      if (axis === 'z') return [x + c, y + s, z + y0];
      return [x + y0, y + c, z + s];
    };
    for (let i = 0; i < seg; i++) {
      const a0 = i / seg * Math.PI * 2, a1 = (i + 1) / seg * Math.PI * 2;
      const b0 = pt(a0, -h / 2), b1 = pt(a1, -h / 2), t0 = pt(a0, h / 2), t1 = pt(a1, h / 2);
      this.quad(b0, t0, t1, b1, col, e, m, ro);
      const cc = axis === 'y' ? [x, y + h / 2, z] : axis === 'z' ? [x, y, z + h / 2] : [x + h / 2, y, z];
      this.tri(cc, t0, t1, col, e, m, ro);
    }
  };
  Builder.prototype.disc = function (x, y, z, r, col, opt) {
    opt = opt || {};
    const seg = opt.seg || 16;
    for (let i = 0; i < seg; i++) {
      const a0 = i / seg * Math.PI * 2, a1 = (i + 1) / seg * Math.PI * 2;
      this.tri([x, y, z], [x + Math.cos(a0) * r, y, z + Math.sin(a0) * r],
        [x + Math.cos(a1) * r, y, z + Math.sin(a1) * r], col, opt.emi,
        opt.metal === undefined ? 0.2 : opt.metal, opt.rough === undefined ? 0.7 : opt.rough);
    }
  };
  Builder.prototype.build = function () { return new Float32Array(this.v); };

  /* -------------------------------------------------------- traffic cars -- */
  function trafficCar(color, kind) {
    const b = new Builder();
    const glass = [0.03, 0.045, 0.06];
    const dark = [0.03, 0.03, 0.035];
    const wheel = [0.02, 0.02, 0.02];
    if (kind === 'truck') {
      // cab
      b.box(3.1, 1.3, 0, 1.15, 1.30, 1.25, color, { metal: 0.5, rough: 0.35 });
      b.box(4.05, 1.55, 0, 0.25, 0.99, 1.15, glass, { metal: 0.4, rough: 0.1 });
      // trailer
      b.box(-1.6, 1.9, 0, 3.4, 1.7, 1.28, [0.85, 0.86, 0.88], { metal: 0.2, rough: 0.5 });
      b.box(-1.6, 1.9, 0, 3.42, 1.72, 1.30, [0.6, 0.62, 0.66], { metal: 0.1, rough: 0.6 });
      // chassis
      b.box(0, 0.55, 0, 5.0, 0.25, 1.1, dark);
      for (const x of [3.1, 1.6, -0.6, -1.8, -3.0]) {
        for (const s of [-1, 1]) {
          b.cylinder(x, 0.55, s * 1.12, 0.55, 0.34, wheel, { axis: 'z', seg: 12, metal: 0.1, rough: 0.9 });
        }
      }
      // lights
      b.box(4.2, 0.9, 0.8, 0.06, 0.14, 0.28, [1, 0.95, 0.8], { emi: [2.2, 1.9, 1.3], metal: 0, rough: 0.2 });
      b.box(4.2, 0.9, -0.8, 0.06, 0.14, 0.28, [1, 0.95, 0.8], { emi: [2.2, 1.9, 1.3], metal: 0, rough: 0.2 });
      b.box(-4.95, 0.95, 0, 0.06, 0.12, 1.2, [0.8, 0.05, 0.03], { emi: [3.2, 0.1, 0.05], metal: 0, rough: 0.3 });
    } else {
      const len = kind === 'van' ? 5.0 : 4.5;
      const h = kind === 'van' ? 1.35 : 0.62;
      // lower body
      b.box(0, 0.62, 0, len / 2, 0.38, kind === 'van' ? 1.05 : 0.98, color, { metal: 0.75, rough: 0.25 });
      // upper cabin
      const cabLen = kind === 'van' ? len * 0.42 : len * 0.23;
      const cabX = kind === 'van' ? -len * 0.16 : -len * 0.05;
      b.box(cabX, 1.05 + h * 0.25, 0, cabLen, h * 0.55, 0.86, color, { metal: 0.7, rough: 0.3 });
      b.box(cabX, 1.10 + h * 0.25, 0, cabLen * 0.96, h * 0.42, 0.88, glass, { metal: 0.4, rough: 0.08 });
      // bonnet / boot
      b.box(len * 0.30, 0.98, 0, len * 0.18, 0.07, 0.9, color, { metal: 0.8, rough: 0.2 });
      b.box(-len * 0.38, 0.98, 0, len * 0.13, 0.07, 0.9, color, { metal: 0.8, rough: 0.2 });
      // bumpers
      b.box(len / 2 + 0.05, 0.55, 0, 0.10, 0.22, 0.95, dark, { metal: 0.3, rough: 0.6 });
      b.box(-len / 2 - 0.05, 0.55, 0, 0.10, 0.22, 0.95, dark, { metal: 0.3, rough: 0.6 });
      for (const x of [len * 0.31, -len * 0.31]) {
        for (const s of [-1, 1]) {
          b.cylinder(x, 0.36, s * 0.92, 0.36, 0.24, wheel, { axis: 'z', seg: 12, metal: 0.1, rough: 0.9 });
        }
      }
      // headlights / taillights
      for (const s of [-1, 1]) {
        b.box(len / 2 - 0.02, 0.72, s * 0.62, 0.05, 0.12, 0.24, [1, 0.96, 0.85], { emi: [2.4, 2.1, 1.5], metal: 0, rough: 0.2 });
        b.box(-len / 2 + 0.02, 0.72, s * 0.62, 0.05, 0.11, 0.22, [0.9, 0.06, 0.03], { emi: [3.0, 0.1, 0.05], metal: 0, rough: 0.3 });
      }
    }
    return b.build();
  }

  /* ------------------------------------------------------- cones, barriers */
  function cone() {
    const b = new Builder();
    const orange = [1.0, 0.34, 0.03];
    const white = [0.95, 0.95, 0.95];
    b.box(0, 0.04, 0, 0.30, 0.04, 0.30, [0.15, 0.15, 0.15], { rough: 0.8 });
    for (let i = 0; i < 4; i++) {
      const y = 0.1 + i * 0.18;
      const r = 0.19 - i * 0.035;
      const col = i === 1 ? white : orange;
      b.cylinder(0, y + 0.09, 0, r, 0.16, col, { seg: 10, rough: 0.7, metal: 0.05 });
    }
    b.cylinder(0, 0.86, 0, 0.03, 0.06, [1, 0.6, 0.1], { seg: 6, emi: [1.5, 0.6, 0.1] });
    return b.build();
  }

  function barrier() {
    const b = new Builder();
    const yel = [0.95, 0.55, 0.04];
    const dark = [0.08, 0.08, 0.09];
    b.box(0, 0.55, 0, 1.6, 0.30, 0.10, yel, { rough: 0.5, metal: 0.2 });
    for (let i = -3; i <= 3; i += 2) {
      b.box(i * 0.4, 0.55, 0.11, 0.10, 0.30, 0.02, dark);
    }
    for (const x of [-1.35, 1.35]) {
      b.box(x, 0.28, 0, 0.10, 0.28, 0.10, dark);
      b.box(x, 0.05, 0, 0.22, 0.05, 0.22, dark);
    }
    b.box(0, 0.86, 0.02, 1.6, 0.03, 0.04, [1, 0.3, 0.05], { emi: [2.0, 0.3, 0.05] });
    return b.build();
  }

  function pickup(kind) {
    const b = new Builder();
    const col = kind === 'boost' ? [0.15, 0.85, 1.0] : [0.25, 1.0, 0.35];
    const emi = kind === 'boost' ? [1.2, 3.0, 4.0] : [0.8, 3.4, 1.0];
    // ring
    const seg = 20;
    for (let i = 0; i < seg; i++) {
      const a0 = i / seg * Math.PI * 2, a1 = (i + 1) / seg * Math.PI * 2;
      const p0 = [Math.cos(a0) * 0.55, Math.sin(a0) * 0.55, 0];
      const p1 = [Math.cos(a1) * 0.55, Math.sin(a1) * 0.55, 0];
      const q0 = [Math.cos(a0) * 0.42, Math.sin(a0) * 0.42, 0];
      const q1 = [Math.cos(a1) * 0.42, Math.sin(a1) * 0.42, 0];
      b.quad(p0, p1, q1, q0, col, emi, 0.1, 0.2);
    }
    if (kind === 'boost') {
      b.box(0, 0, 0, 0.06, 0.28, 0.06, col, { emi });
      b.box(0, 0.18, 0, 0.20, 0.06, 0.06, col, { emi });
      b.box(0, -0.18, 0, 0.20, 0.06, 0.06, col, { emi });
    } else {
      b.box(0, 0, 0, 0.08, 0.26, 0.06, col, { emi });
      b.box(0, 0, 0, 0.26, 0.08, 0.06, col, { emi });
    }
    return b.build();
  }

  function smokeQuad() {
    // radial puff: alpha falls off smoothly from the centre, so overlapping
    // sprites read as tyre smoke instead of hard squares
    const b = new Builder();
    const RINGS = 3, SEG = 12;
    const col = [0.82, 0.84, 0.88];
    const emi = [0.26, 0.27, 0.30];
    const pt = (r, i) => {
      const a = (i / SEG) * Math.PI * 2;
      return [Math.cos(a) * 0.5 * r, Math.sin(a) * 0.5 * r, 0];
    };
    const alphaAt = (r) => 1.0 - Math.pow(r, 1.6) * 0.95;
    for (let r = 0; r < RINGS; r++) {
      const r0 = r / RINGS, r1 = (r + 1) / RINGS;
      const c0 = col.concat(alphaAt(r0)), c1 = col.concat(alphaAt(r1));
      for (let i = 0; i < SEG; i++) {
        const p00 = pt(r0, i), p01 = pt(r0, i + 1);
        const p10 = pt(r1, i), p11 = pt(r1, i + 1);
        if (r0 === 0) {
          b.triC([0, 0, 0], p10, p11, [c0, c1, c1], emi, 0, 1);
        } else {
          b.triC(p00, p10, p11, [c0, c1, c1], emi, 0, 1);
          b.triC(p00, p11, p01, [c0, c1, c0], emi, 0, 1);
        }
      }
    }
    return b.build();
  }

  G.MeshGen = { trafficCar, cone, barrier, pickup, smokeQuad, Builder };
})(window.G = window.G || {});
