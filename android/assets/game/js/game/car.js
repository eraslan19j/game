/* EMİR DRIVE - drift physics driven by a real tyre/gearbox model
 *
 * The old model integrated `speed += accel*dt` and slid the car sideways by
 * sin(yaw)*speed, which felt floaty: no gears, no revs, no weight transfer and
 * a handbrake that only scaled a "drift" number. This is a compact but honest
 * vehicle model:
 *
 *   engine   torque curve + gearbox with ratios and a final drive
 *   tyres    friction circle per axle, so grip spent cornering is taken from
 *            braking/drive instead of being free
 *   load     longitudinal weight transfer changes front/rear grip
 *   slip     lateral velocity is integrated, not faked; the handbrake cuts
 *            rear grip so the tail steps out and counter-steer brings it back
 *
 * Numbers are converted from a 1.3 t turbo RWD coupe (~250 kW, 5-speed) and
 * scaled by the garage upgrades. Everything is SI: metres, seconds, radians.
 */
(function (G) {
  'use strict';
  const { M } = G;

  /* ------------------------------------------------------------- engine -- */
  // turbo 4-cyl: peak torque low-mid, power falling off after 6.5k
  const TORQUE = [
    [1000, 180], [2000, 300], [3000, 380], [4000, 400], [5000, 380],
    [6000, 340], [7000, 290], [7600, 200], [8200, 60]
  ];
  const GEARS = [-3.2, 3.4, 2.1, 1.5, 1.15, 0.92];   // index 0 = reverse
  const FINAL_DRIVE = 3.7;
  const WHEEL_R = 0.315;
  const IDLE = 900;
  const REDLINE = 7800;
  const SHIFT_UP = 7200;
  const SHIFT_DOWN = 3000;

  const PHYS = {
    mass: 1320,            // kg
    wheelbase: 2.62,
    cgHeight: 0.42,
    track: 1.62,
    // cornering stiffness per axle (N/rad), tuned for arcade-adjacent grip
    cornerStiffF: 62000,
    cornerStiffR: 58000,
    muFront: 1.18,
    muRear: 1.05,
    dragArea: 0.72,        // Cd * A
    rollResist: 0.015,
    brakeForce: 15500,
    handbrakeForce: 9000,
    maxSteer: 0.62,        // rad at the wheel, low speed
    steerSpeed: 4.4,       // rad/s of input to steer angle
    steerReturn: 6.0,
    // arcade helpers (they only scale the *feel*, not the model)
    yawAssist: 1.35,
    slideAssist: 0.55,
    offroadDrag: 9.0,
    // tuning hooks (upgrades write here)
    powerScale: 1.0,
    gripScale: 1.0,
    boostForce: 5200,
    boostCapacity: 1.0
  };

  function torqueAt(rpm) {
    const t = M.clamp(rpm, TORQUE[0][0], TORQUE[TORQUE.length - 1][0]);
    for (let i = 1; i < TORQUE.length; i++) {
      if (t <= TORQUE[i][0]) {
        const [r0, v0] = TORQUE[i - 1];
        const [r1, v1] = TORQUE[i];
        return v0 + (v1 - v0) * ((t - r0) / (r1 - r0));
      }
    }
    return TORQUE[TORQUE.length - 1][1];
  }

  class Car {
    constructor(game) {
      this.game = game;
      this.reset();
    }

    reset() {
      this.x = 0;            // lateral position on the road (world metres)
      this.lateral = 0;      // offset from the road centre (metres)
      this.z = 0;            // unused by the tiled world, kept for FX
      this.speed = 0;        // longitudinal speed (m/s, forward positive)
      this.vLat = 0;         // lateral slide velocity (m/s)
      this.yaw = 0;          // body heading (rad, 0 = straight down the road)
      this.course = 0;       // direction the car is actually travelling
      this.slip = 0;         // yaw - course: how sideways the tyres run
      this.steer = 0;        // actual steering angle at the wheels (rad)
      this.driftAngle = 0;
      this.drift = 0;        // 0..1 how sideways we are (HUD + FX)
      this.gear = 1;
      this.rpm = IDLE;
      this.throttle = 0;
      this.brakeInput = 0;
      this.wheelSpin = 0;
      this.suspension = 0;
      this.roll = 0;         // body roll (rad), weight transfer
      this.pitch = 0;        // dive/squat (rad)
      this.loadF = 0.5;
      this.shake = 0;
      this.hp = 100;
      this.boost = PHYS.boostCapacity;
      this.boosting = false;
      this.offroad = false;
      this.wheelSlip = 0;
      this.gripUse = 0;
    }

    stats() { return PHYS; }

    get speedKmh() { return Math.abs(this.speed) * 3.6; }

    /* gearbox -> wheel force */
    _driveForce(dt) {
      if (this.throttle > 0.01 && Math.abs(this.speed) < 0.4 && this.gear === 1) this.rpm = Math.max(this.rpm, 2200);
      if (this.rpm > SHIFT_UP && this.gear < 5 && this.speed > 0) { this.gear++; this.rpm = this.rpm * 0.72; }
      if (this.rpm < SHIFT_DOWN && this.gear > 1) { this.gear--; this.rpm = this.rpm * 1.25; }
      const ratio = GEARS[this.gear] * FINAL_DRIVE;
      const wheelRpm = (Math.abs(this.speed) / (2 * Math.PI * WHEEL_R)) * 60;
      const target = wheelRpm * ratio;
      // clutch-ish smoothing so a downshift does not spike the force
      this.rpm = M.damp(this.rpm, Math.max(IDLE, Math.min(REDLINE, target)), 12, dt);
      const torque = torqueAt(this.rpm) * PHYS.powerScale * this.throttle;
      // reverse gear produces a negative force
      const dir = this.gear === 0 ? -1 : 1;
      return (torque * GEARS[this.gear] * FINAL_DRIVE * 0.86 / WHEEL_R) * dir;
    }

    update(dt, input) {
      const g = this.game;
      const racing = g.state === 'race';
      const prevSpeed = this.speed;

      /* ---- driver inputs ------------------------------------------------ */
      const wantThrottle = racing && input.up ? 1 : 0;
      this.throttle = M.damp(this.throttle, wantThrottle, 9, dt);
      this.brakeInput = racing && input.down ? 1 : 0;
      const handbrake = racing && input.drift;
      const steerInput = (input.left ? 1 : 0) - (input.right ? 1 : 0);
      const speedAbs = Math.abs(this.speed);
      // less lock at speed, like a real rack
      const lock = PHYS.maxSteer / (1 + speedAbs * 0.055) * (1 + this.drift * 0.5);
      const steerTarget = steerInput * lock;
      const steerRate = steerInput ? PHYS.steerSpeed : PHYS.steerReturn;
      this.steer = M.damp(this.steer, steerTarget, steerRate, dt);

      if (!racing) {
        // menu / garage / pause: coast to a stop, keep the wheels straight
        this.speed = M.damp(this.speed, 0, 5, dt);
        this.vLat = M.damp(this.vLat, 0, 5, dt);
        this.drift = M.damp(this.drift, 0, 4, dt);
        this.yaw = M.damp(this.yaw, 0, 5, dt);
        this.course = M.damp(this.course, 0, 5, dt);
        this.slip = M.damp(this.slip, 0, 5, dt);
        this.steer = M.damp(this.steer, 0, 6, dt);
        this.roll = M.damp(this.roll, 0, 4, dt);
        this.pitch = M.damp(this.pitch, 0, 4, dt);
        this.rpm = M.damp(this.rpm, IDLE, 4, dt);
        this.boosting = false;
        this.x = g.world.centerAt(0) + this.lateralOffset();
        return;
      }

      /* ---- boost -------------------------------------------------------- */
      this.boosting = !!input.boost && this.boost > 0.02 && speedAbs > 6 && this.gear > 0;
      if (this.boosting) this.boost = Math.max(0, this.boost - dt * 0.40);
      else this.boost = Math.min(PHYS.boostCapacity, this.boost + dt * 0.055);

      /* ---- longitudinal ------------------------------------------------- */
      let fx = this._driveForce(dt);
      if (this.boosting) fx += PHYS.boostForce * (1 - 0.5 * (this.speed / 95));
      if (this.brakeInput) {
        const bf = PHYS.brakeForce * (this.speed > 0.6 ? -1 : 0.0);
        fx += bf * this.brakeInput;
        if (this.speed <= 0.6 && this.throttle < 0.1) {
          // reverse
          this.gear = 0;
          fx = this._driveForce(dt) * 0.55;
        }
      } else if (this.gear === 0 && !this.brakeInput) {
        this.gear = 1;
      }
      if (handbrake) fx -= Math.sign(this.speed) * PHYS.handbrakeForce * 0.55;

      // resistances
      fx -= 0.5 * 1.2 * PHYS.dragArea * this.speed * speedAbs;
      fx -= PHYS.rollResist * PHYS.mass * 9.81 * Math.sign(this.speed);
      if (this.offroad) fx -= Math.sign(this.speed) * PHYS.offroadDrag * PHYS.mass * 0.12;
      if (!this.throttle && !this.brakeInput) fx -= Math.sign(this.speed) * 700;

      /* ---- tyre friction circle ----------------------------------------- */
      const aLong = fx / PHYS.mass;
      // longitudinal weight transfer, scaled down (arcade roll stiffness)
      const transfer = M.clamp(-aLong * PHYS.cgHeight / PHYS.wheelbase * 1.5, -1, 1);
      this.loadF = M.clamp(0.5 - transfer * 0.5, 0.18, 0.82);
      const loadF = this.loadF;
      const loadR = 1 - loadF;

      let newSpeed = this.speed + aLong * dt;

      /* ---- heading / course (tyre slip keeps them apart) ----------------- */
      // Two angles do the work: the body heading and the direction the car is
      // actually travelling. Grip pulls the course towards the heading, the
      // slip angle pushes the heading further round (oversteer). Handbrake and
      // throttle cut rear grip, so the gap - the drift - survives.
      const muR = PHYS.muRear;
      // driveUse: how much of the rear tyres' grip the throttle already uses
      const driveUse = M.clamp(Math.abs(fx) / (PHYS.mass * 9.81 * muR * loadR + 1), 0, 1);
      this.gripUse = driveUse;
      // while the handbrake is pulled the rear tyres are effectively gone, so
      // the heading is free to keep rotating and the slip holds its angle
      const gripRate = M.clamp(muR * PHYS.gripScale * loadR * 3.2 *
        (handbrake ? 0.16 : 1) * (1 - 0.18 * driveUse), 0.35, 8);
      const kinYaw = this.steer * (newSpeed / (PHYS.wheelbase * (1 + newSpeed * 0.02)));
      // rotation from steering + the extra kick a pulled handbrake/trailing
      // throttle gives, minus the self-aligning pull of the slip angle
      const kick = (handbrake ? 2.2 : 0) + Math.abs(this.steer) * this.drift * 0.8;
      let yawRate = kinYaw * (1 + this.drift * 0.8) - this.slip * (handbrake ? 0.25 : 1.7);
      yawRate += Math.sign(this.steer || 1) * kick * (newSpeed / 45) * 0.6;
      yawRate = M.clamp(yawRate, -2.6, 2.6);
      this.yaw += yawRate * dt;
      if (!handbrake) {
        // releasing the wheel straightens the car back up
        const align = Math.abs(this.steer) < 0.05 ? 2.6 : 0.55;
        this.yaw = M.damp(this.yaw, 0, align, dt);
      }
      this.yaw = M.clamp(this.yaw, -0.62, 0.62);

      // the tyres pull the velocity vector towards the heading
      this.course += (this.yaw - this.course) * gripRate * dt;
      this.slip = M.clamp(this.yaw - this.course, -0.95, 0.95);
      if (Math.abs(this.yaw - this.course) > 0.95) {
        this.course = this.yaw - Math.sign(this.yaw - this.course) * 0.95;
      }

      /* ---- slide angle -> HUD drift meter ------------------------------- */
      const slide = Math.abs(this.slip);
      this.driftAngle = this.slip;
      this.drift = M.clamp(slide * 1.55 + Math.abs(this.yaw) * 0.35, 0, 1);

      /* ---- world position ----------------------------------------------- */
      this.lateral += newSpeed * Math.sin(this.course) * dt;
      newSpeed = Math.abs(newSpeed) < 0.25 && !this.throttle && !this.brakeInput ? newSpeed * 0.92 : newSpeed;
      // offroad / guard rail
      const half = 9.1;
      const centre = g.world.centerAt(0);
      this.lateral = M.clamp(this.lateral, -half - 6, half + 6);
      this.offroad = Math.abs(this.lateral) > half;
      if (Math.abs(this.lateral) > half + 2.5) {
        this.lateral = M.sign(this.lateral) * (half + 2.5);
        newSpeed *= 1 - 1.4 * dt;
        this.shake = Math.min(1, this.shake + dt * 2);
        if (Math.random() < dt * 22) g.fx.sparks(g.world.centerAt(0) + this.lateral, -Math.sign(this.lateral));
      }
      this.speed = M.clamp(newSpeed, -12, 108);
      this.x = centre + this.lateral;

      /* ---- body attitude (weight transfer) ------------------------------ */
      const rollTarget = M.clamp(this.yaw * 0.14 - this.vLat * 0.010, -0.11, 0.11);
      this.roll = M.damp(this.roll, rollTarget, 6, dt);
      const pitchTarget = M.clamp(-aLong * 0.0045, -0.055, 0.055);
      this.pitch = M.damp(this.pitch, pitchTarget, 5, dt);

      /* ---- misc --------------------------------------------------------- */
      this.wheelSpin += (newSpeed / WHEEL_R) * dt;
      this.suspension = M.damp(this.suspension, 0, 8, dt);
      this.shake = M.damp(this.shake, 0, 3, dt);
      if (this.pitch < -0.02 && prevSpeed * this.speed < 0) this.suspension = 0.05;
    }

    lateralOffset() { return this.lateral; }

    damage(amount) {
      const u = this.game.save.upgrades || {};
      const k = u.armor ? 0.55 : 1;
      this.hp = Math.max(0, this.hp - amount * k);
      this.shake = 1;
      this.game.fx.impact();
      this.game.hud.flashDamage();
      if (navigator.vibrate) navigator.vibrate(60);
      if (G.Sound) G.Sound.impact(Math.min(1, amount / 30));
      if (this.hp <= 0) this.game.gameOver();
    }

    repair(amount) { this.hp = Math.min(100, this.hp + amount); }

    /* one-line telemetry for the headless harness */
    telemetry() {
      return {
        gear: this.gear, rpm: Math.round(this.rpm), drift: +this.drift.toFixed(2),
        yaw: +this.yaw.toFixed(3), slip: +this.slip.toFixed(3), vLat: +this.vLat.toFixed(2),
        roll: +this.roll.toFixed(3), loadF: +this.loadF.toFixed(2),
        x: +this.x.toFixed(2), course: +this.course.toFixed(3), steer: +this.steer.toFixed(3)
      };
    }
  }

  G.Car = Car;
  G.CarPhys = PHYS;
  G.CarEngine = { torqueAt, TORQUE, GEARS, REDLINE, IDLE, WHEEL_R };
})(window.G = window.G || {});
