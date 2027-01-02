(() => {
  if (window.stopBagdBot) window.stopBagdBot();

  const SPECIAL_DURATION = {
    isra: 480, yaghya: 420, aggies: 45, imraan: 360,
    ibrahim: 420, umar: 360, ammaarah: 480, bag: 360, mascot: 480
  };

  const origFetch = window.fetch.bind(window);
  const origRAF = window.requestAnimationFrame.bind(window);
  let lastSeed = null;
  let sim = null;
  let lastSeedUsed = null;
  let running = true;
  let lastTime = 0;
  let accum = 0;
  let patchedCanvas = null;
  let origSetPointerCapture = null;

  window.fetch = async (...args) => {
    const res = await origFetch(...args);
    try {
      const url = typeof args[0] === "string" ? args[0] : args[0]?.url || "";
      if (url.includes("/api/arcade") && args[1]?.body) {
        const body = JSON.parse(args[1].body);
        if (body.action === "start") {
          const data = await res.clone().json();
          if (typeof data.seed === "number") {
            lastSeed = data.seed >>> 0;
            console.log("[BAGD v15] Captured seed:", lastSeed);
          }
        }
      }
    } catch {}
    return res;
  };

  function getActiveCrew() {
    try { return localStorage.getItem("bagd-crew-v2") || "bag"; }
    catch { return "bag"; }
  }
  function rand(state) {
    state.seed = (Math.imul(state.seed, 1664525) + 1013904223) >>> 0;
    return state.seed / 4294967296;
  }
  function platX(p, pt) {
    return p.x + p.amp * Math.sin(pt * p.speed + p.phase);
  }
  function platSolid(p, tick) {
    return !p.broken && (p.kind !== 3 || Math.floor((tick + p.phase * 29) / 85) % 3 !== 2);
  }
  function makePlat(x, y, w, item, kind, phase, amp = 0, speed = 0.034) {
    return { x, y, w, item, got: false, kind, phase, broken: 0, amp, speed };
  }
  function genPlatforms(e) {
    while (e.lastY < e.camera + 640 + 230) {
      const t = Math.min(1, Math.max(0, (e.lastY - 130) / 4100));
      const n = e.lastY + 94 + t * 20 + rand(e) * (13 + t * 10);
      const r = 94 - t * 54 - rand(e) * 9;
      const i = r / 2 + 15;
      const o = Math.max(i, Math.min(360 - i, e.lastX + (rand(e) - 0.5) * (170 + t * 95)));
      const s = rand(e);
      const kind = n < 340 ? 0 : s < 0.075 ? 1 : n > 1300 && s < 0.28 ? 2 : n > 450 && s < 0.48 ? 4 : 0;
      const amp = kind === 4 ? Math.min(o - i, 360 - o - i, 12 + t * 30) : 0;
      const d = rand(e);
      const f = rand(e);
      let item = null;
      if (d < 0.44) {
        item = f < 0.72 ? "crisp" : f < 0.83 ? "lemon" : f < 0.91 ? "guac" : f < 0.965 ? "tag" : "truck";
      }
      e.platforms.push(makePlat(o, n, r, item, kind, rand(e) * 6.28, amp, 0.028 + t * 0.028));
      if (n > 1800 && rand(e) < 0.24) {
        const tx = o < 180 ? Math.min(315, o + 110) : Math.max(45, o - 110);
        e.platforms.push({ ...makePlat(tx, n, Math.max(34, r * 0.9), null, 3, rand(e) * 6.28), alternate: true });
      }
      e.lastY = n;
      e.lastX = o;
    }
  }
  function createState(seed, crew) {
    const e = {
      x: 180, y: 60, vy: 12.6, vx: 0, camera: 0, peak: 60, score: 0, points: 0,
      coins: 0, tick: 0, dead: false, seed: seed >>> 0, lastX: 180, lastY: 60,
      landed: 0, shieldUntil: 0, doubleUntil: 0, rescue: false, zone: 0,
      crew: crew || "bag", charge: 0, specialUntil: 0, specialAt: -999, platformTick: 0,
      platforms: [makePlat(180, 60, 130, null, 0, 0)],
    };
    genPlatforms(e);
    return e;
  }

  function pressSpace() {
    const opts = { key: " ", code: "Space", keyCode: 32, which: 32, bubbles: true, cancelable: true };
    window.dispatchEvent(new KeyboardEvent("keydown", opts));
    window.dispatchEvent(new KeyboardEvent("keyup", opts));
  }

  function maybeActivateSpecial(sim) {
    if (sim.dead || sim.charge < 3 || sim.tick < sim.specialUntil) return;
    const isDoubleCrew = sim.crew === "bag" || sim.crew === "umar";
    if (isDoubleCrew && sim.tick < sim.doubleUntil - 60 && sim.y > sim.camera + 130) {
      return;
    }
    pressSpace();
    sim.charge = 0;
    sim.specialAt = sim.tick;
    sim.specialUntil = sim.tick + (SPECIAL_DURATION[sim.crew] || 360);
    if (sim.crew === "aggies") sim.vy = Math.max(sim.vy, 18.2);
    if (sim.crew === "isra") sim.shieldUntil = Math.max(sim.shieldUntil, sim.tick + 480);
    if (isDoubleCrew) sim.doubleUntil = Math.max(sim.doubleUntil, sim.specialUntil);
    if (sim.crew === "imraan") sim.vy = Math.max(sim.vy, 15.2);
    console.log("[BAGD v15] Activated special:", sim.crew.toUpperCase(), "at tick", sim.tick);
  }

  function sendPointerX(canvas, xInt) {
    if (patchedCanvas !== canvas) {
      if (patchedCanvas && origSetPointerCapture) {
        patchedCanvas.setPointerCapture = origSetPointerCapture;
      }
      patchedCanvas = canvas;
      origSetPointerCapture = canvas.setPointerCapture;
      canvas.setPointerCapture = () => {};
    }
    const r = canvas.getBoundingClientRect();
    const clientX = r.left + (xInt / 360) * r.width;
    const clientY = r.top + r.height * 0.5;
    canvas.dispatchEvent(new PointerEvent("pointerdown", {
      pointerId: 1, clientX, clientY, bubbles: true, cancelable: true, isPrimary: true
    }));
  }

  function simulateToPlatform(p, state) {
    let x = state.x, y = state.y, vy = state.vy, tick = state.tick, pt = state.platformTick;
    for (let step = 1; step <= 90; step++) {
      tick++;
      const special = tick < state.specialUntil;
      const maxVx = special && state.crew === "umar" ? 11.5 : 6.7;
      const steer = special && state.crew === "umar" ? 0.36 : 0.23;
      pt += special && state.crew === "yaghya" ? 0.36 : 1;
      const t = Math.max(17, Math.min(343, platX(p, pt)));
      const vx = Math.max(-maxVx, Math.min(maxVx, (t - x) * steer));
      x = Math.max(17, Math.min(343, x + vx));
      const prevY = y;
      vy -= 0.47;
      y += vy;
      if (vy < 0 && prevY >= p.y && y <= p.y) {
        const px = platX(p, pt);
        if (platSolid(p, tick) && Math.abs(x - px) < p.w / 2 + 7) {
          return {
            ok: true, landX: px, landY: p.y,
            landVy: special && state.crew === "imraan" ? 15.2 : p.kind === 1 ? 14.4 : 12.6,
            landTick: tick, landPt: pt, centerOffset: Math.abs(x - px)
          };
        }
        return { ok: false };
      }
      if (vy < 0 && y < p.y - 2) return { ok: false };
    }
    return { ok: false };
  }

  function countReachableNext(state, land, ignorePlat) {
    let count = 0, highestGain = -999;
    const mock = { ...state, x: land.landX, y: land.landY, vy: land.landVy, tick: land.landTick, platformTick: land.landPt };
    for (const q of state.platforms) {
      if (q === ignorePlat || q.broken || q.y <= land.landY - 100 || q.y > land.landY + 260) continue;
      const res = simulateToPlatform(q, mock);
      if (res.ok) { count++; highestGain = Math.max(highestGain, q.y - land.landY); }
    }
    return { count, highestGain };
  }

  function pickTargetX(state) {
    const candidates = [];
    const camDangerY = state.camera + 150;
    const isSafe = state.y > state.camera + 210;

    for (const p of state.platforms) {
      if (p.broken || p.y < state.camera - 25 || p.y > state.y + 245) continue;
      const land = simulateToPlatform(p, state);
      if (!land.ok) continue;

      const next = countReachableNext(state, land, p);
      let score = 0;

      score += (p.y - state.y) * (isSafe ? 1.45 : 1.9);
      if (p.y < camDangerY) score -= (camDangerY - p.y) * 4.5;
      score += next.count > 0 ? 150 + Math.max(0, next.highestGain * 1.1) : -650;

      score -= Math.abs(land.landX - 180) * 0.1;
      score += p.w * 0.25;
      if (p.kind === 1) score += isSafe ? 170 : 140;
      if (p.kind === 2) score -= 20;
      if (p.kind === 3) score -= 45;

      if (p.item && !p.got) {
        if (p.item === "tag") score += isSafe ? 220 : 120;
        else if (p.item === "lemon") score += isSafe ? 190 : 135;
        else if (p.item === "guac" || p.item === "truck") score += 95;
        else if (p.item === "crisp") score += isSafe ? 85 : 30;
      }
      score -= land.centerOffset * 0.55;
      candidates.push({ targetX: land.landX, score });
    }
    if (candidates.length) {
      candidates.sort((a, b) => b.score - a.score);
      return candidates[0].targetX;
    }
    let fallback = 180, bestScore = -Infinity;
    for (const p of state.platforms) {
      if (!platSolid(p, state.tick + 1) || p.y < state.camera - 20) continue;
      const fx = platX(p, state.platformTick + 10);
      const s = p.y - Math.abs(fx - state.x) * 0.5;
      if (s > bestScore) { bestScore = s; fallback = fx; }
    }
    return fallback;
  }

  function stepSim(sim, targetX) {
    if (sim.dead) return;
    sim.tick++;
    const special = sim.tick < sim.specialUntil;
    const maxVx = special && sim.crew === "umar" ? 11.5 : 6.7;
    sim.platformTick += special && sim.crew === "yaghya" ? 0.36 : 1;
    const t = Math.max(17, Math.min(343, targetX));
    sim.vx = Math.max(-maxVx, Math.min(maxVx, (t - sim.x) * (special && sim.crew === "umar" ? 0.36 : 0.23)));
    sim.x = Math.max(17, Math.min(343, sim.x + sim.vx));

    const prevY = sim.y;
    sim.vy -= 0.47;
    sim.y += sim.vy;

    if (sim.vy < 0) {
      for (let i = sim.platforms.length - 1; i >= 0; i--) {
        const p = sim.platforms[i];
        if (platSolid(p, sim.tick) && prevY >= p.y && sim.y <= p.y && Math.abs(sim.x - platX(p, sim.platformTick)) < p.w / 2 + 9) {
          sim.y = p.y;
          sim.vy = special && sim.crew === "imraan" ? 15.2 : p.kind === 1 ? 14.4 : 12.6;
          sim.landed = sim.tick;
          if (p.kind === 2) p.broken = sim.tick;
          break;
        }
      }
    }

    const magnet = special && (sim.crew === "ibrahim" || sim.crew === "mascot");
    for (const p of sim.platforms) {
      if (p.item && !p.got && Math.abs(sim.x - platX(p, sim.platformTick)) < (magnet ? 80 : 25) && Math.abs(sim.y + 20 - (p.y + 43)) < (magnet ? 72 : 24)) {
        p.got = true;
        sim.coins++;
        sim.charge = Math.min(3, sim.charge + 1);
        if (p.item === "guac") sim.shieldUntil = sim.tick + 480;
        if (p.item === "lemon") sim.vy = Math.max(sim.vy, 15.2);
        if (p.item === "truck") sim.rescue = true;
        if (p.item === "tag") sim.doubleUntil = Math.max(sim.doubleUntil, sim.tick + 480);
      }
    }

    if (sim.y > sim.peak) sim.peak = sim.y;
    const f = Math.min(1, sim.peak / 4800);
    sim.camera = Math.max(0, sim.peak - 283, sim.tick > 100 ? sim.camera + 0.65 + f * 1.65 + Math.min(0.5, sim.tick / 9000) : sim.camera);
    genPlatforms(sim);
    sim.platforms = sim.platforms.filter(p => p.y > sim.camera - 120);

    if (sim.y < sim.camera - 50) {
      if (sim.tick < sim.shieldUntil || sim.rescue) {
        if (sim.tick < sim.shieldUntil) sim.shieldUntil = 0;
        else sim.rescue = false;
        const safe = sim.platforms.find(p => p.y > sim.camera + 76 && platSolid(p, sim.tick) && !p.alternate);
        sim.y = sim.camera + 95;
        if (safe) { sim.x = platX(safe, sim.platformTick); sim.y = Math.max(sim.y, safe.y + 12); }
        sim.vy = 14.5;
      } else {
        sim.dead = true;
        console.warn("[BAGD v15] Shadow sim died at tick", sim.tick, "peak:", Math.round(sim.peak));
      }
    }
    if (sim.tick >= 36000) {
      sim.dead = true;
      console.warn("[BAGD v15] Hit 36,000-tick game cap!");
    }
  }

  function onGameFrame(now) {
    if (!running) return;
    const canvas = document.querySelector(".game-canvas");

    if (lastSeed !== null && lastSeed !== lastSeedUsed) {
      lastSeedUsed = lastSeed;
      sim = createState(lastSeed, getActiveCrew());
      accum = 0; // Keep lastTime from previous frame, matching game loop's `a`
      console.log("[BAGD v15] Tick-locked | seed:", lastSeed, "| crew:", sim.crew);
    }

    if (canvas && sim && !sim.dead) {
      if (!lastTime) lastTime = now;
      accum += Math.min(100, now - lastTime);

      let ticks = 0;
      while (accum >= 1000 / 60) {
        accum -= 1000 / 60;
        ticks++;
      }

      if (ticks > 0) {
        const targetX = Math.round(Math.max(0, Math.min(360, pickTargetX(sim))));
        sendPointerX(canvas, targetX);
        for (let k = 0; k < ticks && !sim.dead; k++) {
          if (k === 0) maybeActivateSpecial(sim);
          stepSim(sim, targetX);
        }
      }
    } else {
      accum = 0;
    }

    lastTime = now;
  }

  const onVisChange = () => { lastTime = 0; accum = 0; };
  document.addEventListener("visibilitychange", onVisChange);

  window.requestAnimationFrame = (cb) => {
    if (running && typeof cb === "function" && cb.toString().includes("1e3/60")) {
      return origRAF((now) => {
        onGameFrame(now);
        cb(now);
      });
    }
    return origRAF(cb);
  };

  window.stopBagdBot = () => {
    running = false;
    window.fetch = origFetch;
    window.requestAnimationFrame = origRAF;
    document.removeEventListener("visibilitychange", onVisChange);
    if (patchedCanvas && origSetPointerCapture) {
      patchedCanvas.setPointerCapture = origSetPointerCapture;
    }
    console.log("BAGD Shadow Bot v15 stopped.");
  };

  console.log("BAGD Shadow Bot v15 armed! Tick-locked to game RAF.");
})();
