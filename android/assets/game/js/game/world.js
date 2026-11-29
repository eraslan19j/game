/* EMİR DRIVE - world: endless neon street, tiles, traffic, sky, rain */
(function (G) {
  'use strict';
  const { M } = G;

  const TILE = 100;          // glb tile length in metres (+Z)
  const LANE = 3.6;          // lane width
  const LANES = [-1.5 * LANE, -0.5 * LANE, 0.5 * LANE, 1.5 * LANE];

  class World {
    constructor(game) {
      this.game = game;
      this.rain = new Rain(1200);
      this.time = 0;
      this.speed = 0;
      this.distance = 0;
      this.tiles = [];
      this.props = [];
      this.lanes = LANES;
      this.curvature = 0;      // lateral drift of the road centre at the player
      this.curveVel = 0;
      this.nextCurve = 6;
      this.targetCurve = 0;
      this.bg = { far: -1, street: -1 };
      // the strip has to exist before the first reset(), otherwise the menu
      // (which never calls reset) has no road to draw
      this.seedTiles();
    }

    /* the strip must also cover a little road BEHIND the camera, otherwise the
       bottom of the frame falls through to the clear colour */
    seedTiles() {
      this.tiles = [];
      for (let i = 0; i < 8; i++) this.tiles.push({ z: -i * TILE, idx: i });
    }

    async load() {
      const g = this.game;
      const [far, street] = await Promise.all([
        g.loadGLB('assets/env_far.glb'),
        g.loadGLB('assets/env_street.glb')
      ]);
      this.bg.far = g.upload(far);
      this.bg.street = g.upload(street);
      this.tiles = [];
      for (let i = 0; i < 7; i++) this.tiles.push({ z: -i * TILE, idx: i });

    }

    reset() {
      this.speed = 0;
      this.distance = 0;
      this.curvature = 0;
      this.curveVel = 0;
      this.targetCurve = 0;
      this.nextCurve = 8;
      this.seedTiles();
      this.time = 0;
    }

    update(dt) {
      this.time += dt;
      const g = this.game;
      this.speed = M.damp(this.speed, g.car.speed, 3.0, dt);
      const dz = this.speed * dt;
      this.distance += dz;
      for (const t of this.tiles) {
        t.z += dz;
        if (t.z > TILE) t.z -= TILE * this.tiles.length;
      }
      // curved road: gently sway the centre laterally
      this.nextCurve -= dt;
      if (this.nextCurve <= 0) {
        this.nextCurve = M.rand(7, 14);
        this.targetCurve = M.rand(-7.5, 7.5);
        if (Math.random() < 0.25) this.targetCurve = 0;
      }
      const k = 0.55;
      this.curveVel = M.damp(this.curveVel, (this.targetCurve - this.curvature) * k, 1.6, dt);
      this.curvature += this.curveVel * dt;
      this.curvature = M.clamp(this.curvature, -9, 9);
      this.rain.update(dt, this.speed);
    }

    /* road centre x at a given distance ahead of the player (0 = at the car) */
    centerAt(ahead) {
      return this.curvature * M.clamp(1 - ahead / 260, -1.4, 1) +
        Math.sin((this.distance + ahead) * 0.004) * 0.5;
    }

    laneX(lane, z) {
      const ahead = -z;             // z is negative in front of the player
      return this.centerAt(ahead) + LANES[lane];
    }

    draw(cam) {
      const g = this.game;
      const r = g.renderer;
      // far backdrop sits next to the player and never scrolls
      if (g.meshes.envFar && !G.noFar) r.drawMesh(g.meshes.envFar, 1);
      // tiled street: each copy of the 100 m strip is shifted along Z
      const m = g.meshes.street;
      if (m) {
        const off = new Float32Array(3);
        for (const t of this.tiles) {
          off[0] = 0; off[1] = 0; off[2] = t.z;
          r.drawMesh(m, 1, null, off);
        }
      }
    }

    /* nearest lane helper for traffic + collision */
    playerLane() {
      const g = this.game;
      const x = g.car.x;
      let best = 0, bd = 1e9;
      for (let i = 0; i < LANES.length; i++) {
        const d = Math.abs(this.centerAt(0) + LANES[i] - x);
        if (d < bd) { bd = d; best = i; }
      }
      return best;
    }
  }

  /* --------------------------------------------------------------- rain --- */
  class Rain {
    constructor(count) {
      this.count = count;
      this.drops = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        this.drops[i * 3] = M.rand(-30, 30);
        this.drops[i * 3 + 1] = M.rand(0, 22);
        this.drops[i * 3 + 2] = M.rand(-120, 20);
      }
      this.wind = 0.0;
    }
    update(dt, speed) {
      const v = 26 + speed * 0.6;
      for (let i = 0; i < this.count; i++) {
        const o = i * 3;
        this.drops[o + 1] -= v * dt;
        this.drops[o + 2] += speed * dt * 0.9;
        this.drops[o] += this.wind * dt;
        if (this.drops[o + 1] < 0) {
          this.drops[o + 1] = 22;
          this.drops[o] = M.rand(-30, 30);
        }
        if (this.drops[o + 2] > 20) this.drops[o + 2] -= 140;
      }
    }
  }

  G.World = World;
  G.WorldConst = { TILE, LANE, LANES };
})(window.G = window.G || {});
