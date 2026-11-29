/* EMİR DRIVE - minimal glTF 2.0 (.glb) loader producing interleaved GPU meshes */
(function (G) {
  'use strict';

  const GLB_MAGIC = 0x46546c67;
  const CHUNK_JSON = 0x4e4f534a;
  const CHUNK_BIN = 0x004e4942;

  function readGLB(buf) {
    const dv = new DataView(buf);
    if (dv.getUint32(0, true) !== GLB_MAGIC) throw new Error('not a glb');
    const version = dv.getUint32(4, true);
    const total = dv.getUint32(8, true);
    let off = 12, json = null, bin = null;
    while (off < total) {
      const len = dv.getUint32(off, true);
      const type = dv.getUint32(off + 4, true);
      const data = new Uint8Array(buf, off + 8, len);
      if (type === CHUNK_JSON) json = JSON.parse(new TextDecoder().decode(data));
      else if (type === CHUNK_BIN) bin = data;
      off += 8 + len;
    }
    return { version, json, bin };
  }

  const COMP = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
  const NCOMP = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
  const ISIZE = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };

  function accessor(gltf, bin, idx) {
    const acc = gltf.accessors[idx];
    const n = NCOMP[acc.type];
    const T = COMP[acc.componentType];
    const out = new T(acc.count * n);
    if (acc.bufferView === undefined) return out;
    const bv = gltf.bufferViews[acc.bufferView];
    const base = (bv.byteOffset || 0) + (acc.byteOffset || 0);
    const stride = bv.byteStride || n * ISIZE[acc.componentType];
    if (T === Float32Array && stride === n * 4) {
      // fast path: contiguous floats
      const bytes = new Uint8Array(bin.buffer, bin.byteOffset + base, acc.count * n * 4);
      const f = new Float32Array(bytes.buffer, bytes.byteOffset, acc.count * n);
      out.set(f);
    } else {
      const dv = new DataView(bin.buffer, bin.byteOffset);
      for (let i = 0; i < acc.count; i++) {
        for (let c = 0; c < n; c++) {
          const o = base + i * stride + c * ISIZE[acc.componentType];
          let v;
          switch (acc.componentType) {
            case 5126: v = dv.getFloat32(o, true); break;
            case 5123: v = dv.getUint16(o, true); break;
            case 5121: v = dv.getUint8(o); break;
            case 5125: v = dv.getUint32(o, true); break;
            case 5122: v = dv.getInt16(o, true); break;
            default: v = dv.getInt8(o); break;
          }
          out[i * n + c] = v;
        }
      }
    }
    return out;
  }

  function colorOf(gltf, matIdx) {
    const mats = gltf.materials || [];
    const m = mats[matIdx];
    const fallback = { color: [0.8, 0.8, 0.85, 1], emissive: [0, 0, 0], strength: 0, metal: 0, rough: 0.6 };
    if (!m) return fallback;
    const p = m.pbrMetallicRoughness || {};
    const c = p.baseColorFactor || [1, 1, 1, 1];
    const em = m.emissiveFactor || [0, 0, 0];
    const strength = (m.extensions && m.extensions.KHR_materials_emissive_strength)
      ? m.extensions.KHR_materials_emissive_strength.emissiveStrength : 1;
    return {
      color: [c[0], c[1], c[2], c.length > 3 ? c[3] : 1],
      emissive: em,
      strength: strength,
      metal: p.metallicFactor === undefined ? 1 : p.metallicFactor,
      rough: p.roughnessFactor === undefined ? 1 : p.roughnessFactor
    };
  }

  /* Node world matrix walking the default scene hierarchy. */
  function nodeMatrix(node) {
    if (node.matrix) return new Float32Array(node.matrix);
    const t = node.translation || [0, 0, 0];
    const r = node.rotation || [0, 0, 0, 1];
    const s = node.scale || [1, 1, 1];
    const [x, y, z, w] = r;
    const x2 = x + x, y2 = y + y, z2 = z + z;
    const xx = x * x2, xy = x * y2, xz = x * z2;
    const yy = y * y2, yz = y * z2, zz = z * z2;
    const wx = w * x2, wy = w * y2, wz = w * z2;
    return new Float32Array([
      (1 - (yy + zz)) * s[0], (xy + wz) * s[0], (xz - wy) * s[0], 0,
      (xy - wz) * s[1], (1 - (xx + zz)) * s[1], (yz + wx) * s[1], 0,
      (xz + wy) * s[2], (yz - wx) * s[2], (1 - (xx + yy)) * s[2], 0,
      t[0], t[1], t[2], 1
    ]);
  }

  /**
   * Load a .glb and bake every triangle into a flat float buffer:
   *   pos(3) nrm(3) color(4) emissive(3) params(2: metal, rough)
   * Returns { vertices, count, bounds, stats }
   */
  function loadGLB(buffer) {
    const { json: gltf, bin } = readGLB(buffer);
    const verts = [];
    let tris = 0, draws = 0;
    const bmin = [1e9, 1e9, 1e9], bmax = [-1e9, -1e9, -1e9];

    function emit(prim, world) {
      const attrs = prim.attributes || {};
      if (attrs.POSITION === undefined) return;
      const pos = accessor(gltf, bin, attrs.POSITION);
      const nrm = attrs.NORMAL !== undefined ? accessor(gltf, bin, attrs.NORMAL) : null;
      const idx = prim.indices !== undefined ? accessor(gltf, bin, prim.indices) : null;
      const mat = colorOf(gltf, prim.material);
      const n = pos.length / 3;
      const count = idx ? idx.length : n;
      const stride = 15;   // pos3 + nrm3 + col4 + emi3 + (metal, rough)
      const out = new Float32Array(count * stride);

      const px = [0, 0, 0], nx = [0, 0, 0];
      for (let i = 0; i < count; i++) {
        const vi = idx ? idx[i] : i;
        px[0] = pos[vi * 3]; px[1] = pos[vi * 3 + 1]; px[2] = pos[vi * 3 + 2];
        const o = i * stride;
        out[o] = world[0] * px[0] + world[4] * px[1] + world[8] * px[2] + world[12];
        out[o + 1] = world[1] * px[0] + world[5] * px[1] + world[9] * px[2] + world[13];
        out[o + 2] = world[2] * px[0] + world[6] * px[1] + world[10] * px[2] + world[14];
        // normal matrix (rotation part only, safe for uniform scale)
        if (nrm) {
          nx[0] = nrm[vi * 3]; nx[1] = nrm[vi * 3 + 1]; nx[2] = nrm[vi * 3 + 2];
          let x = world[0] * nx[0] + world[4] * nx[1] + world[8] * nx[2];
          let y = world[1] * nx[0] + world[5] * nx[1] + world[9] * nx[2];
          let z = world[2] * nx[0] + world[6] * nx[1] + world[10] * nx[2];
          const l = Math.hypot(x, y, z) || 1;
          out[o + 3] = x / l; out[o + 4] = y / l; out[o + 5] = z / l;
        } else {
          out[o + 3] = 0; out[o + 4] = 1; out[o + 5] = 0;
        }
        out[o + 6] = mat.color[0]; out[o + 7] = mat.color[1];
        out[o + 8] = mat.color[2]; out[o + 9] = mat.color[3];
        out[o + 10] = mat.emissive[0] * mat.strength;
        out[o + 11] = mat.emissive[1] * mat.strength;
        out[o + 12] = mat.emissive[2] * mat.strength;
        out[o + 13] = mat.metal;
        out[o + 14] = mat.rough;
        for (let k = 0; k < 3; k++) {
          const c = out[o + k];
          if (c < bmin[k]) bmin[k] = c;
          if (c > bmax[k]) bmax[k] = c;
        }
      }
      // NOTE: push per element - pushing a whole Float32Array with spread/huge
    // arrays silently truncates, which corrupts the geometry.
    for (let i = 0; i < out.length; i++) verts.push(out[i]);
      tris += count / 3;
      draws++;
    }

    const sceneIdx = gltf.scene === undefined ? 0 : gltf.scene;
    const scene = gltf.scenes[sceneIdx];
    const roots = scene.nodes || [];
    const identity = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    const tmp = new Float32Array(16);

    function walk(idxNode, parent) {
      const node = gltf.nodes[idxNode];
      if (!node) return;
      const local = nodeMatrix(node);
      const world = G.mat4.multiply(tmp.slice(), parent, local);
      if (node.mesh !== undefined) {
        const mesh = gltf.meshes[node.mesh];
        for (const prim of mesh.primitives) emit(prim, world);
      }
      if (node.children) for (const c of node.children) walk(c, world);
    }
    for (const r of roots) walk(r, identity);

    return {
      vertices: new Float32Array(verts),
      count: verts.length / 12,
      bounds: { min: bmin, max: bmax },
      stats: { tris, draws, materials: (gltf.materials || []).length }
    };
  }

  G.GLTF = { loadGLB };
})(window.G = window.G || {});
