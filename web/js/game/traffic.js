/* EMİR DRIVE - traffic, AI opponent, obstacles and pickups */
(function (G) {
  'use strict';
  const { M, WorldConst } = G;
  const LANES = WorldConst.LANES;

  const TYPES = {
    sedan: { w: 1.9, h: 1.45, d: 4.4, colors: [[0.55, 0.58, 0.62], [0.08, 0.09, 0.12], [0.5, 0.06, 0.06], [0.75, 0.72, 0.66], [0.10, 0.16, 0.30]] },
    van: { w: 2.1, h: 2.25, d: 5.4, colors: [[0.85, 0.85, 0.88], [0.12, 0.12, 0.14], [0.1, 0.22, 0.32]] },
    truck: { w: 2.5, h: 3.2, d: 9.0, colors: [[0.16, 0.18, 0.22], [0.35, 0.10, 0.08]] },
    cone: { w: 0.55, h: 0.85, d: 0.55, colors: [[1.0, 0.32, 0.05]] },
    barrier: { w: 3.2, h: 1.1, d: 0.7, colors: [[0.95, 0.55, 0.05]] },
    boost: { w: 1.0, h: 1.0, d: 1.0, colors: [[0.1, 0.9, 1.0]] },
    repair: { w: 1.0, h: 1.0, d: 1.0, colors: [[0.2, 1.0, 0.35]] }
  };

  class Traffic {
    constructor(game) {
      this.game = game;
      this.items = [];
      this.spawnTimer = 0;
      this.ai = null;
    }

    reset() {
      this.items = [];
      this.spawnTimer = 0.5;
      this.ai = {
        x: LANES[0], z: -46, lane: 0, speed: 46, phase: 0,
        crashOut: false, color: [0.55, 0.05, 0.5]
      };
    }

    update(dt) {
      const g = this.game;
      const car = g.car;
      const world = g.world;
      const ds = car.speed * dt;
      const speedScale = 1 + g.difficulty * 0.25;

      // move with the world
      for (const it of this.items) {
        it.z += ds - it.v * dt;      // it.v = own speed (oncoming is negative)
        it.anim = (it.anim || 0) + dt;
        if (it.type === 'boost' || it.type === 'repair') it.z += 0;
      }

      // spawn
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        this.spawnTimer = M.rand(0.30, 0.75) / speedScale;
        this.spawn();
      }

      // cull
      this.items = this.items.filter((it) => it.z < 26 && !it.hit);

      // collisions with the player
      const cw = 1.05, cd = 2.3;
      for (const it of this.items) {
        const dz = it.z - car.z;
        const dx = it.x - car.x;
        const halfD = (it.d + 2.3 * 2) * 0.5 * 0.55;
        const halfW = (it.w + 2.1) * 0.5 * 0.55;
        if (Math.abs(dz) < halfD && Math.abs(dx) < halfW) {
          if (it.type === 'boost') {
            car.boost = Math.min(1, car.boost + 0.34);
            it.hit = true;
            g.fx.pickup(it.x, -it.z, [0.2, 0.9, 1.0]);
            if (G.Sound) G.Sound.nitro();
            g.hud.toast('TURBO +', '#3ee8ff');
            g.score += 120;
          } else if (it.type === 'repair') {
            car.repair(22);
            it.hit = true;
            g.fx.pickup(it.x, -it.z, [0.3, 1.0, 0.4]);
            if (G.Sound) G.Sound.repair();
            g.hud.toast('ONARIM +22', '#59ff7a');
            g.score += 90;
          } else if (it.type === 'cone') {
            it.hit = true;
            car.speed *= 0.94;
            car.damage(2);
            g.fx.debris(it.x, -it.z, it.color);
            g.combo = 0;
            g.score += 20;
          } else {
            it.hit = true;
            const impact = Math.abs(it.v) + car.speed * 0.5;
            car.speed *= 0.55;
            car.damage(Math.min(45, 8 + impact * 0.5));
            g.fx.debris(it.x, -it.z, it.color);
            g.combo = 0;
            if (it.type === 'truck') car.damage(10);
          }
        }
      }

      // AI rival
      const ai = this.ai;
      if (ai) {
        const relX = world.centerAt(0) + LANES[ai.lane] - car.x;
        ai.phase += dt;
        // the rival weaves through lanes and keeps a lead
        if (Math.abs(ai.z - car.z) < 18 && Math.random() < dt * 0.8) {
          ai.lane = M.clamp(ai.lane + (Math.random() < 0.5 ? -1 : 1), 0, LANES.length - 1);
        }
        ai.x = M.damp(ai.x, world.centerAt(-ai.z) + LANES[ai.lane], 1.4, dt);
        ai.speed = M.damp(ai.speed, 44 + g.difficulty * 6 + Math.sin(ai.phase * 0.6) * 4, 0.7, dt);
        ai.z += ds - ai.speed * dt;
        // stay roughly between 20 and 90 m ahead
        if (ai.z > -16) ai.z = -16 - Math.random() * 8;
        if (ai.z < -110) ai.z = -100;
      }
    }

    spawn() {
      const g = this.game;
      const r = Math.random();
      const lane = M.randInt(0, LANES.length - 1);
      const x = g.world.centerAt(70) + LANES[lane];
      const z = -115 - Math.random() * 25;
      if (r < 0.11) {
        this.items.push(this.make('boost', M.rand(-7, 7), z, 0));
      } else if (r < 0.17) {
        this.items.push(this.make('repair', M.rand(-7, 7), z, 0));
      } else if (r < 0.27) {
        for (let i = 0; i < 3; i++) this.items.push(this.make('cone', x + M.rand(-1, 1), z - i * 3.2, 0));
      } else if (r < 0.34) {
        this.items.push(this.make('barrier', x, z, 0));
      } else if (r < 0.55) {
        this.items.push(this.make('truck', x, z, M.rand(16, 22)));
      } else if (r < 0.75) {
        this.items.push(this.make('van', x, z, M.rand(18, 27)));
      } else {
        this.items.push(this.make('sedan', x, z, M.rand(19, 30)));
      }
    }

    make(type, x, z, v) {
      const t = TYPES[type];
      const color = type === 'boost' ? [0.15, 0.9, 1.0]
        : type === 'repair' ? [0.25, 1.0, 0.4]
          : M.pick(t.colors);
      return { type, x, z, v, w: t.w, h: t.h, d: t.d, color, anim: 0 };
    }

    draw(r, cam) {
      const g = this.game;
      // rival car (Blender asset)
      const ai = this.ai;
      if (ai && g.meshes.carAI) {
        const m = r.model(ai.x, 0.02, -ai.z, Math.PI, 0, 0, 1);
        r.drawMesh(g.meshes.carAI, 1, m, 0);
      }
      for (const it of this.items) {
        if (it.z > 22 || it.z < -180) continue;
        const m = r.model(it.x, 0, -it.z, Math.PI, 0, 0, 1);
        if (it.type === 'boost' || it.type === 'repair') {
          const bob = Math.sin(it.anim * 3) * 0.25;
          const spin = it.anim * 2.4;
          const mesh = it.type === 'boost' ? g.meshes.pickupBoost : g.meshes.pickupRepair;
          const mm = r.model(it.x, 1.1 + bob, -it.z, spin, 0, 0, 1);
          r.drawMesh(mesh, 1, mm, 0);
          continue;
        }
        if (it.type === 'cone' || it.type === 'barrier') {
          const mesh = it.type === 'cone' ? g.meshes.cone : g.meshes.barrier;
          r.drawMesh(mesh, 1, m, 0);
          continue;
        }
        // vehicles: low-poly procedural bodies, nose pointing -Z like the hero car
        const mesh = it.type === 'truck' ? g.meshes.truck : g.meshes.sedan;
        r.drawMesh(mesh, 1, m, 0);
      }
    }
  }

  G.Traffic = Traffic;
  G.TrafficTypes = TYPES;
})(window.G = window.G || {});
