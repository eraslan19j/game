/* EMİR DRIVE - arcade drift physics + car state */
(function (G) {
  'use strict';
  const { M } = G;

  const PHYS = {
    maxSpeed: 74,          // m/s (~266 km/h)
    boostSpeed: 92,
    accel: 16.5,
    brake: 26,
    coast: 3.2,
    reverse: 9,
    steerRate: 1.9,        // rad/s at full lock, low speed
    grip: 5.2,
    driftGrip: 1.05,
    driftYaw: 2.6,
    offroadPenalty: 0.45,
    crashSpeedLoss: 0.42
  };

  class Car {
    constructor(game) {
      this.game = game;
      this.reset();
    }

    reset() {
      this.x = 0;
      this.z = 0;
      this.speed = 0;
      this.lateral = 0;
      this.yaw = 0;            // visual heading relative to +Z travel
      this.driftAngle = 0;
      this.drift = 0;          // 0..1 drift amount
      this.hp = 100;
      this.boost = 1.0;
      this.boosting = false;
      this.wheelSpin = 0;
      this.suspension = 0;
      this.shake = 0;
      this.offroad = false;
      this.crashed = false;
      this.crashTimer = 0;
    }

    stats() { return PHYS; }

    get speedKmh() { return this.speed * 3.6; }

    update(dt, input) {
      const g = this.game;
      const targetSpeedMax = this.boosting ? PHYS.boostSpeed : PHYS.maxSpeed;
      const dead = g.state !== 'race';

      if (!dead) {
        // throttle / brake
        if (input.up) {
          const a = PHYS.accel * (1 - 0.55 * (this.speed / targetSpeedMax));
          this.speed += a * dt;
        } else if (input.down) {
          if (this.speed > 0.5) this.speed -= PHYS.brake * dt;
          else this.speed -= PHYS.reverse * dt;
        } else {
          this.speed -= PHYS.coast * dt;
        }

        // handbrake / drift
        const wantDrift = input.drift && this.speed > 12;
        this.drift = M.damp(this.drift, wantDrift ? 1 : 0, wantDrift ? 7 : 3.5, dt);
        if (wantDrift) this.speed -= 2.4 * dt;

        // boost
        this.boosting = !!input.boost && this.boost > 0.02 && this.speed > 8;
        if (this.boosting) {
          this.boost = Math.max(0, this.boost - dt * 0.42);
          this.speed += 20 * dt;
          g.fx.boostFlame();
        } else {
          this.boost = Math.min(1, this.boost + dt * 0.06);
        }

        this.speed = M.clamp(this.speed, -PHYS.reverse, targetSpeedMax + 2);
      } else {
        this.speed = M.damp(this.speed, 0, 6, dt);
        this.drift = M.damp(this.drift, 0, 4, dt);
      }

      // steering - stronger when slower, big authority while drifting
      const steer = (input.left ? 1 : 0) - (input.right ? 1 : 0);
      const grip = M.lerp(PHYS.grip, PHYS.driftGrip, this.drift);
      const speedFactor = M.clamp(this.speed / 26, 0, 1) * (1 - 0.45 * M.clamp(this.speed / PHYS.maxSpeed, 0, 1));
      const steerRate = PHYS.steerRate * (0.55 + this.drift * 1.15) * speedFactor;
      const yawTarget = steer * steerRate * (this.speed >= 0 ? 1 : -1);
      this.driftAngle = M.damp(this.driftAngle, wantDriftSafe(this) ? yawTarget * 2.4 : yawTarget * 0.55, grip * 0.7, dt);
      this.yaw = M.damp(this.yaw, this.driftAngle * 1.6, 6.0, dt);

      // lateral movement (steering pulls the car across the road)
      const lateralVel = Math.sin(this.yaw) * this.speed * 0.55 + steer * this.speed * 0.10;
      this.lateral += lateralVel * dt;
      this.x = g.world.centerAt(0) + this.lateral;

      // hold inside the road unless we are off the shoulder
      const half = 9.1;
      const centre = g.world.centerAt(0);
      const rel = this.x - centre;
      if (Math.abs(rel) > half) {
        this.offroad = true;
        this.speed *= (1 - PHYS.offroadPenalty * dt);
        g.fx.roadDust(this.x, rel > 0 ? 1 : -1);
      } else {
        this.offroad = false;
      }
      this.lateral = M.clamp(this.lateral, -half - 6, half + 6);

      // scrape against the guard rail
      if (Math.abs(this.lateral) > half + 2.5) {
        this.lateral = M.sign(this.lateral) * (half + 2.5);
        this.speed *= (1 - 1.8 * dt);
        this.shake = Math.min(1, this.shake + dt * 2);
        g.fx.sparks(this.x, -Math.sign(this.lateral));
      }

      // landing / suspension bounce from bumps
      this.suspension = M.damp(this.suspension, 0, 8, dt);
      this.shake = M.damp(this.shake, 0, 3, dt);
      this.wheelSpin += this.speed * dt * 2.4;
      g.world.distance += 0; // world owns distance
    }

    damage(amount) {
      this.hp = Math.max(0, this.hp - amount);
      this.shake = 1;
      this.game.fx.impact();
      this.game.hud.flashDamage();
      if (navigator.vibrate) navigator.vibrate(60);
      if (G.Sound) G.Sound.impact(Math.min(1, amount / 30));
      if (this.hp <= 0) this.game.gameOver();
    }

    repair(amount) { this.hp = Math.min(100, this.hp + amount); }
  }

  function wantDriftSafe(car) { return car.drift > 0.35; }

  G.Car = Car;
  G.CarPhys = PHYS;
})(window.G = window.G || {});
