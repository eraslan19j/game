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
      const n = k > 0.65 ? 2 : 1;
      for (let i = 0; i < n; i++) {
        this._spawn({
          x: x + M.rand(-0.3, 0.3), y: 0.08, z: z + M.rand(-0.4, 0.4),
          vx: M.rand(-1.2, 1.2), vy: M.rand(0.4, 1.2), vz: M.rand(0.8, 2.6),
          life: M.rand(0.45, 0.9), max: 0.9, size: M.rand(0.22, 0.48),
          grow: M.rand(1.0, 1.8), col: c, alpha: 0.16 * k + 0.04, kind: 'smoke'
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
      if (wantDrift) {
        const n = Math.min(2, 1 + Math.floor(car.drift * 1.2));
        for (let i = 0; i < n; i++) {
          const side = Math.random() < 0.5 ? 1 : -1;
          this.tyreSmoke(car.x + side * 0.85, -0.9 + Math.random() * 0.4, car.drift);
        }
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
        p.z += p.vz * dt + ds;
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
        if (drawn > 90) break;   // cap fill cost on phones (worst case: heavy drift)
        const t = p.life / p.max;             // 1 -> 0 as the particle dies
        let size = p.size * (p.kind === 'smoke' ? (1.5 - t * 0.5) : 1);
        if (p.kind === 'spark') size *= Math.max(0.2, t);
        // skip puffs that would smear across the camera
        // never let a puff sit between the car and the camera
        if (p.kind === 'smoke' && p.z > 0.8) continue;
        size = Math.min(size, 0.85);
        const yaw = 0;   // sprites face the chase camera
        const model = r.model(p.x, p.y, -p.z, yaw, 0, 0, size);
        // smoke fades in and out; sparks/flames just fade out
        const fade = p.kind === 'smoke' ? Math.min(1, (1 - t) * 2.2) * t : t;
        r.drawMesh(m, Math.max(0.02, Math.min(1, p.alpha * fade)), model, 0);
      }
    }
  }

  G.FX = FX;
})(window.G = window.G || {});
