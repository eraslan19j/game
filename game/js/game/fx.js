/* EMİR DRIVE - particles: tyre smoke, sparks, boost flames, debris, pickups */
(function (G) {
  'use strict';
  const { M } = G;

  class FX {
    constructor(game) {
      this.game = game;
      this.parts = [];
      this.max = 260;
      this.smokeBudget = 3;   // overall smoke density, tuned for readability
    }

    reset() { this.parts.length = 0; }

    _spawn(p) {
      if (this.parts.length >= this.max) this.parts.shift();
      this.parts.push(p);
    }

    tyreSmoke(x, z, intensity) {
      const c = this.game.palette.smoke;
      const k = Math.min(1, Math.max(0, intensity));
      const n = 1;   // one sprite per emission step keeps the cloud readable
      for (let i = 0; i < n; i++) {
        this._spawn({
          x: x + M.rand(-0.35, 0.35), y: 0.55, z: z + M.rand(-0.5, 0.5),
          vx: M.rand(-1.4, 1.4), vy: M.rand(0.6, 1.4), vz: M.rand(-0.3, 0.5),
          life: M.rand(0.55, 0.95), max: 0.95, size: M.rand(0.9, 1.5),
          grow: M.rand(1.6, 2.8), col: c, alpha: 0.85 * k + 0.25, kind: 'smoke'
        });
      }
    }

    sparks(x, side) {
      for (let i = 0; i < 6; i++) {
        this._spawn({
          x, y: 0.35, z: 0,
          vx: side * M.rand(2, 7), vy: M.rand(1, 5), vz: M.rand(-6, 2),
          life: M.rand(0.25, 0.55), max: 0.55, size: 0.05,
          col: [1.0, 0.72, 0.25], alpha: 1, kind: 'spark'
        });
      }
    }

    boostFlame() {
      const car = this.game.car;
      for (let i = 0; i < 2; i++) {
        const side = i ? 0.42 : -0.42;
        this._spawn({
          x: car.x + side, y: 0.36, z: 2.2,
          vx: M.rand(-0.5, 0.5), vy: M.rand(0, 0.6), vz: M.rand(2, 6),
          life: 0.22, max: 0.22, size: M.rand(0.18, 0.34), grow: 1.4,
          col: [0.35, 0.75, 1.0], alpha: 1, kind: 'flame'
        });
      }
    }

    debris(x, z, col) {
      for (let i = 0; i < 14; i++) {
        this._spawn({
          x, y: M.rand(0.2, 1.0), z,
          vx: M.rand(-4, 4), vy: M.rand(1, 7), vz: M.rand(-7, 3),
          life: M.rand(0.5, 1.2), max: 1.2, size: M.rand(0.06, 0.16),
          col: col || [0.6, 0.6, 0.6], alpha: 1, kind: 'debris'
        });
      }
      this.shake = 0.5;
    }

    pickup(x, z, col) {
      for (let i = 0; i < 18; i++) {
        const a = Math.random() * Math.PI * 2;
        this._spawn({
          x, y: 1.0, z,
          vx: Math.cos(a) * M.rand(2, 6), vy: M.rand(2, 6), vz: Math.sin(a) * M.rand(2, 6),
          life: M.rand(0.3, 0.7), max: 0.7, size: 0.09,
          col, alpha: 1, kind: 'spark'
        });
      }
    }

    impact() {
      const car = this.game.car;
      for (let i = 0; i < 22; i++) {
        this._spawn({
          x: car.x + M.rand(-0.9, 0.9), y: M.rand(0.2, 1.2), z: car.z - 2,
          vx: M.rand(-8, 8), vy: M.rand(1, 9), vz: M.rand(2, 9),
          life: M.rand(0.3, 0.8), max: 0.8, size: M.rand(0.05, 0.14),
          col: [1.0, 0.55, 0.2], alpha: 1, kind: 'spark'
        });
      }
    }

    roadDust(x, side) {
      this._spawn({
        x: x + side * 0.8, y: 0.1, z: M.rand(0, 2),
        vx: side * M.rand(1, 3), vy: M.rand(0.3, 1.2), vz: M.rand(-2, 2),
        life: M.rand(0.5, 1.0), max: 1.0, size: M.rand(0.4, 0.9), grow: 2.5,
        col: this.game.palette.dust, alpha: 0.4, kind: 'smoke'
      });
    }

    update(dt) {
      const car = this.game.car;
      const ds = this.game.world.speed * dt;
      const wantDrift = this.game.state === 'race' && car.drift > 0.35 && car.speed > 14;
      // fixed-rate emission: overlapping puffs from every frame pile up into
      // an opaque white blob, so only ~20 puffs per second leave the tyres
      this.smokeAcc = (this.smokeAcc || 0) + dt * (wantDrift ? 1 : 0.35);
      const period = wantDrift ? 0.055 : 0.16;
      // hard cap: more than ~14 live puffs stack into an opaque screen wash
      let live = 0;
      for (const q of this.parts) if (q.kind === 'smoke') live++;
      while (this.smokeAcc > period) {
        this.smokeAcc -= period;
        if (!wantDrift && car.speed < 8) break;
        if (live >= 13) break;
        live++;
        const side = Math.random() < 0.5 ? -1 : 1;
        this.tyreSmoke(car.x + side * 0.9, -0.9 + Math.random() * 0.5, wantDrift ? car.drift : 0.35);
      }
      if (car.offroad && car.speed > 6 && Math.random() < 0.5) {
        this.tyreSmoke(car.x, 0, 0.5);
      }
      for (let i = this.parts.length - 1; i >= 0; i--) {
        const p = this.parts[i];
        p.life -= dt;
        if (p.life <= 0) { this.parts.splice(i, 1); continue; }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        // smoke stays with the car (the road itself is what moves); sparks,
        // debris and flames scroll past with the tarmac
        // smoke trails a little with the car, the rest scrolls with the road
        p.z += p.vz * dt + (p.kind === 'smoke' ? 0 : ds);
        p.vy -= (p.kind === 'smoke' ? -0.6 : 9.5) * dt;
        if (p.kind === 'smoke') {
          p.size += (p.grow || 1) * dt;
          p.vx *= 1 - 1.5 * dt;
          p.vz *= 1 - 1.5 * dt;
        }
        if (p.y < 0.02 && p.kind !== 'smoke') { p.y = 0.02; p.vy *= -0.35; p.vx *= 0.6; }
      }
    }

    draw(r) {
      const g = this.game;
      const m = g.meshes.particle;
      if (!m) return;
      // smoke first (behind), then the bright bits
      const order = this.parts.slice().sort((a, b) => (a.kind === 'smoke' ? 0 : 1) - (b.kind === 'smoke' ? 0 : 1));
      let drawn = 0;
      for (const p of order) {
        drawn++;
        if (drawn > 40) break;   // cap fill cost on phones (worst case: heavy drift)
        const t = p.life / p.max;             // 1 -> 0 as the particle dies
        let size = p.size * (p.kind === 'smoke' ? (1.25 - t * 0.45) : 1);
        if (p.kind === 'spark') size *= Math.max(0.2, t);
        // skip puffs that would smear across the camera
        // puffs rush towards the camera with the road: fade them out before
        // they smear over the lens instead of popping out
        let nearFade = 1;
        if (p.kind === 'smoke') {
          // puffs must stay behind the car: anything that reaches the camera
          // plane would wash the whole screen out
          if (p.z > 1.2) continue;
          nearFade = 1 - M.clamp((p.z - 0.2) / 1.0, 0, 1);
          if (nearFade <= 0.02) continue;
        }
        size = Math.min(size, 1.15);
        // smoke lies flat on the tarmac (reads clearly from the chase cam and
        // never smears across the lens); sparks/flames stay upright billboards
        const yaw = 0;   // billboards face the chase camera
        const model = r.model(p.x, p.y, -p.z, yaw, 0, 0, size);
        // smoke fades in and out; sparks/flames just fade out
        const fade = p.kind === 'smoke' ? Math.min(1, (1 - t) * 2.2) * t * 0.55 : t;
        r.drawMesh(m, Math.max(0.02, Math.min(1, p.alpha * fade * nearFade)), model, 0);
      }
    }
  }

  G.FX = FX;
})(window.G = window.G || {});
