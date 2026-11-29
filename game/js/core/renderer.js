/* EMİR DRIVE - WebGL2 renderer: scene pass + HDR bloom + ACES tonemap */
(function (G) {
  'use strict';

  const SCENE_VS = `#version 300 es
  layout(location=0) in vec3 aPos;
  layout(location=1) in vec3 aNrm;
  layout(location=2) in vec4 aCol;
  layout(location=3) in vec3 aEmi;
  layout(location=4) in vec2 aPr;
  uniform mat4 uViewProj;
  uniform mat4 uModel;     // instance transform
  uniform vec3 uOffset;    // tile offset
  out vec3 vPos; out vec3 vNrm; out vec4 vCol; out vec3 vEmi; out vec2 vPr;
  void main() {
    vec3 p = aPos + uOffset;
    vec4 wp = uModel * vec4(p, 1.0);
    vPos = wp.xyz;
    vNrm = mat3(uModel) * aNrm;
    vCol = aCol; vEmi = aEmi; vPr = aPr;
    gl_Position = uViewProj * wp;
  }`;

  const SCENE_FS = `#version 300 es
  precision highp float;
  in vec3 vPos; in vec3 vNrm; in vec4 vCol; in vec3 vEmi; in vec2 vPr;
  uniform vec3 uCamPos;
  uniform vec3 uSunDir;      // direction towards the sun
  uniform vec3 uSunColor;
  uniform vec3 uSkyColor;
  uniform vec3 uGroundColor;
  uniform vec3 uNeonA; uniform vec3 uNeonB;
  uniform float uFogDensity;
  uniform float uTime;
  uniform float uHeadlight;  // 0..1 how much the headlight cone lights things
  uniform vec3 uCarPos;
  uniform vec3 uCarDir;
  uniform float uAlpha;   // per-mesh opacity for particles
  out vec4 outColor;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }

  void main() {
    // materials are double sided (glTF), so flip the normal towards the viewer
    vec3 N = normalize(vNrm);
    if (dot(N, uCamPos - vPos) < 0.0) N = -N;
    vec3 V = normalize(uCamPos - vPos);
    vec3 L = normalize(uSunDir);
    float diff = max(dot(N, L), 0.0);

    // hemisphere ambient (city glow)
    float up = N.y * 0.5 + 0.5;
    vec3 ambient = mix(uGroundColor, uSkyColor, up);

    vec3 base = vCol.rgb;
    float metal = clamp(vPr.x, 0.0, 1.0);
    float rough = clamp(vPr.y, 0.04, 1.0);

    vec3 H = normalize(L + V);
    float spec = pow(max(dot(N, H), 0.0), mix(8.0, 220.0, 1.0 - rough));
    float fres = pow(1.0 - max(dot(N, V), 0.0), 4.0);

    // fake environment reflection: sunset band + neon strips
    vec3 R = reflect(-V, N);
    float horizon = exp(-abs(R.y) * 3.0);
    vec3 envRefl = mix(uSkyColor, uSunColor * 1.2, horizon * 0.85);
    envRefl += uNeonA * smoothstep(0.25, 0.0, abs(R.x)) * 0.35;
    envRefl += uNeonB * smoothstep(0.2, 0.0, abs(R.x - 0.35)) * 0.25;

    // ground planes are wet tarmac: no sunset key glint, just a cool sheen
    float isGround = N.y > 0.35 ? 1.0 : 0.0;
    spec *= mix(1.0, 0.05, isGround);

    vec3 col = base * (ambient + uSunColor * diff);
    col += spec * uSunColor * (0.35 + metal * 1.5);
    // metals tint their reflections with the base colour (keeps the car blue,
    // not bronze, under the warm sunset light)
    vec3 tint = mix(vec3(1.0), normalize(base + vec3(1e-4)) * length(base) * 2.2, metal);
    vec3 envT = envRefl * clamp(tint, 0.0, 2.0);
    float envK = fres * mix(0.35, 0.9, metal) * (1.0 - rough * 0.65);
    envK *= mix(1.0, 0.10, isGround);
    col = mix(col, envT * mix(0.35, 1.15, metal), envK);
    col += envT * metal * 0.22 * (1.0 - rough);

    // headlight cone from the player's car
    vec3 toCar = vPos - uCarPos;
    float along = dot(toCar, uCarDir);
    float lat = length(toCar - uCarDir * along);
    float cone = smoothstep(26.0, 2.0, along) * smoothstep(4.6 + along * 0.14, 0.0, lat) * step(0.0, along);
    // tight pool of light on the tarmac right in front of the car, not a flood at the lens
    float pole = smoothstep(0.60, 0.05, lat / max(0.001, 2.6 + along * 0.12)) * smoothstep(3.0, 7.0, along) * smoothstep(30.0, 6.0, along);
    float lampFlat = 1.0 - smoothstep(2.0, 6.0, along);
    col += uHeadlight * (cone * 0.10 + pole * 0.16 + lampFlat * 0.03) *
           vec3(0.50, 0.62, 0.85) * (0.35 + 0.65 * max(dot(N, -normalize(toCar)), 0.0));

    // emissive materials (neon, lights) - add a little twinkle
    float tw = 0.92 + 0.08 * sin(uTime * 9.0 + vPos.x * 3.0 + vPos.z * 2.0);
    float emiE = max(max(vEmi.r, vEmi.g), vEmi.b);
    col += vEmi * tw * (emiE > 3.0 ? 3.0 / emiE : 0.55);

    // street-lamp pools: the wet tarmac has to pick up the warm sodium light,
    // otherwise the road right under the camera reads as a black void
    if (isGround > 0.5) {
      // lamp heads ride at x = +-9.75, every 16 m, offset 2 / 8 per side
      float lzL = abs(mod(vPos.z + 10.0, 16.0) - 8.0);
      float lzR = abs(mod(vPos.z + 16.0, 16.0) - 8.0);
      float ax = min(abs(vPos.x - 9.75), abs(vPos.x + 9.75));
      float poolL = exp(-lzL * lzL * 0.10 - ax * ax * 0.14);
      float poolR = exp(-lzR * lzR * 0.10 - ax * ax * 0.14);
      vec3 lampC = vec3(1.0, 0.80, 0.55);
      col += lampC * (poolL + poolR) * 0.32;
      // tight wet-road streak running away from each lamp, plus a cool sky fill
      float band = exp(-lzL * lzL * 0.020) + exp(-lzR * lzR * 0.020);
      col += lampC * band * exp(-ax * ax * 0.030) * 0.07;
      col += (uSkyColor * 1.7 + uNeonA * 0.09) * 0.16;
    }

    // keep the tarmac dark: highlights should sit on charcoal, not on grey
    col *= mix(1.0, 0.55, isGround);

    // wet-road sheen along the camera ray
    float wet = smoothstep(0.4, 1.0, 1.0 - rough);
    col += envRefl * wet * mix(0.10, 0.02, isGround);

    // height fog with city tint
    float dist = length(uCamPos - vPos);
    float fog = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
    vec3 fogCol = mix(uSkyColor, uNeonA * 0.6, 0.25);
    col = mix(col, fogCol, clamp(fog, 0.0, 0.92));

    outColor = vec4(col, vCol.a * uAlpha);
  }`;

  const QUAD_VS = `#version 300 es
  in vec2 aPos; out vec2 vUv;
  void main() { vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }`;

  const BRIGHT_FS = `#version 300 es
  precision highp float;
  in vec2 vUv; uniform sampler2D uTex; uniform float uThreshold; out vec4 o;
  void main() {
    vec3 c = texture(uTex, vUv).rgb;
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    float k = smoothstep(uThreshold, uThreshold + 0.8, l);
    o = vec4(c * k, 1.0);
  }`;

  const BLUR_FS = `#version 300 es
  precision highp float;
  in vec2 vUv; uniform sampler2D uTex; uniform vec2 uDir; out vec4 o;
  void main() {
    vec3 sum = vec3(0.0);
    float w[5];
    w[0] = 0.227027; w[1] = 0.194594; w[2] = 0.121621; w[3] = 0.054054; w[4] = 0.016216;
    sum += texture(uTex, vUv).rgb * w[0];
    for (int i = 1; i < 5; i++) {
      vec2 off = uDir * float(i) * 1.35;
      sum += texture(uTex, vUv + off).rgb * w[i];
      sum += texture(uTex, vUv - off).rgb * w[i];
    }
    o = vec4(sum, 1.0);
  }`;

  const COMPOSITE_FS = `#version 300 es
  precision highp float;
  in vec2 vUv;
  uniform sampler2D uScene; uniform sampler2D uBloom;
  uniform float uBloomStrength; uniform float uExposure; uniform float uTime;
  uniform float uDamage; uniform float uSpeedBlur; uniform float uFlash;
  out vec4 o;

  vec3 aces(vec3 x) {
    float a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14;
    return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
  }
  vec3 toSRGB(vec3 c) {
    return mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  }
  float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

  void main() {
    vec2 uv = vUv;
    // speed blur: radial smear away from the centre
    vec2 dir = uv - 0.5;
    float r = length(dir);
    vec3 col = vec3(0.0);
    float steps = 5.0;
    for (float i = 0.0; i < 5.0; i++) {
      float t = i / steps;
      uv = vUv - dir * uSpeedBlur * 0.045 * t * smoothstep(0.15, 0.75, r);
      col += texture(uScene, uv).rgb;
    }
    col /= 5.0;
    col += texture(uBloom, vUv).rgb * uBloomStrength;

    // chromatic fringe on the edges
    float fr = smoothstep(0.45, 1.0, r);
    col.r += texture(uBloom, vUv + vec2(0.0015, 0.0)).r * fr * 0.5;
    col.b += texture(uBloom, vUv - vec2(0.0015, 0.0)).b * fr * 0.5;

    // damage vignette
    col *= 1.0 - uDamage * smoothstep(0.25, 0.85, r) * 0.85;
    col += uFlash * (0.6 - r * 0.4);

    col *= uExposure;
    col = aces(col);
    // subtle grade: cool shadows, warm highlights
    col = mix(col, col * vec3(0.92, 0.98, 1.12), smoothstep(0.5, 0.0, col.g) * 0.35);
    col = mix(col, col * vec3(1.06, 1.01, 0.94), smoothstep(0.5, 1.0, col.g) * 0.35);
    // fine film grain, applied in display space so it stays subtle
    col = toSRGB(col);
    float g = hash(floor(vUv * 900.0) + floor(uTime * 24.0)) - 0.5;
    col += g * 0.010;
    o = vec4(col, 1.0);
  }`;

  function compile(gl, type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      throw new Error('shader: ' + gl.getShaderInfoLog(s) + '\n' + src.slice(0, 400));
    }
    return s;
  }

  function program(gl, vsSrc, fsSrc) {
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vsSrc));
    gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fsSrc));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('link: ' + gl.getProgramInfoLog(p));
    const u = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const info = gl.getActiveUniform(p, i);
      u[info.name] = gl.getUniformLocation(p, info.name);
    }
    return { p, u };
  }

  class Renderer {
    constructor(canvas) {
      this.canvas = canvas;
      const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
      if (!gl) throw new Error('WebGL2 yok');
      this.gl = gl;
      this.sceneProg = program(gl, SCENE_VS, SCENE_FS);
      this.brightProg = program(gl, QUAD_VS, BRIGHT_FS);
      this.blurProg = program(gl, QUAD_VS, BLUR_FS);
      this.compProg = program(gl, QUAD_VS, COMPOSITE_FS);
      this.quad = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      const emptyVao = gl.createVertexArray();
      gl.bindVertexArray(emptyVao);
      gl.enableVertexAttribArray(0);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.bindVertexArray(null);
      this.emptyVao = emptyVao;
      this.targets = null;
      this.stats = { draws: 0, tris: 0 };
      this.identity = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
      this._zero = new Float32Array([0, 0, 0]);
      this.width = 1;
      this.height = 1;
    }

    makeMesh(vertices, count) {
      const gl = this.gl;
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
      const stride = 15 * 4;
      const layout = [[0, 3, 0], [1, 3, 12], [2, 4, 24], [3, 3, 40], [4, 2, 52]];
      for (const [loc, size, off] of layout) {
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, off);
      }
      gl.bindVertexArray(null);
      return { vao, vbo, count };
    }

    resize(w, h) {
      const gl = this.gl;
      w = Math.max(2, Math.floor(w)); h = Math.max(2, Math.floor(h));
      if (w === this.width && h === this.height && this.targets) return;
      this.width = w; this.height = h;
      this.canvas.width = Math.floor(w * (this.pixelRatio || 1));
      this.canvas.height = Math.floor(h * (this.pixelRatio || 1));
      if (this.targets) {
        gl.deleteFramebuffer(this.targets.sceneFbo);
        gl.deleteTexture(this.targets.sceneTex);
        gl.deleteFramebuffer(this.targets.bloomFboA);
        gl.deleteFramebuffer(this.targets.bloomFboB);
        gl.deleteTexture(this.targets.bloomTexA);
        gl.deleteTexture(this.targets.bloomTexB);
        gl.deleteRenderbuffer(this.targets.depth);
      }
      this.targets = this._createTargets(w, h);
    }

    _tex(w, h) {
      const gl = this.gl;
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    }

    _createTargets(w, h) {
      const gl = this.gl;
      const t = {};
      t.w = w; t.h = h;
      t.sceneTex = this._tex(w, h);
      t.texAA = false;
      t.sceneFbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.sceneFbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.sceneTex, 0);
      t.depth = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, t.depth);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, t.depth);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      const bw = Math.max(2, Math.floor(w / 3)), bh = Math.max(2, Math.floor(h / 3));
      t.bw = bw; t.bh = bh;
      t.bloomTexA = this._tex(bw, bh);
      t.bloomTexB = this._tex(bw, bh);
      t.bloomFboA = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.bloomFboA);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.bloomTexA, 0);
      t.bloomFboB = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.bloomFboB);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.bloomTexB, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return t;
    }

    beginScene(camera) {
      const gl = this.gl;
      const t = this.targets;
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.sceneFbo);
      gl.viewport(0, 0, t.w, t.h);
      gl.clearColor(0.02, 0.03, 0.06, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      // every asset material is doubleSided; culling would drop the road's top face
      gl.disable(gl.CULL_FACE);
      const p = this.sceneProg;
      gl.useProgram(p.p);
      gl.uniformMatrix4fv(p.u.uViewProj, false, camera.viewProj);
      gl.uniform3fv(p.u.uCamPos, camera.pos);
      gl.uniform3fv(p.u.uSunDir, camera.sunDir);
      gl.uniform3fv(p.u.uSunColor, camera.sunColor);
      gl.uniform3fv(p.u.uSkyColor, camera.skyColor);
      gl.uniform3fv(p.u.uGroundColor, camera.groundColor);
      gl.uniform3fv(p.u.uNeonA, camera.neonA);
      gl.uniform3fv(p.u.uNeonB, camera.neonB);
      gl.uniform1f(p.u.uFogDensity, camera.fog);
      gl.uniform1f(p.u.uTime, camera.time);
      gl.uniform1f(p.u.uHeadlight, camera.headlight);
      gl.uniform3fv(p.u.uCarPos, camera.carPos);
      gl.uniform3fv(p.u.uCarDir, camera.carDir);
      gl.uniformMatrix4fv(p.u.uModel, false, this.identity);
      gl.uniform3fv(p.u.uOffset, this._zero);
      this.stats.draws = 0;
      this.stats.tris = 0;
    }

    drawMesh(mesh, alpha, model, offset) {
      if (!mesh) return;
      const gl = this.gl;
      const u = this.sceneProg.u;
      if (model) gl.uniformMatrix4fv(u.uModel, false, model);
      else if (this._modelDirty) gl.uniformMatrix4fv(u.uModel, false, this.identity);
      if (offset) gl.uniform3fv(u.uOffset, offset);
      else if (this._offsetDirty) gl.uniform3fv(u.uOffset, this._zero);
      this._modelDirty = !!model;
      this._offsetDirty = !!offset;
      gl.bindVertexArray(mesh.vao);
      if (alpha !== undefined && alpha !== null) {
        gl.uniform1f(u.uAlpha, Math.max(0, Math.min(1, alpha)));
        if (alpha < 1) {
          gl.enable(gl.BLEND);
          gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
          gl.depthMask(false);
        }
      }
      gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
      if (alpha !== undefined && alpha !== null) {
        gl.uniform1f(u.uAlpha, 1.0);
        if (alpha < 1) {
          gl.disable(gl.BLEND);
          gl.depthMask(true);
        }
      }
      this.stats.draws++;
      this.stats.tris += mesh.count / 3;
    }

    /* convenience drawing with a fresh model matrix */
    model(x, y, z, yaw, pitch, roll, scale) {
      const m = new Float32Array(16);
      const cy = Math.cos(yaw), sy = Math.sin(yaw);
      const cp = Math.cos(pitch || 0), sp = Math.sin(pitch || 0);
      const cr = Math.cos(roll || 0), sr = Math.sin(roll || 0);
      const s = scale === undefined ? 1 : scale;
      // columns: forward(local +X), up(local +Y), right(local +Z)
      // base: forward -> (sin yaw, 0, cos yaw), up -> +Y, right -> (cos yaw, 0, -sin yaw)
      // pitch rotates about right axis, roll about forward axis
      const fx = sy * cp, fy = -sp, fz = cy * cp;
      const rx = cy * cr - sy * sp * sr, ry = cp * sr, rz = -sy * cr - cy * sp * sr;
      const ux = -cy * sr - sy * sp * cr, uy = cp * cr, uz = sy * sr - cy * sp * cr;
      m[0] = fx * s; m[1] = fy * s; m[2] = fz * s; m[3] = 0;
      m[4] = ux * s; m[5] = uy * s; m[6] = uz * s; m[7] = 0;
      m[8] = rx * s; m[9] = ry * s; m[10] = rz * s; m[11] = 0;
      m[12] = x; m[13] = y; m[14] = z; m[15] = 1;
      return m;
    }

    endScene(opts) {
      const gl = this.gl;
      const t = this.targets;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      // bloom bright pass
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.bindVertexArray(this.emptyVao);
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.bloomFboA);
      gl.viewport(0, 0, t.bw, t.bh);
      gl.useProgram(this.brightProg.p);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, t.sceneTex);
      gl.uniform1i(this.brightProg.u.uTex, 0);
      gl.uniform1f(this.brightProg.u.uThreshold, 1.15);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      // separarable blur, two passes x2
      gl.useProgram(this.blurProg.p);
      gl.uniform1i(this.blurProg.u.uTex, 0);
      for (let i = 0; i < 2; i++) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, t.bloomFboB);
        gl.bindTexture(gl.TEXTURE_2D, t.bloomTexA);
        gl.uniform2f(this.blurProg.u.uDir, 1.0 / t.bw, 0);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.bindFramebuffer(gl.FRAMEBUFFER, t.bloomFboA);
        gl.bindTexture(gl.TEXTURE_2D, t.bloomTexB);
        gl.uniform2f(this.blurProg.u.uDir, 0, 1.0 / t.bh);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      // composite to screen
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      gl.useProgram(this.compProg.p);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, t.sceneTex);
      gl.uniform1i(this.compProg.u.uScene, 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, t.bloomTexA);
      gl.uniform1i(this.compProg.u.uBloom, 1);
      gl.uniform1f(this.compProg.u.uBloomStrength, G.debugBloom === undefined ? opts.bloomStrength : G.debugBloom);
      gl.uniform1f(this.compProg.u.uExposure, G.debugExposure === undefined ? opts.exposure * 0.92 : G.debugExposure);
      gl.uniform1f(this.compProg.u.uTime, opts.time);
      gl.uniform1f(this.compProg.u.uDamage, opts.damage);
      gl.uniform1f(this.compProg.u.uSpeedBlur, opts.speedBlur);
      gl.uniform1f(this.compProg.u.uFlash, opts.flash);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
  }

  G.Renderer = Renderer;
  G.SHADERS = { SCENE_FS };
})(window.G = window.G || {});
