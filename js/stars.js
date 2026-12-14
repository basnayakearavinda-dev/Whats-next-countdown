// Interactive star field with a black-hole gravity well: press and hold to grow
// a dark lens with an accretion disk while stars spiral inward; release to burst.
(() => {
  "use strict";

  const canvas = document.getElementById("starfield");
  if (!canvas) return;

  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const lens = document.getElementById("gravity-lens");
  const TAU = Math.PI * 2;
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0.4 : 1;
  const IGNORE_TARGET = "a, button, input, select, textarea, label, [role='button']";

  let width = 0;
  let height = 0;
  let dpr = 1;
  let stars = [];
  let diskParticles = [];
  let burstParticles = [];
  let rafId = 0;
  let lastTime = 0;
  let lensOn = false;

  const hole = {
    held: false,
    pointerId: null,
    x: 0,
    y: 0,
    targetX: 0,
    targetY: 0,
    base: 140,
    form: 0,
    charge: 0,
    influence: 0,
    tilt: -0.32,
    squash: 0.38,
    cosT: 1,
    sinT: 0,
    burstAge: -1,
    burstCharge: 0
  };

  const PARTICLE_COLORS = [
    [255, 214, 168],
    [255, 236, 206],
    [178, 224, 255],
    [132, 194, 255],
    [226, 240, 255]
  ];

  // Pre-rendered glow sprites keep the per-particle cost to one drawImage call.
  const glowSprites = createGlowSprites();

  function createGlowSprites() {
    const palettes = [
      ["rgba(255,255,255,1)", "rgba(222,246,255,.62)", "rgba(168,224,244,.10)"],
      ["rgba(238,252,255,1)", "rgba(185,230,239,.55)", "rgba(120,190,220,.08)"],
      ["rgba(255,250,238,1)", "rgba(255,226,182,.55)", "rgba(230,184,121,.08)"]
    ];
    return palettes.map(([inner, mid, outer]) => {
      const size = 64;
      const sprite = document.createElement("canvas");
      sprite.width = sprite.height = size;
      const g = sprite.getContext("2d");
      const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
      grad.addColorStop(0, inner);
      grad.addColorStop(0.16, mid);
      grad.addColorStop(0.5, outer);
      grad.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = grad;
      g.fillRect(0, 0, size, size);
      return sprite;
    });
  }

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const easeOutCubic = t => 1 - Math.pow(1 - t, 3);

  function resize() {
    const nextWidth = Math.max(1, window.innerWidth);
    const nextHeight = Math.max(1, window.innerHeight);
    const changed = nextWidth !== width || nextHeight !== height;

    width = nextWidth;
    height = nextHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    hole.base = clamp(Math.min(width, height) * 0.24, 110, 240);
    hole.influence = hole.base;
    if (!hole.held) {
      hole.x = hole.targetX = width / 2;
      hole.y = hole.targetY = height / 2;
    }
    hole.x = clamp(hole.x, 0, width);
    hole.y = clamp(hole.y, 0, height);

    if (changed) createStars();
  }

  function makeHomePositions(count) {
    const aspect = width / Math.max(1, height);
    const cols = Math.max(1, Math.round(Math.sqrt(count * aspect)));
    const rows = Math.max(1, Math.ceil(count / cols));
    const cellW = width / cols;
    const cellH = height / rows;
    const positions = [];

    for (let row = 0; row < rows && positions.length < count; row++) {
      for (let col = 0; col < cols && positions.length < count; col++) {
        positions.push({
          x: clamp((col + 0.5) * cellW + (Math.random() - 0.5) * cellW * 0.82, 6, width - 6),
          y: clamp((row + 0.5) * cellH + (Math.random() - 0.5) * cellH * 0.82, 6, height - 6)
        });
      }
    }
    return positions;
  }

  function createStars() {
    const count = Math.round(clamp((width * height) / 7200, 90, 240));

    stars = makeHomePositions(count).map(({ x, y }) => {
      const roll = Math.random();
      return {
        x,
        y,
        homeX: x,
        homeY: y,
        vx: 0,
        vy: 0,
        size: 9 + Math.pow(Math.random(), 2.4) * 26,
        alpha: 0.24 + Math.random() * 0.5,
        phase: Math.random() * TAU,
        rate: 0.5 + Math.random() * 1.6,
        sprite: roll < 0.24 ? 0 : roll < 0.88 ? 1 : 2
      };
    });
  }

  // Re-randomize the resting layout while keeping it evenly spread: build a fresh
  // jittered grid and let each star claim its nearest free slot.
  function reshuffleHomes() {
    const positions = makeHomePositions(stars.length);
    const claimed = new Uint8Array(stars.length);

    for (const pos of positions) {
      let best = -1;
      let bestDist = Infinity;

      for (let i = 0; i < stars.length; i++) {
        if (claimed[i]) continue;
        const dx = stars[i].homeX - pos.x;
        const dy = stars[i].homeY - pos.y;
        const dist = dx * dx + dy * dy;
        if (dist < bestDist) {
          bestDist = dist;
          best = i;
        }
      }

      if (best < 0) break;
      claimed[best] = 1;
      stars[best].homeX = pos.x;
      stars[best].homeY = pos.y;
    }
  }

  function isInteractive(target) {
    return target instanceof Element && Boolean(target.closest(IGNORE_TARGET));
  }

  function spawnDiskParticles() {
    diskParticles = [];
    const count = Math.round(clamp((width * height) / 15000, 30, 70));

    for (let i = 0; i < count; i++) {
      const color = PARTICLE_COLORS[(Math.random() * PARTICLE_COLORS.length) | 0];
      diskParticles.push({
        angle: Math.random() * TAU,
        radius: 0.5 + Math.random() * 0.62,
        speed: (0.4 + Math.random() * 0.8) * (0.85 + Math.random() * 0.4),
        size: 0.6 + Math.random() * 1.5,
        alphaBase: 0.35 + Math.random() * 0.45,
        twinkle: 0.8 + Math.random() * 1.8,
        phase: Math.random() * TAU,
        color,
        sprite: color[2] < color[0] ? 2 : 1,
        x: 0,
        y: 0,
        alpha: 0
      });
    }
  }

  function press(x, y, pointerId) {
    hole.held = true;
    hole.pointerId = pointerId;
    hole.x = hole.targetX = x;
    hole.y = hole.targetY = y;
    hole.form = 0;
    hole.charge = 0;
    hole.influence = hole.base;
    hole.burstAge = -1;
    hole.burstCharge = 0;
    lensOn = true;
    spawnDiskParticles();
    burstParticles = [];
    document.documentElement.classList.add("stars-holding");
    if (lens) lens.classList.add("is-active");
  }

  function release() {
    if (!hole.held) return;

    hole.held = false;
    hole.pointerId = null;
    hole.burstAge = 0;
    hole.burstCharge = Math.max(0.1, hole.charge);
    document.documentElement.classList.remove("stars-holding");

    const bx = hole.x;
    const by = hole.y;
    const charge = hole.burstCharge;
    const reach = hole.base * (1.5 + 0.9 * charge);

    for (const star of stars) {
      const dx = star.x - bx;
      const dy = star.y - by;
      const dist = Math.hypot(dx, dy);
      const falloff = clamp(1 - dist / (reach * 1.25), 0, 1);
      const power = (170 + (620 + 860 * charge) * falloff) * (0.85 + Math.random() * 0.35) * motion;

      // Cancel the inward momentum so the burst reads as a clean explosion.
      star.vx *= 0.22;
      star.vy *= 0.22;

      if (dist < 6) {
        const angle = Math.random() * TAU;
        star.vx += Math.cos(angle) * power;
        star.vy += Math.sin(angle) * power;
      } else {
        star.vx += (dx / dist) * power;
        star.vy += (dy / dist) * power;
      }
    }

    spawnBurstParticles();
    reshuffleHomes();
  }

  function spawnBurstParticles() {
    const bx = hole.x;
    const by = hole.y;
    const charge = hole.burstCharge;

    for (const p of diskParticles) {
      const dx = p.x - bx;
      const dy = p.y - by;
      const dist = Math.hypot(dx, dy) || 1;
      const speed = (240 + 820 * charge) * (0.55 + Math.random() * 0.7) * motion;
      const life = 0.55 + Math.random() * 0.7;

      burstParticles.push({
        x: p.x,
        y: p.y,
        px: p.x,
        py: p.y,
        vx: (dx / dist) * speed + (Math.random() - 0.5) * 180,
        vy: (dy / dist) * speed + (Math.random() - 0.5) * 180,
        life,
        maxLife: life,
        size: p.size,
        color: p.color,
        sprite: p.sprite,
        alpha: 1
      });
    }

    for (let i = 0; i < 28; i++) {
      const angle = Math.random() * TAU;
      const speed = (260 + 780 * charge) * (0.45 + Math.random() * 0.85) * motion;
      const color = PARTICLE_COLORS[(Math.random() * PARTICLE_COLORS.length) | 0];
      const life = 0.45 + Math.random() * 0.8;

      burstParticles.push({
        x: bx + Math.cos(angle) * 6,
        y: by + Math.sin(angle) * 6,
        px: bx,
        py: by,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life,
        maxLife: life,
        size: 0.7 + Math.random() * 1.5,
        color,
        sprite: color[2] < color[0] ? 2 : 1,
        alpha: 1
      });
    }

    diskParticles = [];
  }

  function onPointerDown(event) {
    if (!event.isPrimary) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (hole.held) return;
    if (isInteractive(event.target)) return;
    press(event.clientX, event.clientY, event.pointerId);
  }

  function onPointerMove(event) {
    if (!hole.held || event.pointerId !== hole.pointerId) return;
    hole.targetX = clamp(event.clientX, 0, width);
    hole.targetY = clamp(event.clientY, 0, height);
  }

  function onPointerUp(event) {
    if (!hole.held || event.pointerId !== hole.pointerId) return;
    release();
  }

  function step(now) {
    const elapsed = lastTime ? Math.min(0.033, (now - lastTime) / 1000) : 0.016;
    lastTime = now;
    const time = now / 1000;

    updateHole(elapsed, time);
    updateStars(elapsed, time);
    updateDiskParticles(elapsed, time);
    updateBurstParticles(elapsed);
    draw(time);

    rafId = requestAnimationFrame(step);
  }

  function updateHole(dt, time) {
    if (hole.held) {
      hole.form = Math.min(1, hole.form + dt / 0.85);
      hole.charge = Math.min(1, hole.charge + dt / 4.2);

      const follow = 1 - Math.exp(-18 * dt);
      hole.x += (hole.targetX - hole.x) * follow;
      hole.y += (hole.targetY - hole.y) * follow;

      hole.influence = hole.base * (1.05 + 0.85 * hole.charge) * (1 + 0.03 * Math.sin(time * 0.9));
      hole.tilt = -0.32 + 0.06 * Math.sin(time * 0.31);
      hole.squash = 0.36 + 0.06 * Math.sin(time * 0.47 + 1.2);
      hole.cosT = Math.cos(hole.tilt);
      hole.sinT = Math.sin(hole.tilt);

      updateLens(1, time);
    } else if (hole.burstAge >= 0) {
      hole.burstAge += dt;
      hole.form = Math.max(0, hole.form - dt * 5);
      updateLens(clamp(1 - hole.burstAge / 0.22, 0, 1), time);

      if (hole.burstAge > 0.95) {
        hole.burstAge = -1;
        hole.form = 0;
        hole.charge = 0;
        lensOff();
      }
    } else if (lensOn) {
      lensOff();
    }
  }

  function lensOff() {
    if (lens) lens.classList.remove("is-active");
    lensOn = false;
  }

  function updateLens(multiplier, time) {
    if (!lens) return;
    const scale = (hole.base / 240) * (0.52 + 0.62 * hole.form + 0.14 * hole.charge);
    const pulse = 0.92 + 0.08 * Math.sin(time * 3.2);
    const opacity = clamp(multiplier * hole.form * pulse, 0, 1);

    lens.style.transform = `translate3d(${hole.x.toFixed(1)}px, ${hole.y.toFixed(1)}px, 0) scale(${scale.toFixed(3)})`;
    lens.style.opacity = opacity.toFixed(3);
  }

  function updateStars(dt, time) {
    const dampingNormal = Math.exp(-3.6 * dt);
    const dampingCapture = Math.exp(-1.25 * dt);

    for (const star of stars) {
      let ax = (star.homeX - star.x) * 6.4;
      let ay = (star.homeY - star.y) * 6.4;
      let damping = dampingNormal;

      if (hole.held && hole.form > 0.03) {
        const dx = hole.x - star.x;
        const dy = hole.y - star.y;
        const dist = Math.hypot(dx, dy) || 0.001;

        if (dist < hole.influence) {
          const falloff = 1 - dist / hole.influence;
          const capture = Math.pow(falloff, 1.35);

          // The home spring weakens inside the well so gravity takes over.
          ax *= 1 - 0.8 * capture;
          ay *= 1 - 0.8 * capture;

          const gravity = (450 + 3600 * hole.charge) * capture * hole.form;
          const swirl = gravity * (0.55 + 0.2 * Math.sin(time * 0.8 + star.phase));

          ax += (dx / dist) * gravity - (dy / dist) * swirl;
          ay += (dy / dist) * gravity + (dx / dist) * swirl;
          damping = dampingCapture;
        }
      }

      star.vx = (star.vx + ax * dt) * damping;
      star.vy = (star.vy + ay * dt) * damping;

      const speedSq = star.vx * star.vx + star.vy * star.vy;
      if (speedSq > 2000 * 2000) {
        const scale = 2000 / Math.sqrt(speedSq);
        star.vx *= scale;
        star.vy *= scale;
      }

      star.x += star.vx * dt;
      star.y += star.vy * dt;

      if (star.x < 4) { star.x = 4; star.vx = Math.abs(star.vx) * 0.35; }
      if (star.x > width - 4) { star.x = width - 4; star.vx = -Math.abs(star.vx) * 0.35; }
      if (star.y < 4) { star.y = 4; star.vy = Math.abs(star.vy) * 0.35; }
      if (star.y > height - 4) { star.y = height - 4; star.vy = -Math.abs(star.vy) * 0.35; }
    }
  }

  function updateDiskParticles(dt, time) {
    if (!diskParticles.length) return;

    for (const p of diskParticles) {
      p.angle += p.speed * (0.7 + 2.1 * hole.charge) * dt;

      const r = hole.base * p.radius;
      const x = Math.cos(p.angle) * r;
      const y = Math.sin(p.angle) * r * hole.squash;
      p.x = hole.x + x * hole.cosT - y * hole.sinT;
      p.y = hole.y + x * hole.sinT + y * hole.cosT;

      const shimmer = 0.4 + 0.6 * (0.5 + 0.5 * Math.sin(p.angle * 2.1 + time * p.twinkle + p.phase));
      p.alpha = p.alphaBase * shimmer * hole.form;
    }
  }

  function updateBurstParticles(dt) {
    if (!burstParticles.length) return;

    for (const p of burstParticles) {
      p.life -= dt;
      p.px = p.x;
      p.py = p.y;
      p.x += p.vx * dt;
      p.y += p.vy * dt;

      const drag = Math.exp(-1.2 * dt);
      p.vx *= drag;
      p.vy *= drag;
      p.alpha = Math.max(0, p.life / p.maxLife);
    }

    burstParticles = burstParticles.filter(p => p.life > 0);
  }

  function draw(time) {
    ctx.clearRect(0, 0, width, height);

    if (hole.form > 0.01) drawAccretion(time);

    ctx.globalCompositeOperation = "source-over";
    drawStars(time);
    ctx.globalAlpha = 1;

    if (diskParticles.length) drawDiskParticles();
    if (burstParticles.length) drawBurstParticles();
    if (hole.burstAge >= 0) drawBurst(time);
  }

  function drawStars(time) {
    for (const star of stars) {
      let x = star.x;
      let y = star.y;
      let size = star.size;
      let alpha = star.alpha * (0.62 + 0.38 * Math.sin(time * star.rate + star.phase));

      if (hole.form > 0.02) {
        const dx = x - hole.x;
        const dy = y - hole.y;
        const dist = Math.hypot(dx, dy) || 1;
        const reach = hole.base * 2.1;

        if (dist < reach) {
          const near = 1 - dist / reach;
          const bend = near * near * hole.base * 0.14 * hole.form;
          x -= (dx / dist) * bend;
          y -= (dy / dist) * bend;
          alpha += 0.22 * near * hole.form;
          size *= 1 + 0.3 * near * hole.form;
        }
      }

      ctx.globalAlpha = clamp(alpha, 0, 1);
      ctx.drawImage(glowSprites[star.sprite], x - size / 2, y - size / 2, size, size);
    }
  }

  function drawAccretion(time) {
    const strength = hole.form * (0.55 + 0.45 * hole.charge);
    if (strength < 0.01) return;

    const rr = hole.base * (0.46 + 0.1 * hole.charge);

    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.translate(hole.x, hole.y);
    ctx.rotate(hole.tilt);
    ctx.scale(1, hole.squash);

    const band = ctx.createRadialGradient(0, 0, rr * 0.7, 0, 0, rr * 1.5);
    band.addColorStop(0, "rgba(255, 190, 130, 0)");
    band.addColorStop(0.45, `rgba(255, 198, 150, ${0.055 * strength})`);
    band.addColorStop(0.72, `rgba(150, 210, 255, ${0.04 * strength})`);
    band.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = band;
    ctx.beginPath();
    ctx.arc(0, 0, rr * 1.5, 0, TAU);
    ctx.fill();

    ctx.setLineDash([24, 16, 7, 28]);
    ctx.lineDashOffset = -(time * (16 + 30 * hole.charge));

    ctx.strokeStyle = `rgba(255, 206, 156, ${0.055 * strength})`;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(0, 0, rr, 0, TAU);
    ctx.stroke();

    ctx.strokeStyle = `rgba(255, 212, 168, ${0.2 * strength})`;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, rr, 0, TAU);
    ctx.stroke();

    ctx.setLineDash([10, 30, 5, 36]);
    ctx.lineDashOffset = time * (10 + 22 * hole.charge);

    ctx.strokeStyle = `rgba(146, 206, 255, ${0.05 * strength})`;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(0, 0, rr * 1.16, 0, TAU);
    ctx.stroke();

    ctx.strokeStyle = `rgba(146, 206, 255, ${0.16 * strength})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, 0, rr * 1.16, 0, TAU);
    ctx.stroke();

    ctx.strokeStyle = `rgba(226, 240, 255, ${0.1 * strength})`;
    ctx.lineWidth = 0.8;
    ctx.setLineDash([16, 9, 3, 15]);
    ctx.lineDashOffset = -(time * 42);
    ctx.beginPath();
    ctx.arc(0, 0, rr * 0.74, 0, TAU);
    ctx.stroke();

    ctx.setLineDash([]);
    ctx.restore();
  }

  function projectDisk(angle, radiusFrac) {
    const r = hole.base * radiusFrac;
    const x = Math.cos(angle) * r;
    const y = Math.sin(angle) * r * hole.squash;
    return {
      x: hole.x + x * hole.cosT - y * hole.sinT,
      y: hole.y + x * hole.sinT + y * hole.cosT
    };
  }

  function drawDiskParticles() {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";

    for (const p of diskParticles) {
      if (p.alpha < 0.015) continue;

      const tail = projectDisk(p.angle - (0.05 + 0.12 * Math.min(1, p.speed)), p.radius);
      const [r, g, b] = p.color;

      ctx.strokeStyle = `rgba(${r},${g},${b},${p.alpha * 0.45})`;
      ctx.lineWidth = Math.max(0.6, p.size * 0.9);
      ctx.beginPath();
      ctx.moveTo(tail.x, tail.y);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();

      const glow = p.size * (5 + 2.5 * hole.charge);
      ctx.globalAlpha = clamp(p.alpha, 0, 1);
      ctx.drawImage(glowSprites[p.sprite], p.x - glow / 2, p.y - glow / 2, glow, glow);
    }

    ctx.globalAlpha = 1;
    ctx.restore();
  }

  function drawBurstParticles() {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";

    for (const p of burstParticles) {
      if (p.alpha <= 0.01) continue;
      const [r, g, b] = p.color;

      ctx.strokeStyle = `rgba(${r},${g},${b},${p.alpha * 0.5})`;
      ctx.lineWidth = Math.max(0.5, p.size * 0.9);
      ctx.beginPath();
      ctx.moveTo(p.px, p.py);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();

      const glow = p.size * 7;
      ctx.globalAlpha = clamp(p.alpha, 0, 1);
      ctx.drawImage(glowSprites[p.sprite], p.x - glow / 2, p.y - glow / 2, glow, glow);
    }

    ctx.globalAlpha = 1;
    ctx.restore();
  }

  function drawBurst(time) {
    const age = hole.burstAge;
    if (age > 0.95) return;
    const charge = hole.burstCharge;

    ctx.save();
    ctx.globalCompositeOperation = "lighter";

    // Expanding shockwave built from broken, wobbling arcs rather than a clean ring.
    for (let ring = 0; ring < 3; ring++) {
      const progress = clamp((age - ring * 0.05) / 0.72, 0, 1);
      if (progress <= 0 || progress >= 1) continue;

      const radius = hole.base * (0.4 + (1.9 + ring * 0.5) * easeOutCubic(progress));
      const alpha = (1 - progress) * (0.26 + 0.24 * charge);
      const segments = 30;

      for (let s = 0; s < segments; s++) {
        const a0 = (s / segments) * TAU + ring * 0.55;
        const wobble = 1 + 0.06 * Math.sin(a0 * 3.1 + ring * 2.3 + time * 0.7);
        const width = 0.02 + 0.1 * (0.5 + 0.5 * Math.sin(a0 * 4.7 + ring + time * 1.6));
        const density = 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(a0 * 2.3 + ring * 3.1 + time * 0.9));

        ctx.strokeStyle = `rgba(170, 208, 255, ${alpha * density * 0.22})`;
        ctx.lineWidth = (3 + 5 * (1 - progress)) * (ring === 1 ? 0.8 : 1);
        ctx.beginPath();
        ctx.arc(hole.x, hole.y, radius * wobble, a0, a0 + width);
        ctx.stroke();

        ctx.strokeStyle = `rgba(210, 234, 255, ${alpha * density})`;
        ctx.lineWidth = (0.7 + 2 * (1 - progress)) * (ring === 1 ? 0.8 : 1);
        ctx.beginPath();
        ctx.arc(hole.x, hole.y, radius * wobble, a0, a0 + width);
        ctx.stroke();
      }
    }

    // Fast radial rays for the initial punch.
    const rayFade = clamp(1 - age / 0.34, 0, 1);
    if (rayFade > 0) {
      const rayCount = 16;
      for (let i = 0; i < rayCount; i++) {
        const angle = (i / rayCount) * TAU + 0.19 * Math.sin(i * 7.3);
        const near = hole.base * (0.28 + 0.12 * Math.sin(i * 2.7 + age * 6));
        const far = hole.base * (0.55 + 0.7 * Math.abs(Math.sin(i * 3.9 + 0.6))) * (1 + age * 1.7);
        const alpha = rayFade * (0.08 + 0.08 * charge);
        const x0 = hole.x + Math.cos(angle) * near;
        const y0 = hole.y + Math.sin(angle) * near;
        const x1 = hole.x + Math.cos(angle) * far;
        const y1 = hole.y + Math.sin(angle) * far;

        ctx.strokeStyle = `rgba(190, 220, 255, ${alpha * 0.4})`;
        ctx.lineWidth = 3.4;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();

        ctx.strokeStyle = `rgba(235, 244, 255, ${alpha})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();
      }
    }

    const flash = clamp(1 - age / 0.5, 0, 1);
    if (flash > 0) {
      const radius = hole.base * (1.1 + 1.2 * charge);
      const glow = ctx.createRadialGradient(hole.x, hole.y, 0, hole.x, hole.y, radius);
      glow.addColorStop(0, `rgba(255, 244, 220, ${0.34 * flash})`);
      glow.addColorStop(0.3, `rgba(255, 206, 150, ${0.16 * flash})`);
      glow.addColorStop(1, "rgba(90, 150, 255, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(hole.x, hole.y, radius, 0, TAU);
      ctx.fill();

      const coreFlash = clamp(1 - age / 0.16, 0, 1);
      if (coreFlash > 0) {
        ctx.fillStyle = `rgba(255, 252, 240, ${0.5 * coreFlash})`;
        ctx.beginPath();
        ctx.arc(hole.x, hole.y, hole.base * (0.12 + 0.2 * (1 - coreFlash)), 0, TAU);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  window.addEventListener("pointerdown", onPointerDown, { passive: true });
  window.addEventListener("pointermove", onPointerMove, { passive: true });
  window.addEventListener("pointerup", onPointerUp, { passive: true });
  window.addEventListener("pointercancel", onPointerUp, { passive: true });
  window.addEventListener("blur", release);

  window.addEventListener("resize", resize);

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      release();
      cancelAnimationFrame(rafId);
      rafId = 0;
      lastTime = 0;
    } else if (!rafId) {
      resize();
      rafId = requestAnimationFrame(step);
    }
  });

  resize();
  rafId = requestAnimationFrame(step);
})();
