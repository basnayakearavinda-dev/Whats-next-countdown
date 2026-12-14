// Interactive star field: canvas-rendered stars that gather into a press-and-hold
// energy bubble, then burst outward and settle into a new arrangement on release.
(() => {
  "use strict";

  const canvas = document.getElementById("starfield");
  if (!canvas) return;

  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const TAU = Math.PI * 2;
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0.35 : 1;
  const IGNORE_TARGET = "a, button, input, select, textarea, label, [role='button']";

  let width = 0;
  let height = 0;
  let dpr = 1;
  let stars = [];
  let rafId = 0;
  let lastTime = 0;

  const bubble = {
    held: false,
    pointerId: null,
    x: 0,
    y: 0,
    targetX: 0,
    targetY: 0,
    base: 140,
    radius: 0,
    energy: 0,
    influence: 0,
    burstAge: -1,
    burstFrom: 0
  };

  // Pre-rendered glow sprites keep the per-star cost to one drawImage call.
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

    bubble.base = clamp(Math.min(width, height) * 0.24, 110, 240);
    if (!bubble.held) {
      bubble.x = bubble.targetX = width / 2;
      bubble.y = bubble.targetY = height / 2;
    }
    bubble.x = clamp(bubble.x, 0, width);
    bubble.y = clamp(bubble.y, 0, height);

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
        sprite: roll < 0.24 ? 0 : roll < 0.88 ? 1 : 2,
        squash: 1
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

  function press(x, y, pointerId) {
    bubble.held = true;
    bubble.pointerId = pointerId;
    bubble.x = bubble.targetX = x;
    bubble.y = bubble.targetY = y;
    bubble.radius = bubble.base * 0.28;
    bubble.energy = 0;
    bubble.burstAge = -1;
    bubble.influence = bubble.radius * 1.9;
    document.documentElement.classList.add("stars-holding");
  }

  function release() {
    if (!bubble.held) return;

    bubble.held = false;
    bubble.pointerId = null;
    bubble.burstAge = 0;
    bubble.burstFrom = bubble.radius;
    document.documentElement.classList.remove("stars-holding");

    const reach = Math.max(bubble.radius * 1.8, bubble.base * 1.2);
    const bx = bubble.x;
    const by = bubble.y;

    for (const star of stars) {
      const dx = star.x - bx;
      const dy = star.y - by;
      const dist = Math.hypot(dx, dy);

      if (dist < reach) {
        const falloff = 1 - dist / reach;
        const power = (110 + 560 * falloff * falloff) * (0.85 + Math.random() * 0.35) * motion;

        if (dist < 6) {
          const angle = Math.random() * TAU;
          star.vx += Math.cos(angle) * power;
          star.vy += Math.sin(angle) * power;
        } else {
          star.vx += (dx / dist) * power;
          star.vy += (dy / dist) * power;
        }
      }
    }

    reshuffleHomes();
  }

  function onPointerDown(event) {
    if (!event.isPrimary) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (bubble.held) return;
    if (isInteractive(event.target)) return;
    press(event.clientX, event.clientY, event.pointerId);
  }

  function onPointerMove(event) {
    if (!bubble.held || event.pointerId !== bubble.pointerId) return;
    bubble.targetX = clamp(event.clientX, 0, width);
    bubble.targetY = clamp(event.clientY, 0, height);
  }

  function onPointerUp(event) {
    if (!bubble.held || event.pointerId !== bubble.pointerId) return;
    release();
  }

  function step(now) {
    const elapsed = lastTime ? Math.min(0.033, (now - lastTime) / 1000) : 0.016;
    lastTime = now;
    const time = now / 1000;

    updateBubble(elapsed, time);
    updateStars(elapsed, time);
    draw(elapsed, time);

    rafId = requestAnimationFrame(step);
  }

  function updateBubble(dt, time) {
    if (bubble.held) {
      bubble.energy = Math.min(1, bubble.energy + dt / 0.38);
      bubble.x += (bubble.targetX - bubble.x) * (1 - Math.exp(-16 * dt));
      bubble.y += (bubble.targetY - bubble.y) * (1 - Math.exp(-16 * dt));
      const pulse = 1 + 0.025 * Math.sin(time * 6.5);
      bubble.radius = bubble.base * (0.55 + 0.45 * easeOutCubic(bubble.energy)) * pulse;
      bubble.influence = bubble.radius * 1.9;
    } else if (bubble.burstAge >= 0) {
      bubble.burstAge += dt;
      if (bubble.burstAge > 0.65) bubble.burstAge = -1;
      bubble.energy = Math.max(0, bubble.energy - dt * 8);
    }
  }

  function updateStars(dt, time) {
    const damping = Math.exp(-3.6 * dt);
    const spring = 6.4;

    for (const star of stars) {
      let ax = (star.homeX - star.x) * spring;
      let ay = (star.homeY - star.y) * spring;

      if (bubble.held && bubble.energy > 0.02) {
        const dx = bubble.x - star.x;
        const dy = bubble.y - star.y;
        const dist = Math.hypot(dx, dy) || 0.001;
        const reach = bubble.influence;

        if (dist < reach) {
          const falloff = 1 - dist / reach;
          const pull = falloff * falloff * 1500 * bubble.energy * motion;
          ax += (dx / dist) * pull - (dy / dist) * pull * 0.65;
          ay += (dy / dist) * pull + (dx / dist) * pull * 0.65;

          // Hollow core: keep a small clear centre so the stars orbit the bubble
          // instead of collapsing into a single bright blob.
          const core = bubble.radius * 0.24;
          if (dist < core) {
            const push = (1 - dist / core) * 1000 * bubble.energy * motion;
            ax -= (dx / dist) * push;
            ay -= (dy / dist) * push;
          }

          star.squash = 1 + falloff * 0.5 * bubble.energy;
        } else {
          star.squash = 1;
        }
      } else {
        star.squash = 1;
      }

      star.vx = (star.vx + ax * dt) * damping;
      star.vy = (star.vy + ay * dt) * damping;
      star.x += star.vx * dt;
      star.y += star.vy * dt;

      // Keep the field on screen even after a strong burst.
      if (star.x < 4) { star.x = 4; star.vx = Math.abs(star.vx) * 0.35; }
      if (star.x > width - 4) { star.x = width - 4; star.vx = -Math.abs(star.vx) * 0.35; }
      if (star.y < 4) { star.y = 4; star.vy = Math.abs(star.vy) * 0.35; }
      if (star.y > height - 4) { star.y = height - 4; star.vy = -Math.abs(star.vy) * 0.35; }
    }
  }

  function draw(dt, time) {
    ctx.clearRect(0, 0, width, height);

    if (bubble.held || bubble.burstAge >= 0) drawBubbleGlow(time);

    ctx.globalCompositeOperation = "source-over";

    for (const star of stars) {
      const flicker = 0.62 + 0.38 * Math.sin(time * star.rate + star.phase);
      let alpha = star.alpha * flicker;
      let size = star.size * star.squash;

      if (bubble.held && bubble.energy > 0.02) {
        const dx = bubble.x - star.x;
        const dy = bubble.y - star.y;
        const near = 1 - Math.min(1, Math.hypot(dx, dy) / bubble.influence);
        if (near > 0) {
          alpha += 0.4 * near * bubble.energy;
          size += 6 * near * bubble.energy;
        }
      }

      ctx.globalAlpha = clamp(alpha, 0, 1);
      ctx.drawImage(
        glowSprites[star.sprite],
        star.x - size / 2,
        star.y - size / 2,
        size,
        size
      );
    }

    ctx.globalAlpha = 1;

    if (bubble.burstAge >= 0) drawBurstRing();
  }

  function drawBubbleGlow(time) {
    const e = bubble.energy;
    const r = Math.max(4, bubble.radius);

    ctx.save();
    ctx.globalCompositeOperation = "lighter";

    if (e > 0.01) {
      const grad = ctx.createRadialGradient(bubble.x, bubble.y, r * 0.06, bubble.x, bubble.y, r);
      grad.addColorStop(0, `rgba(206,244,255,${0.04 + 0.05 * e})`);
      grad.addColorStop(0.55, `rgba(150,214,234,${0.04 + 0.06 * e})`);
      grad.addColorStop(0.86, `rgba(128,202,226,${0.09 + 0.10 * e})`);
      grad.addColorStop(1, "rgba(95,165,200,0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(bubble.x, bubble.y, r, 0, TAU);
      ctx.fill();

      const halo = 0.45 + 0.55 * Math.sin(time * 5.2);
      ctx.strokeStyle = `rgba(190,238,250,${(0.16 + 0.18 * e) * (0.7 + 0.3 * halo)})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(bubble.x, bubble.y, r * 0.985, 0, TAU);
      ctx.stroke();
    }

    ctx.restore();
  }

  function drawBurstRing() {
    const progress = clamp(bubble.burstAge / 0.62, 0, 1);
    const eased = easeOutCubic(progress);
    const r = bubble.burstFrom * (0.6 + 1.75 * eased);
    const fade = 1 - progress;

    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.strokeStyle = `rgba(198,242,252,${fade * 0.5})`;
    ctx.lineWidth = 0.5 + 2.4 * fade;
    ctx.beginPath();
    ctx.arc(bubble.x, bubble.y, r, 0, TAU);
    ctx.stroke();

    const flash = Math.max(0, 1 - progress * 3.2);
    if (flash > 0) {
      const grad = ctx.createRadialGradient(bubble.x, bubble.y, 0, bubble.x, bubble.y, bubble.burstFrom * 0.8);
      grad.addColorStop(0, `rgba(225,250,255,${0.18 * flash})`);
      grad.addColorStop(1, "rgba(160,220,240,0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(bubble.x, bubble.y, bubble.burstFrom * 0.8, 0, TAU);
      ctx.fill();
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
