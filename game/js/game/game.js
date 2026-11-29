/* EMİR DRIVE - main game loop, camera, input, state machine, save data */
(function (G) {
  'use strict';
  const { M, WorldConst } = G;

  const SAVE_KEY = 'emirdrive.save.v1';


  const UPGRADES = [
    { id: 'engine', name: 'MOTOR / TURBO', cost: 1200, desc: 'daha yüksek son hız' },
    { id: 'grip', name: 'YARIŞ LASTİĞİ', cost: 900, desc: 'daha iyi yol tutuş' },
    { id: 'armor', name: 'GÖVDE ZIRHI', cost: 1500, desc: 'daha az hasar' },
    { id: 'boost', name: 'NITRO TANKI', cost: 1100, desc: 'daha uzun turbo' }
  ];

  class Game {
    constructor(canvas, hudCanvas) {
      this.canvas = canvas;
      this.hudCanvas = hudCanvas;
      this.state = 'menu';
      this.time = 0;
      this.score = 0;
      this.distance = 0;
      this.coins = 0;
      this.combo = 0;
      this.comboTimer = 0;
      this.difficulty = 0;
      this.flash = 0;
      this.palette = {
        smoke: [0.34, 0.37, 0.43],
        dust: [0.35, 0.33, 0.30]
      };
      this.save = { best: { score: 0, distance: 0, rank: 'ROOKIE' }, coins: 0, upgrades: {}, carName: 'SUPERSPEED GT', bought: true };
      this.best = this.save.best;
      this.upgrades = UPGRADES;
      this.input = { left: false, right: false, up: true, down: false, drift: false, boost: false };
      this.meshes = {};
      this.loaded = false;
    }

    /* ------------------------------------------------------------- boot -- */
    loadSave() {
      try {
        const raw = localStorage.getItem(SAVE_KEY);
        if (raw) Object.assign(this.save, JSON.parse(raw));
      } catch (e) { /* ignore corrupt saves */ }
      this.best = this.save.best || { score: 0, distance: 0, rank: 'ROOKIE' };
      this.coins = this.save.coins || 0;
    }

    persist() {
      this.save.best = this.best;
      this.save.coins = this.coins;
      try { localStorage.setItem(SAVE_KEY, JSON.stringify(this.save)); } catch (e) { /* full */ }
    }

    async boot() {
      this.loadSave();
      this.renderer = new G.Renderer(this.canvas);
      this.hud = new G.HUD(this, this.hudCanvas);
      this.world = new G.World(this);
      this.car = new G.Car(this);
      this.traffic = new G.Traffic(this);
      this.fx = new G.FX(this);
      this.camera = new Camera(this);
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.resize();
      window.addEventListener('resize', () => this.resize());
      this.bindInput();
      await this.loadAssets();
      this.traffic.reset();
      this.loaded = true;
      this.loop(0);
    }

    async loadAssets() {
      const list = [
        ['assets/car.glb', 'car'],
        ['assets/env_street.glb', 'street'],
        ['assets/env_far.glb', 'envFar']
      ];
      const loaded = {};
      for (const [url, key] of list) {
        try {
          loaded[key] = await this.loadGLB(url);
        } catch (e) {
          console.warn('asset missing', url, e && e.message);
        }
      }
      this.raw = loaded;
      if (loaded.car) this.meshes.car = this.upload(loaded.car);
      if (loaded.street) this.meshes.street = this.upload(loaded.street);
      if (loaded.envFar) this.meshes.envFar = this.upload(loaded.envFar);
      try {
        const ai = await this.loadGLB('assets/car_ai.glb');
        this.meshes.carAI = this.upload(ai);
      } catch (e) { /* rival is optional */ }

      const MG = G.MeshGen;
      this.meshes.sedan = this.uploadData(MG.trafficCar([0.55, 0.57, 0.60], 'sedan'));
      this.meshes.truck = this.uploadData(MG.trafficCar([0.30, 0.10, 0.10], 'truck'));
      this.meshes.cone = this.uploadData(MG.cone());
      this.meshes.barrier = this.uploadData(MG.barrier());
      this.meshes.pickupBoost = this.uploadData(MG.pickup('boost'));
      this.meshes.pickupRepair = this.uploadData(MG.pickup('repair'));
      this.meshes.particle = this.uploadData(MG.smokeQuad());
    }

    loadGLB(url) {
      return fetch(url).then((r) => {
        if (!r.ok && r.status && r.status >= 400) throw new Error('http ' + r.status);
        return r.arrayBuffer();
      }).then((buf) => G.GLTF.loadGLB(buf));
    }

    upload(data) {
      return this.renderer.makeMesh(data.vertices, data.count);
    }

    uploadData(vertices) {
      return this.renderer.makeMesh(vertices, vertices.length / 15);
    }

    resize() {
      const w = window.innerWidth || 960;
      const h = window.innerHeight || 540;
      this.width = w; this.height = h;
      this.renderer.pixelRatio = this.dpr;
      this.renderer.resize(w, h);
      this.hud.resize(w, h);
    }

    /* ------------------------------------------------------------ input -- */
    bindInput() {
      const el = this.canvas;
      const keyMap = {
        ArrowLeft: 'left', KeyA: 'left',
        ArrowRight: 'right', KeyD: 'right',
        ArrowUp: 'up', KeyW: 'up',
        ArrowDown: 'down', KeyS: 'down',
        Space: 'drift', ShiftLeft: 'boost', ShiftRight: 'boost', KeyK: 'drift', KeyJ: 'boost'
      };
      window.addEventListener('keydown', (e) => {
        if (keyMap[e.code]) { this.input[keyMap[e.code]] = true; e.preventDefault(); }
        if (e.code === 'Escape' || e.code === 'KeyP') this.togglePause();
        if (e.code === 'Enter') this.onAction('menuStart');
      });
      window.addEventListener('keyup', (e) => {
        if (keyMap[e.code]) { this.input[keyMap[e.code]] = false; e.preventDefault(); }
      });

      const pointer = (ev) => {
        const rect = el.getBoundingClientRect();
        const x = (ev.clientX - rect.left) * (this.width / rect.width);
        const y = (ev.clientY - rect.top) * (this.height / rect.height);
        return { x, y };
      };
      const held = new Map();
      const down = (ev) => {
        ev.preventDefault();
        const p = pointer(ev);
        const id = this.hud.hit(p.x, p.y);
        if (id) {
          if (id.startsWith('up:')) this.buyUpgrade(id.slice(3));
          else this.onAction(id);
          held.set(ev.pointerId, null);
          return;
        }
        held.set(ev.pointerId, {
          start: p, x: p.x, y: p.y,
          brakeArea: this.state === 'race' && p.y > this.height * 0.74 &&
            p.x > this.width * 0.30 && p.x < this.width * 0.70
        });
        this.syncTouch();
      };
      const move = (ev) => {
        const h = held.get(ev.pointerId);
        if (!h) return;
        const p = pointer(ev);
        h.x = p.x; h.y = p.y;
        h.dx = (p.x - h.start.x) / (this.width * 0.18);
        this.syncTouch();
      };
      const up = (ev) => {
        held.delete(ev.pointerId);
        this.syncTouch();
      };
      if (el.addEventListener) {
        el.addEventListener('pointerdown', down, { passive: false });
        el.addEventListener('pointermove', move, { passive: false });
        el.addEventListener('pointerup', up);
        el.addEventListener('pointercancel', up);
      }
      window.addEventListener('pointerdown', (ev) => {
        if (ev.target !== el) return;
        down(ev);
      });
      window.addEventListener('pointerup', up);
      this._touch = held;
    }

    syncTouch() {
      // touch/joystick input -> steering + brake flags (keyboard still works)
      let left = false, right = false, brake = false;
      for (const h of this._touch.values()) {
        if (!h) continue;
        if (h.dx !== undefined) {
          if (h.dx < -0.12) left = true;
          if (h.dx > 0.12) right = true;
        }
        if (h.brakeArea) brake = true;
      }
      this.touchLeft = left;
      this.touchRight = right;
      this.touchBrake = brake;
    }

    onAction(id) {
      if (G.Sound) { G.Sound.resume(); G.Sound.ui(); }
      this.hud.pressed[id] = true;
      setTimeout(() => { this.hud.pressed[id] = false; }, 160);
      if (id === 'menuStart' && this.state === 'menu') this.startRace();
      else if (id === 'resume' && this.state === 'paused') this.state = 'race';
      else if (id === 'restart' && (this.state === 'paused' || this.state === 'over')) this.startRace();
      else if (id === 'garage') this.state = this.state === 'garage' ? 'race' : 'garage';
      else if (id === 'shop' && this.state === 'menu') this.state = 'garage';
      else if (id === 'help' && this.state === 'menu') { this.state = 'help'; G.Sound && G.Sound.ui(); }
      else if (id === 'close' && this.state === 'help') this.state = 'menu';
      else if (id === 'close' && this.state === 'garage') this.state = (this._wasRace ? 'race' : 'menu');
      else if (id === 'pause' && this.state === 'race') this.togglePause();
      else if (id === 'exit' && typeof AndroidHost !== 'undefined') AndroidHost.exit();
      else if (id === 'mute') {
        const m = G.Sound ? G.Sound.toggleMute() : false;
        this.hud.toast(m ? 'SES KAPALI' : 'SES AÇIK', '#39e6ff');
      }
    }

    togglePause() {
      if (this.state === 'race') this.state = 'paused';
      else if (this.state === 'paused') this.state = 'race';
    }

    buyUpgrade(id) {
      if (this.save.upgrades[id]) return;
      const u = UPGRADES.find((x) => x.id === id);
      if (!u) return;
      if (this.coins < u.cost) { this.hud.toast('YETERSİZ KREDİ', '#ff3b57'); return; }
      this.coins -= u.cost;
      this.save.upgrades[id] = true;
      this.applyUpgrades();
      this.persist();
      this.hud.toast(u.name + ' AÇILDI', '#52ff6e');
    }

    applyUpgrades() {
      const u = this.save.upgrades || {};
      // upgrades feed the physical model, not display numbers
      G.CarPhys.powerScale = u.engine ? 1.18 : 1.0;
      G.CarPhys.gripScale = u.grip ? 1.12 : 1.0;
      G.CarPhys.muRear = (u.grip ? 1.16 : 1.05);
      G.CarPhys.boostCapacity = u.boost ? 1.45 : 1.0;
      G.CarPhys.boostForce = u.boost ? 6400 : 5200;
    }

    /* ------------------------------------------------------------ states -- */
    startRace() {
      this._wasRace = true;
      this.state = 'race';
      this.score = 0;
      this.distance = 0;
      this.combo = 0;
      this.comboTimer = 0;
      this.difficulty = 0;
      this.elapsed = 0;
      this._bestBeaten = false;
      this.car.reset();
      this.world.reset();
      this.traffic.reset();
      this.fx.reset();
      this.applyUpgrades();
      this.camera.reset();
      this.hud.toast('GAZLA!', '#39e6ff');
      if (G.Sound) { G.Sound.resume(); G.Sound.start(); }
    }

    gameOver() {
      if (G.Sound) G.Sound.gameOver();
      if (this.state !== 'race') return;
      this.state = 'over';
      const gained = Math.max(50, Math.floor(this.score * 0.06));
      this.coins += gained;
      if (this.score > (this.best.score || 0)) {
        this.best.score = Math.floor(this.score);
        this.best.distance = Math.floor(this.distance);
        this.best.rank = this.rankFor(this.score);
      }
      this.persist();
      this.hud.toast('+' + M.formatScore(gained) + ' KREDİ', '#ffd34d');
    }

    rankFor(score) {
      if (score > 120000) return 'LEGEND';
      if (score > 70000) return 'PRO';
      if (score > 35000) return 'STREET KING';
      if (score > 15000) return 'RACER';
      return 'ROOKIE';
    }

    updateSound(dt) {
      const S = G.Sound;
      if (!S || !S.ready) return;
      const c = this.car;
      const racing = this.state === 'race' || this.state === 'paused';
      S.engine(c ? c.speed : 0, racing && (this.input.up || this.touchBrake !== true), c ? c.boosting : false, racing);
      const slip = c ? Math.min(1, Math.abs(c.drift) * 1.4 + (c.slide || 0)) : 0;
      S.skid(this.state === 'race' ? slip : 0);
    }

    update(dt) {
      this.time += dt;
      const racing = this.state === 'race';
      // blend touch and keyboard input
      const inp = this.input;
      const merged = {
        left: inp.left || this.touchLeft,
        right: inp.right || this.touchRight,
        up: racing ? true : inp.up,
        down: inp.down,
        drift: inp.drift || (this._touch ? [...this._touch.values()].some((h) => h && h.drift) : false),
        boost: inp.boost
      };
      this.inputActive = merged;

      if (racing) {
        this.elapsed += dt;
        this.difficulty = Math.min(1, this.elapsed / 180);
        this.car.update(dt, merged);
        this.world.update(dt);
        this.traffic.update(dt);
        this.fx.update(dt);
        this.distance += this.car.speed * dt;
        // score grows with speed, drifts and combo
        const kmh = this.car.speedKmh;
        let rate = (kmh / 60) * (1 + this.car.drift * 2.2) * (1 + this.combo * 0.15);
        if (this.car.boosting) rate *= 1.4;
        this.score += rate * dt * 10;
        if (!this._bestBeaten && this.best.score > 0 && this.score > this.best.score) {
          this._bestBeaten = true;
          this.hud.toast('YENİ REKOR!', '#ffd34d');
        }
        if (this.car.drift > 0.55 && this.car.speed > 20) {
          this.comboTimer += dt;
          if (this.comboTimer > 1.2) { this.combo++; this.comboTimer = 0; if (this.combo % 3 === 0) this.hud.toast('KOMBO x' + (1 + this.combo), '#52ff6e'); }
        } else {
          this.comboTimer = Math.max(0, this.comboTimer - dt * 1.4);
          if (this.comboTimer <= 0) this.combo = Math.max(0, this.combo - dt * 2);
        }
        this.flash = Math.max(0, this.flash - dt * 1.5);
        // touch brake is folded into the input the car model already sees
        merged.down = merged.down || !!this.touchBrake;
        // slow fuel-style timer pressure: rival catches up
        if (this.traffic.ai && this.traffic.ai.z > -12) this.traffic.ai.z = -14;
      } else if (this.state === 'over' || this.state === 'paused' || this.state === 'garage') {
        this.car.update(dt, { left: false, right: false, up: false, down: false, drift: false, boost: false });
        this.world.update(dt);
        this.camera.update(dt);
      } else {
        // menu: the car idles with a slow auto-drive for the demo showreel
        this.car.update(dt, { left: false, right: false, up: true, down: false, drift: false, boost: false });
        this.car.speed = Math.min(this.car.speed, 30);
        this.world.update(dt);
        this.traffic.update(dt);
        this.fx.update(dt);
        this.camera.update(dt);
      }
      if (racing || this.state === 'paused' || this.state === 'over') this.camera.update(dt);
      this.updateSound(dt);
    }

    render(dt) {
      const r = this.renderer;
      const cam = this.camera;
      cam.buildMatrices(this);
      r.beginScene(cam.uniforms(this));
      if (!G.only || G.only === 'world') this.world.draw(cam);
      if (!G.only || G.only === 'car') this.drawCar();
      if (!G.only || G.only === 'traffic') this.traffic.draw(r, cam);
      if (!G.only || G.only === 'fx') this.fx.draw(r);
      r.endScene({
        bloomStrength: this.state === 'race' ? 0.9 + this.car.boost * 0.2 : 0.85,
        exposure: this.state === 'over' ? 0.7 : 1.05,
        time: this.time,
        damage: this.state === 'over' ? 0.9 : (1 - this.car.hp / 100) * 0.75 + this.hud.damageFlash * 0.4,
        speedBlur: this.state === 'race' ? M.clamp((this.car.speed - 30) / 60, 0, 1) : 0,
        flash: this.hud.damageFlash * 0.55,
        particles: this.fx.count
      });
    }

    drawCar() {
      const car = this.car;
      const r = this.renderer;
      const body = this.meshes.car;
      if (!body) return;
      const z = -1.0;
      // nose points -Z: forward = (+X in model) rotated by PI
      const yaw = Math.PI + M.clamp(car.yaw, -0.9, 0.9);
      const bob = Math.sin(this.time * 18) * 0.012 * (car.speed / 80) - car.suspension;
      // body roll and dive/squat come straight from the physics load transfer
      const m = r.model(car.x, 0.02 + bob, z, yaw, car.pitch, car.roll, 1);
      r.drawMesh(body, 1, m, 0);
    }

    loop(ts) {
      if (G.headless) return;   // the offline checker drives the loop itself
      const now = ts || 0;
      if (this._last === undefined) this._last = now;
      let dt = (now - this._last) / 1000;
      this._last = now;
      if (!(dt > 0)) dt = 1 / 60;
      dt = Math.min(dt, 1 / 20);
      try {
        this.update(dt);
        this.render(dt);
        this.hud.beginFrame();
        this.hud.draw(dt);
      } catch (err) {
        console.error('frame error', err);
      }
      const raf = window.requestAnimationFrame;
      raf((t) => this.loop(t));
    }
  }

  /* ------------------------------------------------------------- camera -- */
  class Camera {
    constructor(game) {
      this.game = game;
      this.pos = [0, 3.0, 9.0];
      this.look = [0, 1.0, -12];
      this.fov = 68 * Math.PI / 180;
      this.shake = 0;
      this.roll = 0;
      this.view = new Float32Array(16);
      this.proj = new Float32Array(16);
      this.viewProj = new Float32Array(16);
      this.up = [0, 1, 0];
      this.reset();
    }

    reset() {
      this.pos = [0, 3.0, 9.0];
      this.look = [0, 1.0, -12];
      this.shake = 0;
      this.roll = 0;
      this.zoom = 0;
    }

    update(dt) {
      const g = this.game;
      const car = g.car;
      const mode = g.state;
      let targetX, targetY, targetZ, lookX, lookY, lookZ, fovT;
      if (mode === 'garage') {
        // static three-quarter showroom shot, car sits right of the panel
        targetX = car.x + 6.0; targetY = 2.30; targetZ = -7.4;
        lookX = car.x + 2.2; lookY = 0.80; lookZ = -0.4;
        fovT = 44 * Math.PI / 180;
      } else if (mode === 'menu') {
        // slow arc behind the car: a full orbit used to swing the car out of
        // frame (and behind the menu panel), so the phase is clamped
        // slow sway around a fixed three-quarter framing; the look point sits
        // AHEAD of the car on the -z side, which pushes the hero car into the
        // right half of the frame so the left-hand menu column stays readable
        // the look point sits to the LEFT of the car, which pushes the hero
        // into the right third and keeps the left-hand menu column clear
        const a = Math.sin(g.time * 0.42) * 0.8;
        targetX = car.x + 3.0 + Math.sin(a) * 0.9;
        targetY = 1.62;
        targetZ = car.z + 7.1 - Math.cos(a) * 0.5;
        lookX = car.x - 0.9;
        lookY = 0.78;
        lookZ = car.z + 2.5;
        fovT = 42 * Math.PI / 180;
      } else {
        const speedK = M.clamp(Math.abs(car.speed) / 70, 0, 1);
        // the chase cam trails the *course* (where the car is going), not the
        // body heading: during a drift the camera stays behind the travel
        // direction and the car sits at an angle in frame - the CarX look
        const course = car.course || 0;
        targetX = car.x - Math.sin(course) * 2.0;
        targetY = 2.35 + speedK * 0.25;
        targetZ = 5.9 + speedK * 1.2;
        lookX = car.x + Math.sin(course) * 10;
        lookY = 1.05;
        lookZ = -16;
        fovT = (58 + speedK * 9 + (car.boosting ? 5 : 0)) * Math.PI / 180;
      }
      const k = mode === 'menu' || mode === 'garage' ? 2.5 : 7.5;
      this.pos[0] = M.damp(this.pos[0], targetX, k, dt);
      this.pos[1] = M.damp(this.pos[1], targetY, k * 0.7, dt);
      this.pos[2] = M.damp(this.pos[2], targetZ, k, dt);
      this.look[0] = M.damp(this.look[0], lookX, 5, dt);
      this.look[1] = M.damp(this.look[1], lookY, 5, dt);
      this.look[2] = M.damp(this.look[2], lookZ, 5, dt);
      this.fov = M.damp(this.fov, fovT, 3, dt);
      this.shake = M.damp(this.shake, car.shake * 0.5 + (car.boosting ? 0.12 : 0) + (car.offroad ? 0.25 : 0), 6, dt);
      this.roll = M.damp(this.roll, -(car.roll || 0) * 0.55 - (car.yaw || 0) * 0.05, 5, dt);
    }

    buildMatrices(game) {
      const aspect = (game.width || 16) / (game.height || 9);
      const sh = this.shake;
      const sx = (Math.random() - 0.5) * sh * 0.35;
      const sy = (Math.random() - 0.5) * sh * 0.30;
      const eye = [this.pos[0] + sx, this.pos[1] + sy, this.pos[2]];
      const target = [this.look[0], this.look[1], this.look[2]];
      const up = [Math.sin(this.roll), Math.cos(this.roll), 0];
      G.mat4.perspective(this.proj, this.fov, aspect, 0.3, 420);
      G.mat4.lookAt(this.view, eye, target, up);
      G.mat4.multiply(this.viewProj, this.proj, this.view);
      this.eye = eye;
    }

    uniforms(game) {
      const car = game.car;
      const garage = game.state === 'garage';
      const menu = game.state === 'menu' || garage;
      return {
        viewProj: this.viewProj,
        pos: new Float32Array(this.eye),
        sunDir: new Float32Array(garage ? [0.30, 0.72, 0.62]
          : (menu ? [0.55, 0.62, 0.58] : [-0.62, 0.20, -0.75])),
        // (duplicates below document the shared defaults; the per-mode values win)
        groundColor: new Float32Array([0.014, 0.012, 0.016]),
        neonB: new Float32Array([0.03, 0.34, 0.62]),
        fog: 0.0092,
        time: game.time,
        headlight: garage ? 0.0 : (menu ? 0.55 : 1.0),
        // the menu doubles as a showroom: brighter key light and headlights on
        sunColor: new Float32Array(garage ? [3.10, 2.15, 1.55]
          : (menu ? [1.45, 1.42, 1.55] : [0.95, 0.46, 0.24])),
        skyColor: new Float32Array(garage ? [0.30, 0.34, 0.48]
          : (menu ? [0.095, 0.125, 0.225] : [0.030, 0.044, 0.090])),
        neonA: new Float32Array(garage ? [0.80, 0.22, 1.05] : (menu ? [0.55, 0.10, 0.80] : [0.42, 0.06, 0.62])),
        carPos: new Float32Array([car.x, 0.75, -1.0]),
        carDir: new Float32Array([-Math.sin(car.yaw) * 0.0, -0.06, -1.0])
      };
    }
  }

  /* ---------------------------------------------------------------- boot -- */
  G.Game = Game;
  G.Camera = Camera;

  G.boot = function () {
    const canvas = document.getElementById('gl');
    const hud = document.getElementById('hud');
    const game = new Game(canvas, hud);
    G.instance = game;
    game.boot().then(() => {
      const splash = document.getElementById('splash');
      if (splash) splash.style.display = 'none';
    }).catch((e) => {
      console.error('boot failed', e);
      const splash = document.getElementById('splash');
      if (splash) splash.textContent = 'HATA: ' + (e && e.message ? e.message : e);
    });
  };

  /* test hooks for the offline renderer */
  G.Test = {
    step(dt) {
      const g = G.instance;
      g.update(dt);
      g.render(dt);
      g.hud.beginFrame();
      g.hud.draw(dt);
    },
    advance(dt) {
      const g = G.instance;
      g.update(dt);
    },
    renderOnce() {
      const g = G.instance;
      g.render(1 / 60);
      g.hud.beginFrame();
      g.hud.draw(1 / 60);
    },
    act(id) { G.instance.onAction(id); },
    press(key, val) { if (G.instance.input) G.instance.input[key] = !!val; },
    state() {
      const g = G.instance;
      return {
        particles: g.fx ? g.fx.parts.length : 0,
        hp: g.car ? Math.round(g.car.hp) : 0,
        bloom: g.renderer ? (g.renderer.stats.bloom || 0) : 0,
        screen: g.state,
        speed: g.car.speed,
        score: g.score,
        draws: g.renderer.stats.draws,
        tris: Math.round(g.renderer.stats.tris),
        car: g.car.telemetry()
      };
    },
    game() { return G.instance; }
  };
})(window.G = window.G || {});
