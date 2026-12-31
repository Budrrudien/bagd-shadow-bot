(() => {
  if (window.stopBagdBot) window.stopBagdBot();

  const SPECIAL_DURATION = {
    isra: 480, yaghya: 420, aggies: 45, imraan: 360,
    ibrahim: 420, umar: 360, ammaarah: 480, bag: 360, mascot: 480
  };

  const origFetch = window.fetch.bind(window);
  let lastSeed = null;
  let sim = null;
  let lastSeedUsed = null;
  let running = true;
  let lastTime = 0;
  let accum = 0;

  window.fetch = async (...args) => {
    const res = await origFetch(...args);
    try {
      const url = typeof args[0] === "string" ? args[0] : args[0]?.url || "";
      if (url.includes("/api/arcade") && args[1]?.body) {
        const body = JSON.parse(args[1].body);
        if (body.action === "start") {
          const clone = res.clone();
          const data = await clone.json();
          if (typeof data.seed === "number") {
            lastSeed = data.seed >>> 0;
            console.log("[BAGD v14] Captured seed:", lastSeed);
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
    document.dispatchEvent(new KeyboardEvent("keydown", opts));
    setTimeout(() => {
      window.dispatchEvent(new KeyboardEvent("keyup", opts));
      document.dispatchEvent(new KeyboardEvent("keyup", opts));
    }, 30);
  }

  function maybeActivateSpecial(sim) {
    if (sim.dead || sim.charge < 3 || sim.tick < sim.specialUntil) return;
    // Smart Special Chaining: don't waste bag/umar 2x while a Golden Tag still has > 60 ticks left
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
    console.log("[BAGD v14] Chained special:", sim.crew.toUpperCase(), "at tick", sim.tick);
  }

  function sendPointerX(canvas, x360) {
    const r = canvas.getBoundingClientRect();
    const clientX = r.left + (Math.max(0, Math.min(360, x360)) / 360) * r.width;
    const clientY = r.top + r.height * 0.5;
    canvas.dispatchEvent(new PointerEvent("pointerdown", {
      pointerId: 1, clientX, clientY, bubbles: true, cancelable: true, isPrimary: true
    }));
    canvas.dispatchEvent(new PointerEvent("pointermove", {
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
    const mock = { ...state, x: land.landX, y: land.landY, vy: land.landVy, tick: land.landTick, platformTick: land.landPt
