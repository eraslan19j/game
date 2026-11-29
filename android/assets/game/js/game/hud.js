/* EMİR DRIVE - HUD, menus and touch controls (Canvas2D) */
(function (G) {
  'use strict';
  const { M } = G;

  const C = {
    accent: '#39e6ff',
    accent2: '#52ff6e',
    warn: '#ff3b57',
    gold: '#ffd34d',
    text: '#eaf6ff',
    dim: 'rgba(190,220,255,0.55)',
    panel: 'rgba(6,14,26,0.62)',
    font: '700 1px "Rajdhani", "Arial Narrow", Arial, sans-serif'
  };

  function font(size, weight) {
    return (weight || 700) + ' ' + Math.round(size) + 'px "Rajdhani", "Arial Narrow", Arial, sans-serif';
  }

  class HUD {
    constructor(game, canvas) {
      this.game = game;
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.w = canvas.width;
      this.h = canvas.height;
      this.toastMsg = '';
      this.toastColor = C.accent;
      this.toastT = 0;
      this.damageFlash = 0;
      this.menuT = 0;
      this.pressed = {};
      this.controls = [];      // touch hit areas rebuilt each frame
      this.buttons = this._buttons();
    }

    resize(w, h) {
      this.w = w; this.h = h;
      this.canvas.width = w;
      this.canvas.height = h;
    }

    toast(msg, color) {
      this.toastMsg = msg;
      this.toastColor = color || C.accent;
      this.toastT = 1.8;
    }

    flashDamage() { this.damageFlash = 1; }

    _buttons() {
      // relative layout, scaled by min(w,h)
      return {
        menuStart: { x: 0.265, y: 0.63, w: 0.37, h: 0.105, label: 'BAŞLA' },
        help: { x: 0.265, y: 0.745, w: 0.37, h: 0.072, label: 'NASIL OYNANIR' },
        shop: { x: 0.265, y: 0.825, w: 0.37, h: 0.062, label: 'TUNING GARAJI' },
        resume: { x: 0.5, y: 0.52, w: 0.30, h: 0.09, label: 'DEVAM' },
        restart: { x: 0.5, y: 0.64, w: 0.30, h: 0.09, label: 'YENİDEN BAŞLAT' },
        garage: { x: 0.5, y: 0.76, w: 0.30, h: 0.09, label: 'GARAJ' },
        mute: { x: 0.955, y: 0.115, w: 0.07, h: 0.055, label: '' },
        close: { x: 0.5, y: 0.82, w: 0.30, h: 0.08, label: 'KAPAT' }
      };
    }

    /* --------------------------------------------------------- drawing -- */
    draw(dt) {
      const ctx = this.ctx;
      this.menuT += dt;
      this.toastT = Math.max(0, this.toastT - dt);
      this.damageFlash = Math.max(0, this.damageFlash - dt * 2.2);
      const w = this.w, h = this.h, s = Math.min(w, h);
      ctx.clearRect(0, 0, w, h);
      const st = this.game.state;
      if (st === 'menu') this._drawMenu(s, w, h);
      else if (st === 'race') this._drawRace(s, w, h);
      else if (st === 'paused') { this._drawRace(s, w, h); this._drawPause(s, w, h); }
      else if (st === 'over') { this._drawRace(s, w, h); this._drawOver(s, w, h); }
      else if (st === 'garage') this._drawGarage(s, w, h);
      else if (st === 'help') this._drawHelp(s, w, h);
      this._drawToast(s, w, h);
      if (this.game.state === 'race') this._drawTouch(s, w, h);
    }

    _drawMenu(s, w, h) {
      const ctx = this.ctx;
      // dark gradient at the top/bottom for readability
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, 'rgba(2,6,14,0.93)');
      g.addColorStop(0.42, 'rgba(2,6,14,0.74)');
      g.addColorStop(0.72, 'rgba(2,6,14,0.34)');
      g.addColorStop(1, 'rgba(2,6,14,0.92)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);

      // title + panel live in the left column so the hero car stays visible
      const cx = w * 0.30;
      const titleY = h * 0.22;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.shadowColor = 'rgba(57,230,255,0.85)';
      ctx.shadowBlur = s * 0.05;
      ctx.fillStyle = '#ffffff';
      ctx.font = font(s * 0.105, 900);
      ctx.fillText('EMİR DRIVE', w * 0.05, titleY);
      // chrome sweep on the title
      ctx.shadowBlur = 0;
      const tg = ctx.createLinearGradient(0, titleY - s * 0.06, 0, titleY + s * 0.06);
      tg.addColorStop(0, 'rgba(57,230,255,0.95)');
      tg.addColorStop(0.5, 'rgba(255,255,255,0.15)');
      tg.addColorStop(1, 'rgba(82,255,110,0.85)');
      ctx.fillStyle = tg;
      ctx.font = font(s * 0.10, 900);
      ctx.fillText('EMİR DRIVE', w * 0.05, titleY);

      ctx.fillStyle = C.accent;
      ctx.font = font(s * 0.028, 700);
      ctx.fillText('İSTANBUL • GECE • SOKAK YARIŞI', w * 0.052, titleY + s * 0.085);

      // best score panel
      const best = this.game.best;
      ctx.font = font(s * 0.032, 700);
      ctx.fillStyle = C.dim;
      ctx.fillText('EN İYİ SKOR', w * 0.052, h * 0.40);
      ctx.font = font(s * 0.052, 800);
      ctx.fillStyle = C.gold;
      ctx.fillText(M.formatScore(best.score || 0), w * 0.052, h * 0.455);
      ctx.font = font(s * 0.026, 600);
      ctx.fillStyle = C.dim;
      ctx.fillText('MESAFE ' + M.formatScore(Math.round(best.distance || 0)) + ' M   •   ' + (best.rank || 'ROOKIE'), w * 0.052, h * 0.495);

      this._button('menuStart', s, w, h, true);
      this._button('help', s, w, h, false);
      this._button('shop', s, w, h, false);

      ctx.fillStyle = C.dim;
      ctx.font = font(s * 0.022, 600);
      ctx.textAlign = 'left';
      ctx.fillText('CARX STREET TARZI  •  BLENDER 5.3 İLE ÜRETİLDİ', w * 0.052, h * 0.945);
    }

    _button(id, s, w, h, primary) {
      const b = this.buttons[id];
      const ctx = this.ctx;
      const bw = w * b.w, bh = Math.max(s * 0.055, h * b.h);
      const x = w * b.x - bw / 2, y = h * b.y - bh / 2;
      const pressed = this.isPressed(id);
      ctx.save();
      ctx.shadowColor = primary ? 'rgba(57,230,255,0.7)' : 'rgba(0,0,0,0.4)';
      ctx.shadowBlur = primary ? s * 0.035 : 0;
      const grd = ctx.createLinearGradient(x, y, x, y + bh);
      if (primary) {
        grd.addColorStop(0, pressed ? 'rgba(120,255,255,0.95)' : 'rgba(57,230,255,0.92)');
        grd.addColorStop(1, pressed ? 'rgba(20,120,180,0.95)' : 'rgba(12,70,120,0.92)');
      } else {
        grd.addColorStop(0, pressed ? 'rgba(60,90,120,0.85)' : 'rgba(20,34,52,0.75)');
        grd.addColorStop(1, 'rgba(8,14,24,0.75)');
      }
      ctx.fillStyle = grd;
      this._roundRect(x, y, bw, bh, s * 0.014);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = primary ? 'rgba(200,250,255,0.9)' : 'rgba(120,180,230,0.45)';
      ctx.lineWidth = Math.max(1, s * 0.0035);
      ctx.stroke();
      ctx.fillStyle = primary ? '#031018' : C.text;
      ctx.font = font(bh * 0.44, 800);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(b.label, x + bw / 2, y + bh / 2 + bh * 0.03);
      ctx.restore();
      this.controls.push({ id, x, y, w: bw, h: bh });
    }

    _roundRect(x, y, w, h, r) {
      const ctx = this.ctx;
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + w - r, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + r);
      ctx.lineTo(x + w, y + h - r);
      ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      ctx.lineTo(x + r, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - r);
      ctx.lineTo(x, y + r);
      ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.closePath();
    }

    _drawRace(s, w, h) {
      const ctx = this.ctx;
      const g = this.game;
      const car = g.car;
      const pad = s * 0.035;

      // score + speed, top-left
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillStyle = C.accent;
      ctx.font = font(s * 0.024, 700);
      ctx.fillText('SKOR', pad, pad);
      ctx.fillStyle = '#fff';
      ctx.font = font(s * 0.048, 900);
      ctx.fillText(M.formatScore(g.score), pad, pad + s * 0.030);

      ctx.fillStyle = C.dim;
      ctx.font = font(s * 0.022, 600);
      ctx.fillText('MESAFE ' + M.formatScore(Math.round(g.distance)) + ' M   KOMBO x' +
        Math.max(1, 1 + Math.floor(g.combo)), pad, pad + s * 0.072);

      // speedometer bottom-right
      const cx = w - pad - s * 0.12, cy = h - pad - s * 0.10;
      const r = s * 0.11;
      ctx.save();
      ctx.lineWidth = s * 0.012;
      ctx.strokeStyle = 'rgba(120,200,255,0.22)';
      ctx.beginPath();
      ctx.arc(cx, cy, r, Math.PI * 0.78, Math.PI * 2.22);
      ctx.stroke();
      const sp = M.clamp(Math.abs(car.speed) / 95, 0, 1);
      const grad = ctx.createLinearGradient(cx - r, cy, cx + r, cy);
      grad.addColorStop(0, C.accent);
      grad.addColorStop(0.7, C.accent2);
      grad.addColorStop(1, C.warn);
      ctx.strokeStyle = grad;
      ctx.lineWidth = s * 0.014;
      ctx.beginPath();
      ctx.arc(cx, cy, r, Math.PI * 0.78, Math.PI * 0.78 + Math.PI * 1.44 * sp);
      ctx.stroke();
      ctx.restore();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fff';
      ctx.font = font(s * 0.072, 900);
      ctx.fillText(Math.round(car.speedKmh), cx, cy + s * 0.005);
      ctx.fillStyle = C.dim;
      ctx.font = font(s * 0.022, 700);
      ctx.fillText('KM/S', cx, cy + s * 0.05);

      // damage + boost bars, bottom-left
      const bx = pad, by = pad + s * 0.150, bw = s * 0.20, bh = s * 0.012;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = C.dim;
      ctx.font = font(s * 0.020, 700);
      ctx.fillText('GÖVDE', bx, by - s * 0.016);
      ctx.fillStyle = 'rgba(10,20,30,0.75)';
      ctx.fillRect(bx, by, bw, bh);
      const hp = car.hp / 100;
      ctx.fillStyle = hp > 0.5 ? C.accent2 : hp > 0.25 ? C.gold : C.warn;
      ctx.fillRect(bx, by, bw * hp, bh);
      ctx.strokeStyle = 'rgba(150,210,255,0.35)';
      ctx.lineWidth = 1;
      ctx.strokeRect(bx, by, bw, bh);

      ctx.fillStyle = C.dim;
      ctx.fillText('TURBO', bx + bw + s * 0.05, by - s * 0.016);
      ctx.fillStyle = 'rgba(10,20,30,0.75)';
      ctx.fillRect(bx + bw + s * 0.048, by - bh * 0.5, bw * 0.55, bh);
      ctx.fillStyle = C.accent;
      ctx.fillRect(bx + bw + s * 0.048, by - bh * 0.5, bw * 0.55 * car.boost, bh);
      ctx.strokeRect(bx + bw + s * 0.048, by - bh * 0.5, bw * 0.55, bh);

      // rival indicator
      const ai = g.traffic.ai;
      if (ai) {
        ctx.fillStyle = C.warn;
        ctx.font = font(s * 0.022, 800);
        ctx.textAlign = 'center';
        const ahead = Math.max(0, -ai.z - 0);
        ctx.fillText('RAKİP  ' + Math.round(ahead) + ' M ÖNDE', w / 2, s * 0.045);
      }
    }

    _drawHelp(s, w, h) {
      const ctx = this.ctx;
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, 'rgba(3,8,18,0.97)');
      bg.addColorStop(0.6, 'rgba(3,8,18,0.93)');
      bg.addColorStop(1, 'rgba(3,8,18,0.98)');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
      const cx = w / 2;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = C.accent;
      ctx.font = font(s * 0.048, 900);
      ctx.fillText('NASIL OYNANIR', cx, h * 0.15);

      const rows = [
        ['DIREKSIYON', 'Klavye  < >  veya  sol pedler / ekrani surukle'],
        ['DRIFT', 'Bosluk  veya  DRIFT dugmesini basili tut'],
        ['NITRO', 'Shift  veya  TURBO dugmesi'],
        ['FREN', 'Asagi ok  veya  ekranin alt ortasina bas'],
        ['DURAKLAT', 'Esc  veya  sag ustteki  II  dugmesi'],
        ['GAZ', 'Otomatik - arac kendi hizlanir'],
        ['PUAN', 'Hiz + drift kombo carpani, kazada sifirlanir'],
        ['KREDI', 'Skordan kazanilir, TUNING garajinda harcanir']
      ];
      const top = h * 0.27;
      const step = s * 0.072;
      const keyX = Math.max(w * 0.20, cx - s * 0.42);
      const descX = keyX + Math.min(w * 0.06, s * 0.10);
      ctx.font = font(s * 0.024, 700);
      rows.forEach((r, i) => {
        const y = top + i * step;
        ctx.textAlign = 'right';
        ctx.fillStyle = C.accent2;
        ctx.fillText(r[0], keyX, y);
        ctx.textAlign = 'left';
        ctx.fillStyle = 'rgba(230,245,255,0.82)';
        ctx.fillText(r[1], descX, y);
      });

      this.buttons.close.y = 0.905;
      this.buttons.close.label = 'GERİ';
      this._button('close', s, w, h, true);
      this.buttons.close.y = 0.82;
      this.buttons.close.label = 'KAPAT';
    }

    _drawPause(s, w, h) {
      const ctx = this.ctx;
      ctx.fillStyle = 'rgba(2,6,14,0.72)';
      ctx.fillRect(0, 0, w, h);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fff';
      ctx.font = font(s * 0.075, 900);
      ctx.fillText('DURAKLATILDI', w / 2, h * 0.36);
      this._button('resume', s, w, h, true);
      this._button('restart', s, w, h, false);
      this._button('garage', s, w, h, false);
      if (typeof AndroidHost !== 'undefined') {
        this.buttons.exit = { x: 0.5, y: 0.86, w: 0.30, h: 0.08, label: 'ÇIKIŞ' };
        this._button('exit', s, w, h, false);
      }
    }

    _drawOver(s, w, h) {
      const ctx = this.ctx;
      ctx.fillStyle = 'rgba(30,2,8,0.66)';
      ctx.fillRect(0, 0, w, h);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = C.warn;
      ctx.font = font(s * 0.085, 900);
      ctx.fillText('HURDAYA ÇIKTI', w / 2, h * 0.26);
      ctx.fillStyle = '#fff';
      ctx.font = font(s * 0.032, 700);
      ctx.fillText('SKOR ' + M.formatScore(this.game.score) + '   •   ' + M.formatScore(Math.round(this.game.distance)) + ' M', w / 2, h * 0.37);
      ctx.fillStyle = C.gold;
      ctx.font = font(s * 0.028, 700);
      ctx.fillText('KASA ' + M.formatScore(this.game.coins) + ' KREDİ', w / 2, h * 0.42);
      this._button('restart', s, w, h, true);
      this._button('garage', s, w, h, false);
    }

    _drawGarage(s, w, h) {
      const ctx = this.ctx;
      const g = this.game;
      // dark gradient: solid on the left (panel), clear on the right (car)
      const gr = ctx.createLinearGradient(0, 0, w, 0);
      gr.addColorStop(0, 'rgba(2,6,14,0.94)');
      gr.addColorStop(0.48, 'rgba(2,6,14,0.86)');
      gr.addColorStop(1, 'rgba(2,6,14,0.10)');
      ctx.fillStyle = gr;
      ctx.fillRect(0, 0, w, h);

      const left = w * 0.055;
      const panelW = Math.min(w * 0.52, s * 0.95);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fff';
      ctx.font = font(s * 0.055, 900);
      ctx.fillText('TUNING GARAJI', left, h * 0.14);
      ctx.fillStyle = C.gold;
      ctx.font = font(s * 0.026, 800);
      ctx.fillText('KREDİ ' + M.formatScore(g.coins), left, h * 0.235);
      ctx.fillStyle = C.dim;
      ctx.font = font(s * 0.023, 600);
      ctx.fillText(g.save.carName + '  •  YÜKSELTMELER KALICI', left + s * 0.20, h * 0.235);

      let y = h * 0.325;
      for (const it of g.upgrades) {
        const owned = g.save.upgrades[it.id];
        const affordable = g.coins >= it.cost;
        const bh = Math.max(s * 0.062, h * 0.075);
        ctx.fillStyle = owned ? 'rgba(20,60,40,0.82)'
          : (affordable ? 'rgba(16,34,54,0.86)' : 'rgba(30,20,24,0.82)');
        this._roundRect(left - s * 0.012, y - bh / 2, panelW, bh, s * 0.012);
        ctx.fill();
        ctx.strokeStyle = owned ? C.accent2 : 'rgba(120,180,230,0.42)';
        ctx.lineWidth = Math.max(1, s * 0.0025);
        ctx.stroke();
        ctx.textAlign = 'left';
        ctx.fillStyle = '#fff';
        ctx.font = font(s * 0.026, 700);
        ctx.fillText(it.name, left + s * 0.012, y - s * 0.008);
        ctx.fillStyle = 'rgba(190,220,255,0.6)';
        ctx.font = font(s * 0.018, 600);
        ctx.fillText(it.desc, left + s * 0.012, y + s * 0.022);
        ctx.textAlign = 'right';
        ctx.fillStyle = owned ? C.accent2 : (affordable ? C.gold : C.warn);
        ctx.font = font(s * 0.021, 800);
        ctx.fillText(owned ? 'AÇIK' : M.formatScore(it.cost) + ' KREDİ', left + panelW - s * 0.026, y);
        this.controls.push({
          id: 'up:' + it.id, x: left - s * 0.012, y: y - bh / 2, w: panelW, h: bh
        });
        y += bh + s * 0.018;
      }
      this.buttons.close.y = 0.885;
      this.buttons.close.x = 0.5 * (left * 2 + panelW) / w;
      this.buttons.close.w = Math.min(0.36, panelW / w * 0.9);
      this._button('close', s, w, h, true);
    }

    _drawToast(s, w, h) {
      if (this.toastT <= 0) return;
      const ctx = this.ctx;
      const t = Math.min(1, this.toastT / 0.25);
      ctx.save();
      ctx.globalAlpha = t;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = font(s * 0.04, 900);
      ctx.fillStyle = this.toastColor;
      ctx.shadowColor = this.toastColor;
      ctx.shadowBlur = s * 0.03;
      ctx.fillText(this.toastMsg, w / 2, h * 0.30);
      ctx.restore();
    }

    _drawTouch(s, w, h) {
      const ctx = this.ctx;
      const g = this.game;
      const bt = this.controls;
      const pad = s * 0.05;
      const big = s * 0.15;
      // left cluster
      const left = { x: pad + big * 0.55, y: h - pad - big * 0.55 };
      const right = { x: pad + big * 1.9, y: h - pad - big * 0.55 };
      const drift = { x: w - pad - big * 0.55, y: h - pad - big * 0.55 };
      const boost = { x: w - pad - big * 1.9, y: h - pad - big * 0.55 };
      this._touchBtn(left, big * 0.5, '<', g.input.left, false);
      this._touchBtn(right, big * 0.5, '>', g.input.right, false);
      this._touchBtn(drift, big * 0.46, 'DRIFT', g.input.drift, true);
      this._touchBtn(boost, big * 0.46, 'TURBO', g.input.boost, true);
      // pause + sound toggle (top right, stacked)
      this._touchBtn({ x: w - pad - s * 0.02, y: pad + s * 0.032 }, s * 0.026, '| |', false, false, true);
      const muted = G.Sound && G.Sound.muted;
      this._touchBtn({ x: w - pad - s * 0.02, y: pad + s * 0.112 }, s * 0.024,
        muted ? 'OFF' : 'SES', false, false, true);
      for (const [c, id] of [[left, 'left'], [right, 'right'], [drift, 'drift'], [boost, 'boost']]) {
        bt.push({ id, x: c.x - big * 0.5, y: c.y - big * 0.5, w: big, h: big });
      }
      bt.push({ id: 'pause', x: w - pad - s * 0.06, y: pad - s * 0.01, w: s * 0.09, h: s * 0.08 });
      bt.push({ id: 'mute', x: w - pad - s * 0.06, y: pad + s * 0.07, w: s * 0.09, h: s * 0.08 });
      // throttle is automatic on mobile; hint it once
    }

    _touchBtn(c, r, label, active, round, small) {
      const ctx = this.ctx;
      ctx.save();
      ctx.beginPath();
      ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
      ctx.fillStyle = active ? 'rgba(57,230,255,0.35)' : 'rgba(8,16,28,0.45)';
      ctx.fill();
      ctx.strokeStyle = active ? 'rgba(120,240,255,0.9)' : 'rgba(140,190,230,0.40)';
      ctx.lineWidth = Math.max(1, r * 0.06);
      ctx.stroke();
      ctx.fillStyle = active ? '#ffffff' : 'rgba(220,240,255,0.75)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = font(r * (small ? 0.9 : (label.length > 2 ? 0.42 : 1.1)), 800);
      ctx.fillText(label, c.x, c.y + r * 0.04);
      ctx.restore();
    }

    /* ------------------------------------------------------- hit tests -- */
    hit(x, y) {
      for (let i = this.controls.length - 1; i >= 0; i--) {
        const c = this.controls[i];
        if (x >= c.x && x <= c.x + c.w && y >= c.y && y <= c.y + c.h) return c.id;
      }
      return null;
    }

    isPressed(id) { return !!this.pressed[id]; }

    beginFrame() { this.controls.length = 0; }
  }

  G.HUD = HUD;
})(window.G = window.G || {});
