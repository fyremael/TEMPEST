(() => {
  "use strict";

  const LANES = 16;
  const TWO_PI = Math.PI * 2;
  const TAU_LANE = TWO_PI / LANES;
  const STORAGE_KEY = "tempest.vector.hiscore";

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");
  const overlay = document.getElementById("overlay");
  const overlayTitle = document.getElementById("overlayTitle");
  const startButton = document.getElementById("startButton");
  const hud = {
    score: document.getElementById("score"),
    wave: document.getElementById("wave"),
    hiScore: document.getElementById("hiScore"),
    lives: document.getElementById("lives"),
    zapper: document.getElementById("zapper"),
  };

  const buttons = {
    left: document.getElementById("leftButton"),
    right: document.getElementById("rightButton"),
    fire: document.getElementById("fireButton"),
    zap: document.getElementById("zapButton"),
  };

  const palette = {
    grid: "#18f8ff",
    gridSoft: "#116dff",
    yellow: "#fff75a",
    player: "#fff75a",
    shot: "#54ff81",
    flipper: "#ff3158",
    tanker: "#ff9b2e",
    spiker: "#e35cff",
    fuseball: "#ffffff",
    text: "#e9fbff",
    white: "#ffffff",
  };

  const outlines = [
    buildEllipse(1, 0.78),
    buildBox(1.04, 0.8, 0.18),
    buildPinched(1.02, 0.8, 0.18, 4),
    buildDiamond(1.04, 0.82),
    buildPinched(1, 0.78, 0.22, 3),
    buildBox(1.06, 0.76, 0.38),
  ];

  const keys = new Set();
  const held = {
    left: false,
    right: false,
    fire: false,
    zap: false,
  };

  const game = {
    mode: "attract",
    score: 0,
    hiScore: readHiScore(),
    wave: 1,
    lives: 3,
    zapperReady: true,
    player: 0.5,
    shots: [],
    enemies: [],
    particles: [],
    scoreTexts: [],
    shockwaves: [],
    playerTrails: [],
    stars: [],
    lightning: [],
    spikes: Array(LANES).fill(0),
    spawned: 0,
    quota: 22,
    spawnTimer: 0,
    fireCooldown: 0,
    deathTimer: 0,
    clearTimer: 0,
    invulnerable: 0,
    zapFlash: 0,
    flash: 0,
    flashColor: "#ffffff",
    tubePulse: 0,
    warp: 0,
    trailTimer: 0,
    shake: 0,
    time: 0,
    last: performance.now(),
    pointerDown: false,
  };

  let audio = null;
  let view = {
    width: 1,
    height: 1,
    scale: 1,
    cx: 0,
    cy: 0,
    dpr: 1,
  };

  function buildEllipse(rx, ry) {
    return Array.from({ length: LANES }, (_, i) => {
      const a = -Math.PI / 2 + i * TAU_LANE;
      return { x: Math.cos(a) * rx, y: Math.sin(a) * ry };
    });
  }

  function buildBox(rx, ry, bevel) {
    return Array.from({ length: LANES }, (_, i) => {
      const a = -Math.PI / 2 + i * TAU_LANE;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const m = Math.max(Math.abs(c) / rx, Math.abs(s) / ry);
      const corner = 1 - bevel * Math.abs(Math.sin(a * 2));
      return { x: (c / m) * corner, y: (s / m) * corner };
    });
  }

  function buildDiamond(rx, ry) {
    return Array.from({ length: LANES }, (_, i) => {
      const a = -Math.PI / 2 + i * TAU_LANE;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const m = Math.abs(c) / rx + Math.abs(s) / ry;
      return { x: c / m, y: s / m };
    });
  }

  function buildPinched(rx, ry, amount, lobes) {
    return Array.from({ length: LANES }, (_, i) => {
      const a = -Math.PI / 2 + i * TAU_LANE;
      const r = 1 + Math.cos(a * lobes) * amount;
      return { x: Math.cos(a) * rx * r, y: Math.sin(a) * ry * (1 - amount * 0.28 * Math.sin(a * 2)) };
    });
  }

  function readHiScore() {
    try {
      return Number(localStorage.getItem(STORAGE_KEY)) || 0;
    } catch {
      return 0;
    }
  }

  function writeHiScore(value) {
    try {
      localStorage.setItem(STORAGE_KEY, String(value));
    } catch {
      // Storage can be unavailable for file URLs in stricter browser modes.
    }
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.floor(rect.width * dpr));
    canvas.height = Math.max(1, Math.floor(rect.height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    view = {
      width: rect.width,
      height: rect.height,
      scale: Math.min(rect.width, rect.height) * 0.46,
      cx: rect.width * 0.5,
      cy: rect.height * 0.52,
      dpr,
    };
    seedStars();
  }

  function seedStars() {
    const count = Math.max(90, Math.floor((view.width * view.height) / 8500));
    game.stars = Array.from({ length: count }, () => ({
      x: Math.random() * view.width,
      y: Math.random() * view.height,
      z: Math.random(),
      pulse: Math.random() * TWO_PI,
      angle: Math.random() * TWO_PI,
      length: 5 + Math.random() * 28,
      color: Math.random() < 0.28 ? palette.spiker : Math.random() < 0.56 ? palette.shot : palette.grid,
    }));
    seedLightning();
  }

  function seedLightning() {
    game.lightning = Array.from({ length: 5 }, (_, i) => ({
      phase: Math.random() * TWO_PI,
      color: [palette.flipper, palette.grid, palette.spiker, palette.shot, palette.yellow][i % 5],
      offset: Math.random(),
    }));
  }

  function resetGame() {
    game.mode = "playing";
    game.score = 0;
    game.wave = 1;
    game.lives = 3;
    game.player = 0.5;
    game.shots = [];
    game.enemies = [];
    game.particles = [];
    game.scoreTexts = [];
    game.shockwaves = [];
    game.playerTrails = [];
    game.spikes = Array(LANES).fill(0);
    game.spawned = 0;
    game.quota = waveQuota();
    game.spawnTimer = 0.35;
    game.fireCooldown = 0;
    game.deathTimer = 0;
    game.clearTimer = 0;
    game.invulnerable = 1.6;
    game.zapperReady = true;
    game.zapFlash = 0;
    game.flash = 0;
    game.tubePulse = 0.8;
    game.warp = 0.35;
    game.trailTimer = 0;
    game.shake = 0;
    overlay.classList.remove("is-visible");
    pulseScreen(palette.grid, 0.32);
    playSound("start");
    updateHud();
  }

  function nextWave() {
    game.wave += 1;
    game.player = 0.5;
    game.shots = [];
    game.enemies = [];
    game.particles = [];
    game.scoreTexts = [];
    game.shockwaves = [];
    game.playerTrails = [];
    game.spikes = Array(LANES).fill(0);
    game.spawned = 0;
    game.quota = waveQuota();
    game.spawnTimer = 0.55;
    game.fireCooldown = 0;
    game.invulnerable = 1.25;
    game.zapperReady = true;
    game.tubePulse = 1.15;
    game.warp = 0.65;
    pulseScreen(palette.yellow, 0.3);
    game.mode = "playing";
    overlay.classList.remove("is-visible");
    addScore(1000 + game.wave * 80);
    playSound("start");
    updateHud();
  }

  function waveQuota() {
    return Math.min(58, 18 + game.wave * 4);
  }

  function startFromOverlay() {
    ensureAudio();
    if (game.mode === "paused") {
      game.mode = "playing";
      overlay.classList.remove("is-visible");
      return;
    }
    resetGame();
  }

  function showOverlay(title, buttonText) {
    overlayTitle.textContent = title;
    startButton.hidden = !buttonText;
    if (buttonText) startButton.textContent = buttonText;
    overlay.classList.add("is-visible");
  }

  function updateHud() {
    game.hiScore = Math.max(game.hiScore, game.score);
    hud.score.textContent = pad(game.score, 6);
    hud.wave.textContent = pad(game.wave, 2);
    hud.hiScore.textContent = pad(game.hiScore, 6);
    hud.lives.textContent = game.lives > 0 ? "|".repeat(game.lives) : "-";
    hud.zapper.textContent = game.zapperReady ? "READY" : "USED";
  }

  function pad(value, length) {
    return String(Math.max(0, Math.floor(value))).padStart(length, "0");
  }

  function wrapLane(value) {
    return ((value % LANES) + LANES) % LANES;
  }

  function laneDistance(a, b) {
    const diff = Math.abs(wrapLane(a) - wrapLane(b));
    return Math.min(diff, LANES - diff);
  }

  function currentLane() {
    return Math.floor(wrapLane(game.player));
  }

  function outlinePoint(laneFloat) {
    const shape = outlines[(game.wave - 1) % outlines.length];
    const wrapped = wrapLane(laneFloat);
    const i = Math.floor(wrapped);
    const j = (i + 1) % LANES;
    const t = wrapped - i;
    return {
      x: shape[i].x + (shape[j].x - shape[i].x) * t,
      y: shape[i].y + (shape[j].y - shape[i].y) * t,
    };
  }

  function tubePoint(laneFloat, depth) {
    const outer = outlinePoint(laneFloat);
    const eased = 0.085 + Math.pow(Math.max(0, depth), 0.82) * 0.915;
    const pulse = 1 + game.tubePulse * 0.032 * (0.35 + depth);
    const warp = Math.sin(game.time * 18 + laneFloat * 0.95) * game.warp * view.scale * 0.014 * (1.04 - depth);
    const roll = Math.sin(game.time * 0.26 + game.wave) * 0.018;
    const x = view.cx + outer.x * view.scale * eased * pulse + outer.y * warp;
    const y = view.cy + outer.y * view.scale * eased * pulse - outer.x * warp + view.height * roll * (1 - depth);
    return { x, y };
  }

  function tangentAt(laneFloat, depth) {
    const a = tubePoint(laneFloat - 0.18, depth);
    const b = tubePoint(laneFloat + 0.18, depth);
    return normalize({ x: b.x - a.x, y: b.y - a.y });
  }

  function radialAt(laneFloat, depth) {
    const a = tubePoint(laneFloat, Math.max(0, depth - 0.04));
    const b = tubePoint(laneFloat, Math.min(1.08, depth + 0.04));
    return normalize({ x: b.x - a.x, y: b.y - a.y });
  }

  function normalize(vector) {
    const length = Math.hypot(vector.x, vector.y) || 1;
    return { x: vector.x / length, y: vector.y / length };
  }

  function scaled(v, amount) {
    return { x: v.x * amount, y: v.y * amount };
  }

  function plus(a, b) {
    return { x: a.x + b.x, y: a.y + b.y };
  }

  function minus(a, b) {
    return { x: a.x - b.x, y: a.y - b.y };
  }

  function gameLoop(now) {
    const dt = Math.min(0.033, (now - game.last) / 1000 || 0);
    game.last = now;
    game.time += dt;
    update(dt);
    render();
    requestAnimationFrame(gameLoop);
  }

  function update(dt) {
    updateEffects(dt);

    if (game.mode === "attract") {
      updateAttract(dt);
      return;
    }

    if (game.mode === "paused") {
      return;
    }

    if (game.mode === "dying") {
      game.deathTimer -= dt;
      game.shake = Math.max(0, game.shake - dt * 9);
      if (game.deathTimer <= 0) {
        if (game.lives <= 0) {
          game.mode = "gameover";
          showOverlay("GAME OVER", "START");
          writeHiScore(game.hiScore);
        } else {
          game.mode = "playing";
          game.invulnerable = 1.8;
          game.enemies = game.enemies.filter((enemy) => enemy.depth < 0.8);
          game.shots = [];
        }
      }
      return;
    }

    if (game.mode === "clearing") {
      game.clearTimer -= dt;
      game.player = wrapLane(game.player + dt * 5.2);
      if (game.clearTimer <= 0) {
        nextWave();
      }
      return;
    }

    if (game.mode !== "playing") {
      return;
    }

    const move =
      (keys.has("ArrowRight") || keys.has("KeyD") || held.right ? 1 : 0) -
      (keys.has("ArrowLeft") || keys.has("KeyA") || held.left ? 1 : 0);
    if (move !== 0) {
      game.player = wrapLane(game.player + move * laneSpeed() * dt);
      if (game.trailTimer <= 0) {
        addPlayerTrail(0.26);
        game.trailTimer = 0.035;
      }
    }

    game.fireCooldown = Math.max(0, game.fireCooldown - dt);
    game.spawnTimer -= dt;
    game.invulnerable = Math.max(0, game.invulnerable - dt);
    game.zapFlash = Math.max(0, game.zapFlash - dt);
    game.shake = Math.max(0, game.shake - dt * 7);

    if ((keys.has("Space") || held.fire) && game.fireCooldown <= 0) {
      fire();
    }

    if ((keys.has("KeyX") || keys.has("KeyZ") || held.zap) && game.zapperReady) {
      superZap();
    }

    if (game.spawned < game.quota && game.spawnTimer <= 0) {
      spawnEnemy();
      game.spawnTimer = spawnInterval();
    }

    updateShots(dt);
    updateEnemies(dt);
    checkPlayerHazards();

    if (game.spawned >= game.quota && game.enemies.length === 0) {
      game.mode = "clearing";
      game.clearTimer = 1.7;
      game.zapFlash = 0.9;
      game.tubePulse = 1.65;
      game.warp = 1.25;
      pulseScreen(palette.shot, 0.48);
      playSound("clear");
      showOverlay("WAVE CLEAR", "");
    }

    updateHud();
  }

  function updateAttract(dt) {
    if (game.enemies.length < 8 && Math.random() < dt * 3.5) {
      const lane = Math.floor(Math.random() * LANES);
      game.enemies.push({
        type: "flipper",
        lane,
        depth: Math.random() * 0.7,
        speed: 0.05 + Math.random() * 0.05,
        laneTimer: 0.5,
        rimDir: Math.random() < 0.5 ? -1 : 1,
        age: 0,
      });
    }
    game.player = wrapLane(game.player + dt * 1.8);
    updateEnemies(dt * 0.55, true);
    if (Math.random() < dt * 5) {
      spawnSpark(tubePoint(Math.random() * LANES, 0.12 + Math.random() * 0.82), palette.grid, 1.3);
    }
  }

  function laneSpeed() {
    return Math.min(13, 7.6 + game.wave * 0.22);
  }

  function spawnInterval() {
    return Math.max(0.36, 1.08 - game.wave * 0.035) * (0.78 + Math.random() * 0.62);
  }

  function spawnEnemy() {
    const roll = Math.random();
    let type = "flipper";
    if (game.wave > 2 && roll > 0.78) type = "spiker";
    if (game.wave > 3 && roll > 0.58 && roll <= 0.78) type = "tanker";
    if (game.wave > 5 && roll > 0.42 && roll <= 0.58) type = "fuseball";

    const enemy = {
      type,
      lane: Math.floor(Math.random() * LANES),
      depth: 0.035,
      speed: enemySpeed(type),
      laneTimer: 0.25 + Math.random() * 0.7,
      rimDir: Math.random() < 0.5 ? -1 : 1,
      age: 0,
    };
    game.enemies.push(enemy);
    game.spawned += 1;
    game.tubePulse = Math.max(game.tubePulse, 0.12);
  }

  function enemySpeed(type) {
    const waveBoost = Math.min(0.18, game.wave * 0.012);
    if (type === "spiker") return 0.09 + waveBoost * 0.65;
    if (type === "tanker") return 0.13 + waveBoost;
    if (type === "fuseball") return 0.19 + waveBoost * 1.2;
    return 0.16 + waveBoost;
  }

  function updateShots(dt) {
    for (const shot of game.shots) {
      shot.depth -= shot.speed * dt;
      shot.age += dt;

      const spikeLength = game.spikes[shot.lane];
      if (!shot.dead && spikeLength > 0.04 && shot.depth <= spikeLength + 0.035) {
        game.spikes[shot.lane] = Math.max(0, spikeLength - 0.18);
        shot.dead = true;
        spawnSpark(tubePoint(shot.lane + 0.5, shot.depth), palette.spiker, 1.1);
        playSound("chip");
      }

      if (!shot.dead) {
        for (const enemy of game.enemies) {
          const laneMatch = laneDistance(shot.lane, enemy.lane) < 0.52;
          const depthMatch = Math.abs(shot.depth - enemy.depth) < (enemy.type === "fuseball" ? 0.09 : 0.07);
          if (laneMatch && depthMatch) {
            shot.dead = true;
            destroyEnemy(enemy);
            break;
          }
        }
      }
    }

    game.shots = game.shots.filter((shot) => !shot.dead && shot.depth > 0.02);
    game.enemies = game.enemies.filter((enemy) => !enemy.dead);
  }

  function updateEnemies(dt, attract = false) {
    for (const enemy of game.enemies) {
      enemy.age += dt;
      enemy.laneTimer -= dt;

      if (enemy.type === "fuseball") {
        enemy.lane += Math.sin(enemy.age * 8) * dt * 1.5;
      }

      if (enemy.laneTimer <= 0 && enemy.depth < 0.94) {
        if (enemy.type === "flipper" || enemy.type === "fuseball") {
          enemy.lane = wrapLane(enemy.lane + (Math.random() < 0.5 ? -1 : 1));
        }
        enemy.laneTimer = 0.42 + Math.random() * 0.72;
      }

      if (enemy.depth >= 0.96) {
        enemy.lane = wrapLane(enemy.lane + enemy.rimDir * dt * (enemy.type === "fuseball" ? 2.8 : 1.55));
      } else {
        enemy.depth += enemy.speed * dt;
      }

      if (enemy.type === "spiker") {
        const lane = Math.floor(wrapLane(enemy.lane));
        game.spikes[lane] = Math.max(game.spikes[lane], Math.min(0.92, enemy.depth));
        if (enemy.depth >= 0.94) {
          enemy.dead = true;
          spawnSpark(tubePoint(enemy.lane + 0.5, 0.92), palette.spiker, 1.4);
        }
      }

      if (attract && enemy.depth > 1.05) {
        enemy.dead = true;
      }
    }
    game.enemies = game.enemies.filter((enemy) => !enemy.dead);
  }

  function fire() {
    if (game.mode !== "playing" || game.fireCooldown > 0) return;
    const lane = currentLane();
    const muzzle = tubePoint(lane + 0.5, 0.98);
    game.shots.push({
      lane,
      depth: 0.94,
      speed: 1.4,
      age: 0,
    });
    spawnSpark(muzzle, palette.shot, 0.7);
    addPlayerTrail(0.18);
    pulseScreen(palette.yellow, 0.08);
    game.fireCooldown = Math.max(0.07, 0.16 - game.wave * 0.004);
    playSound("fire");
  }

  function superZap() {
    if (game.mode !== "playing" || !game.zapperReady) return;
    game.zapperReady = false;
    game.zapFlash = 0.55;
    game.shake = 7;
    for (const enemy of game.enemies) {
      const points = scoreFor(enemy.type);
      addScore(points);
      spawnScore(enemy, points, 1.35);
      spawnExplosion(enemy, 1.6);
      enemy.dead = true;
    }
    game.enemies = [];
    game.spikes = game.spikes.map((length) => Math.max(0, length - 0.35));
    game.tubePulse = 1.8;
    game.warp = 1.35;
    pulseScreen(palette.spiker, 0.72);
    playSound("zap");
    updateHud();
  }

  function destroyEnemy(enemy) {
    enemy.dead = true;
    const points = scoreFor(enemy.type);
    addScore(points);
    spawnScore(enemy, points, 1);
    spawnExplosion(enemy, 1.2);
    pulseScreen(colorForEnemy(enemy.type), 0.16);
    playSound(enemy.type === "tanker" ? "split" : "hit");

    if (enemy.type === "tanker") {
      const offsets = [-1, 1];
      for (const offset of offsets) {
        game.enemies.push({
          type: "flipper",
          lane: wrapLane(enemy.lane + offset),
          depth: Math.max(0.04, enemy.depth - 0.03),
          speed: enemySpeed("flipper") * 1.1,
          laneTimer: 0.2,
          rimDir: offset,
          age: 0,
        });
      }
    }
  }

  function scoreFor(type) {
    if (type === "tanker") return 300;
    if (type === "spiker") return 200;
    if (type === "fuseball") return 250;
    return 150;
  }

  function addScore(points) {
    game.score += points;
    if (game.score > game.hiScore) {
      game.hiScore = game.score;
    }
  }

  function checkPlayerHazards() {
    if (game.invulnerable > 0) return;
    const playerLane = currentLane();
    if (game.spikes[playerLane] > 0.9) {
      killPlayer();
      return;
    }

    for (const enemy of game.enemies) {
      if (enemy.depth > 0.91 && laneDistance(enemy.lane, playerLane) < 0.58) {
        killPlayer();
        return;
      }
    }
  }

  function killPlayer() {
    game.lives -= 1;
    game.mode = "dying";
    game.deathTimer = 1.55;
    game.shake = 12;
    game.zapFlash = 0.4;
    game.tubePulse = 1.9;
    game.warp = 0.9;
    pulseScreen(palette.flipper, 0.86);
    game.shots = [];
    const p = tubePoint(game.player, 1.02);
    spawnShockwave(p, palette.player, 2.2);
    for (let i = 0; i < 34; i += 1) {
      spawnParticle(p, palette.player, 2.5 + Math.random() * 4.8, 0.5 + Math.random() * 0.6);
    }
    playSound("death");
    updateHud();
  }

  function spawnExplosion(enemy, scale) {
    const color = colorForEnemy(enemy.type);
    const p = tubePoint(enemy.lane + 0.5, enemy.depth);
    const count = enemy.type === "tanker" ? 22 : 14;
    spawnShockwave(p, color, scale);
    for (let i = 0; i < count; i += 1) {
      spawnParticle(p, color, scale * (1.4 + Math.random() * 4.2), 0.32 + Math.random() * 0.4);
    }
  }

  function spawnSpark(p, color, power) {
    for (let i = 0; i < 6; i += 1) {
      spawnParticle(p, color, power * (0.9 + Math.random() * 2.2), 0.22 + Math.random() * 0.28);
    }
  }

  function spawnParticle(p, color, speed, life) {
    const angle = Math.random() * TWO_PI;
    game.particles.push({
      x: p.x,
      y: p.y,
      vx: Math.cos(angle) * speed * 46,
      vy: Math.sin(angle) * speed * 46,
      life,
      maxLife: life,
      color,
    });
  }

  function spawnScore(enemy, points, scale) {
    const p = tubePoint(enemy.lane + 0.5, enemy.depth);
    const r = radialAt(enemy.lane + 0.5, enemy.depth);
    game.scoreTexts.push({
      text: String(points),
      x: p.x,
      y: p.y,
      vx: r.x * 34 * scale + (Math.random() - 0.5) * 18,
      vy: r.y * 34 * scale - 34 * scale,
      life: 0.78,
      maxLife: 0.78,
      color: colorForEnemy(enemy.type),
      scale,
    });
  }

  function spawnShockwave(p, color, scale) {
    game.shockwaves.push({
      x: p.x,
      y: p.y,
      radius: 8 + scale * 7,
      speed: 145 + scale * 65,
      wobble: Math.random() * TWO_PI,
      life: 0.38 + scale * 0.06,
      maxLife: 0.38 + scale * 0.06,
      color,
    });
  }

  function addPlayerTrail(life) {
    game.playerTrails.push({
      lane: game.player,
      life,
      maxLife: life,
      color: palette.player,
    });
  }

  function pulseScreen(color, power) {
    game.flashColor = color;
    game.flash = Math.min(1, Math.max(game.flash, power));
  }

  function updateEffects(dt) {
    updateParticles(dt);
    game.flash = Math.max(0, game.flash - dt * 2.7);
    game.tubePulse = Math.max(0, game.tubePulse - dt * 2.2);
    game.warp = Math.max(0, game.warp - dt * 1.65);
    game.trailTimer = Math.max(0, game.trailTimer - dt);

    for (const label of game.scoreTexts) {
      label.life -= dt;
      label.x += label.vx * dt;
      label.y += label.vy * dt;
      label.vx *= 1 - dt * 1.5;
      label.vy -= 8 * dt;
    }
    game.scoreTexts = game.scoreTexts.filter((label) => label.life > 0);

    for (const shockwave of game.shockwaves) {
      shockwave.life -= dt;
      shockwave.radius += shockwave.speed * dt;
      shockwave.speed *= 1 - dt * 1.2;
    }
    game.shockwaves = game.shockwaves.filter((shockwave) => shockwave.life > 0);

    for (const trail of game.playerTrails) {
      trail.life -= dt;
    }
    game.playerTrails = game.playerTrails.filter((trail) => trail.life > 0);
  }

  function updateParticles(dt) {
    for (const particle of game.particles) {
      particle.life -= dt;
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.vx *= 1 - dt * 2.4;
      particle.vy *= 1 - dt * 2.4;
    }
    game.particles = game.particles.filter((particle) => particle.life > 0);
  }

  function colorForEnemy(type) {
    if (type === "tanker") return palette.tanker;
    if (type === "spiker") return palette.spiker;
    if (type === "fuseball") return palette.fuseball;
    return palette.flipper;
  }

  function render() {
    ctx.clearRect(0, 0, view.width, view.height);
    ctx.save();
    if (game.shake > 0) {
      ctx.translate((Math.random() - 0.5) * game.shake, (Math.random() - 0.5) * game.shake);
    }
    drawBackdrop();
    drawTube();
    drawSpikes();
    drawShots();
    drawEnemies();
    drawShockwaves();
    drawPlayerTrails();
    drawPlayer();
    drawParticles();
    drawScoreTexts();
    if (game.zapFlash > 0) drawZapFlash();
    ctx.restore();
    drawScreenFlash();
  }

  function drawBackdrop() {
    const base = ctx.createLinearGradient(0, 0, view.width, view.height);
    base.addColorStop(0, "#07020d");
    base.addColorStop(0.36, "#130925");
    base.addColorStop(0.68, "#031322");
    base.addColorStop(1, "#000");
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, view.width, view.height);
    drawBackgroundRibbons();
    drawBackgroundGeometry();
    drawLightningVeins();
    ctx.save();
    ctx.globalAlpha = 0.45;
    for (const star of game.stars) {
      const pulse = 0.45 + Math.sin(game.time * 2 + star.pulse) * 0.25;
      ctx.fillStyle = star.z > 0.7 ? palette.yellow : star.color;
      ctx.globalAlpha = Math.max(0.08, pulse * star.z * 0.55);
      if (game.warp > 0.04) {
        const dx = star.x - view.cx;
        const dy = star.y - view.cy;
        ctx.beginPath();
        ctx.moveTo(star.x, star.y);
        ctx.lineTo(star.x - dx * game.warp * 0.06, star.y - dy * game.warp * 0.06);
        ctx.strokeStyle = star.z > 0.7 ? palette.yellow : star.color;
        ctx.lineWidth = 1 + star.z * 1.6;
        ctx.stroke();
      } else {
        const drift = 0.45 + Math.sin(game.time * 0.7 + star.pulse) * 0.35;
        const tail = star.length * star.z * drift;
        ctx.beginPath();
        ctx.moveTo(star.x, star.y);
        ctx.lineTo(star.x - Math.cos(star.angle) * tail, star.y - Math.sin(star.angle) * tail);
        ctx.lineWidth = 0.8 + star.z * 1.4;
        ctx.strokeStyle = star.z > 0.7 ? palette.yellow : star.color;
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawBackgroundRibbons() {
    const colors = [palette.flipper, palette.grid, palette.shot, palette.spiker, palette.yellow];
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (let band = 0; band < 7; band += 1) {
      const yBase = view.height * (0.12 + band * 0.125);
      const amp = view.height * (0.028 + band * 0.004);
      const speed = game.time * (0.58 + band * 0.07);
      ctx.beginPath();
      for (let step = 0; step <= 54; step += 1) {
        const t = step / 54;
        const x = t * view.width;
        const sweep = Math.sin(t * TWO_PI * (1.25 + band * 0.12) + speed + band) * amp;
        const shimmer = Math.cos(t * TWO_PI * 3.2 - speed * 1.4) * amp * 0.35;
        const y = yBase + sweep + shimmer;
        if (step === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = colors[band % colors.length];
      ctx.globalAlpha = 0.14 + (band % 3) * 0.035;
      ctx.lineWidth = 8 + band * 1.7;
      ctx.shadowColor = colors[band % colors.length];
      ctx.shadowBlur = 24 + band * 3;
      ctx.stroke();

      ctx.globalAlpha *= 0.85;
      ctx.lineWidth = 1.2 + band * 0.18;
      ctx.strokeStyle = colors[(band + 2) % colors.length];
      ctx.shadowBlur = 10;
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawBackgroundGeometry() {
    const cx = view.cx;
    const cy = view.cy;
    const maxRadius = Math.max(view.width, view.height) * 0.66;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (let ring = 0; ring < 8; ring += 1) {
      const radius = maxRadius * (0.16 + ring * 0.105) + Math.sin(game.time * 0.9 + ring) * 10;
      const sides = 5 + (ring % 4);
      const spin = game.time * (ring % 2 ? -0.12 : 0.16) + ring * 0.33;
      ctx.beginPath();
      for (let i = 0; i <= sides; i += 1) {
        const a = spin + (i / sides) * TWO_PI;
        const x = cx + Math.cos(a) * radius * 1.16;
        const y = cy + Math.sin(a) * radius * 0.82;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.globalAlpha = 0.05 + ring * 0.009;
      ctx.strokeStyle = ring % 2 ? palette.grid : palette.spiker;
      ctx.lineWidth = 1;
      ctx.shadowColor = ctx.strokeStyle;
      ctx.shadowBlur = 12;
      ctx.stroke();
    }

    for (let spoke = 0; spoke < 18; spoke += 1) {
      const a = game.time * 0.11 + spoke * TWO_PI / 18;
      const inner = maxRadius * 0.1;
      const outer = maxRadius * (0.78 + Math.sin(game.time + spoke) * 0.04);
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner * 0.7);
      ctx.lineTo(cx + Math.cos(a) * outer, cy + Math.sin(a) * outer * 0.7);
      ctx.globalAlpha = spoke % 3 === 0 ? 0.09 : 0.045;
      ctx.strokeStyle = spoke % 3 === 0 ? palette.yellow : palette.grid;
      ctx.lineWidth = spoke % 3 === 0 ? 1.4 : 0.8;
      ctx.shadowColor = ctx.strokeStyle;
      ctx.shadowBlur = 8;
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawLightningVeins() {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (let bolt = 0; bolt < game.lightning.length; bolt += 1) {
      const vein = game.lightning[bolt];
      const flicker = Math.max(0, Math.sin(game.time * (1.7 + bolt * 0.18) + vein.phase));
      if (flicker < 0.74) continue;
      const alpha = (flicker - 0.74) * 1.3;
      const side = bolt % 2 ? 1 : -1;
      const startX = side > 0 ? view.width * (0.78 + vein.offset * 0.12) : view.width * (0.1 + vein.offset * 0.12);
      const startY = view.height * (0.08 + ((vein.offset + bolt * 0.17) % 0.8));
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      for (let step = 1; step <= 9; step += 1) {
        const t = step / 9;
        const x = startX + side * view.width * t * (0.16 + bolt * 0.018) + Math.sin(game.time * 8 + step + bolt) * 16;
        const y = startY + Math.sin(t * Math.PI + vein.phase) * view.height * 0.11 + (t - 0.5) * view.height * 0.22;
        ctx.lineTo(x, y);
      }
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = vein.color;
      ctx.lineWidth = 1.3 + alpha * 2.4;
      ctx.shadowColor = vein.color;
      ctx.shadowBlur = 22;
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawTube() {
    ctx.save();
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.globalCompositeOperation = "lighter";

    const depths = [0.12, 0.24, 0.37, 0.5, 0.64, 0.78, 0.91, 1];
    for (let ring = 0; ring < depths.length; ring += 1) {
      const depth = depths[ring];
      drawRing(depth, ring === depths.length - 1 ? palette.yellow : ring % 2 ? palette.gridSoft : palette.grid, ring === depths.length - 1 ? 2.8 : 1.25);
    }

    for (let lane = 0; lane < LANES; lane += 1) {
      ctx.beginPath();
      const inner = tubePoint(lane, 0.1);
      ctx.moveTo(inner.x, inner.y);
      for (let step = 1; step <= 8; step += 1) {
        const p = tubePoint(lane, 0.1 + step * 0.1125);
        ctx.lineTo(p.x, p.y);
      }
      glowStroke(palette.grid, 1.1, 5);
    }

    ctx.restore();
  }

  function drawShockwaves() {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const shockwave of game.shockwaves) {
      const alpha = Math.max(0, shockwave.life / shockwave.maxLife);
      ctx.globalAlpha = alpha * 0.82;
      ctx.beginPath();
      for (let i = 0; i <= 28; i += 1) {
        const angle = (i / 28) * TWO_PI;
        const wobble = Math.sin(angle * 5 + shockwave.wobble + game.time * 16) * 3.2 * alpha;
        const radius = shockwave.radius + wobble;
        const point = {
          x: shockwave.x + Math.cos(angle) * radius,
          y: shockwave.y + Math.sin(angle) * radius,
        };
        if (i === 0) moveToPoint(point);
        else lineToPoint(point);
      }
      glowStroke(shockwave.color, 1.8 + alpha * 1.8, 13);
    }
    ctx.restore();
  }

  function drawRing(depth, color, width) {
    ctx.beginPath();
    for (let lane = 0; lane <= LANES; lane += 1) {
      const p = tubePoint(lane, depth);
      if (lane === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    glowStroke(color, width, 7);
  }

  function drawSpikes() {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (let lane = 0; lane < LANES; lane += 1) {
      const length = game.spikes[lane];
      if (length <= 0.03) continue;
      const start = tubePoint(lane + 0.5, 0.1);
      const end = tubePoint(lane + 0.5, length);
      ctx.beginPath();
      ctx.moveTo(start.x, start.y);
      ctx.lineTo(end.x, end.y);
      glowStroke(length > 0.88 ? palette.flipper : palette.spiker, 2.2, 9);
    }
    ctx.restore();
  }

  function drawShots() {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const shot of game.shots) {
      const a = tubePoint(shot.lane + 0.5, shot.depth);
      const b = tubePoint(shot.lane + 0.5, Math.min(1, shot.depth + 0.075));
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      glowStroke(palette.shot, 3, 12);
    }
    ctx.restore();
  }

  function drawEnemies() {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const enemy of game.enemies) {
      if (enemy.type === "tanker") drawTanker(enemy);
      else if (enemy.type === "spiker") drawSpiker(enemy);
      else if (enemy.type === "fuseball") drawFuseball(enemy);
      else drawFlipper(enemy);
    }
    ctx.restore();
  }

  function drawFlipper(enemy) {
    const p = tubePoint(enemy.lane + 0.5, enemy.depth);
    const t = tangentAt(enemy.lane + 0.5, enemy.depth);
    const r = radialAt(enemy.lane + 0.5, enemy.depth);
    const size = 8 + enemy.depth * 19;
    const wing = scaled(t, size * 0.75);
    const nose = scaled(r, size * 0.78);
    const tail = scaled(r, -size * 0.42);
    ctx.beginPath();
    moveToPoint(plus(p, minus(wing, tail)));
    lineToPoint(plus(p, nose));
    lineToPoint(plus(p, minus(scaled(wing, -1), tail)));
    moveToPoint(plus(p, scaled(wing, 0.65)));
    lineToPoint(plus(p, scaled(wing, -0.65)));
    glowStroke(palette.flipper, 2.1, 10);
  }

  function drawTanker(enemy) {
    const p = tubePoint(enemy.lane + 0.5, enemy.depth);
    const t = tangentAt(enemy.lane + 0.5, enemy.depth);
    const r = radialAt(enemy.lane + 0.5, enemy.depth);
    const size = 9 + enemy.depth * 20;
    const a = plus(p, plus(scaled(t, size * 0.8), scaled(r, size * 0.48)));
    const b = plus(p, plus(scaled(t, -size * 0.8), scaled(r, size * 0.48)));
    const c = plus(p, plus(scaled(t, -size * 0.62), scaled(r, -size * 0.55)));
    const d = plus(p, plus(scaled(t, size * 0.62), scaled(r, -size * 0.55)));
    ctx.beginPath();
    moveToPoint(a);
    lineToPoint(b);
    lineToPoint(c);
    lineToPoint(d);
    ctx.closePath();
    moveToPoint(plus(p, scaled(t, -size * 0.8)));
    lineToPoint(plus(p, scaled(t, size * 0.8)));
    glowStroke(palette.tanker, 2.2, 10);
  }

  function drawSpiker(enemy) {
    const p = tubePoint(enemy.lane + 0.5, enemy.depth);
    const t = tangentAt(enemy.lane + 0.5, enemy.depth);
    const r = radialAt(enemy.lane + 0.5, enemy.depth);
    const size = 6 + enemy.depth * 15;
    ctx.beginPath();
    moveToPoint(plus(p, scaled(r, size)));
    lineToPoint(plus(p, scaled(t, size * 0.65)));
    lineToPoint(plus(p, scaled(r, -size)));
    lineToPoint(plus(p, scaled(t, -size * 0.65)));
    ctx.closePath();
    glowStroke(palette.spiker, 2, 10);
  }

  function drawFuseball(enemy) {
    const p = tubePoint(enemy.lane + 0.5, enemy.depth);
    const size = 6 + enemy.depth * 18;
    ctx.beginPath();
    for (let i = 0; i < 10; i += 1) {
      const a = game.time * 8 + i * TWO_PI / 10;
      const radius = i % 2 ? size * 0.5 : size;
      const point = { x: p.x + Math.cos(a) * radius, y: p.y + Math.sin(a) * radius };
      if (i === 0) moveToPoint(point);
      else lineToPoint(point);
    }
    ctx.closePath();
    glowStroke(palette.fuseball, 1.9, 11);
  }

  function drawPlayer() {
    if (game.mode === "dying") return;
    if (game.invulnerable > 0 && Math.floor(game.time * 14) % 2 === 0) return;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    tracePlayerShip(game.player, 1);
    glowStroke(palette.player, 2.8, 14);
    ctx.restore();
  }

  function drawPlayerTrails() {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const trail of game.playerTrails) {
      const alpha = Math.max(0, trail.life / trail.maxLife);
      ctx.globalAlpha = alpha * 0.48;
      tracePlayerShip(trail.lane, 0.75 + alpha * 0.24);
      glowStroke(trail.color, 1.8, 10);
    }
    ctx.restore();
  }

  function tracePlayerShip(lane, sizeScale) {
    const p = tubePoint(lane, 1.025);
    const t = tangentAt(lane, 1);
    const r = radialAt(lane, 1);
    const size = Math.max(16, view.scale * 0.048) * sizeScale;
    const nose = plus(p, scaled(r, size * 1.08));
    const left = plus(p, plus(scaled(t, -size), scaled(r, -size * 0.28)));
    const right = plus(p, plus(scaled(t, size), scaled(r, -size * 0.28)));
    const hub = plus(p, scaled(r, size * 0.1));
    ctx.beginPath();
    moveToPoint(left);
    lineToPoint(nose);
    lineToPoint(right);
    moveToPoint(hub);
    lineToPoint(plus(p, scaled(r, -size * 0.85)));
    moveToPoint(plus(left, scaled(t, -size * 0.35)));
    lineToPoint(left);
    moveToPoint(right);
    lineToPoint(plus(right, scaled(t, size * 0.35)));
  }

  function drawParticles() {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const particle of game.particles) {
      const alpha = Math.max(0, particle.life / particle.maxLife);
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.moveTo(particle.x, particle.y);
      ctx.lineTo(particle.x - particle.vx * 0.035, particle.y - particle.vy * 0.035);
      glowStroke(particle.color, 2.1, 7);
    }
    ctx.restore();
  }

  function drawScoreTexts() {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `900 ${Math.max(13, view.scale * 0.046)}px Trebuchet MS, Arial, sans-serif`;
    for (const label of game.scoreTexts) {
      const alpha = Math.max(0, label.life / label.maxLife);
      ctx.globalAlpha = alpha;
      ctx.shadowColor = label.color;
      ctx.shadowBlur = 16;
      ctx.lineWidth = 3;
      ctx.strokeStyle = "#000";
      ctx.fillStyle = label.color;
      ctx.strokeText(label.text, label.x, label.y);
      ctx.fillText(label.text, label.x, label.y);
    }
    ctx.restore();
  }

  function drawZapFlash() {
    ctx.save();
    const alpha = Math.min(0.85, game.zapFlash * 1.4);
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = palette.spiker;
    ctx.lineWidth = 2;
    for (let i = 0; i < 10; i += 1) {
      const depth = 0.18 + i * 0.085 + Math.sin(game.time * 12 + i) * 0.01;
      drawRing(Math.min(1, depth), i % 2 ? palette.shot : palette.spiker, 2.2);
    }
    ctx.restore();
  }

  function drawScreenFlash() {
    if (game.flash <= 0) return;
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    ctx.globalAlpha = game.flash * 0.36;
    ctx.fillStyle = game.flashColor;
    ctx.fillRect(0, 0, view.width, view.height);
    ctx.globalAlpha = Math.min(0.5, game.flash * 0.62);
    const gradient = ctx.createRadialGradient(view.cx, view.cy, view.scale * 0.12, view.cx, view.cy, view.scale * 1.55);
    gradient.addColorStop(0, "rgba(255,255,255,0.9)");
    gradient.addColorStop(0.42, game.flashColor);
    gradient.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, view.width, view.height);
    ctx.restore();
  }

  function glowStroke(color, width, blur) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = width + 4;
    ctx.globalAlpha = 0.16;
    ctx.shadowColor = color;
    ctx.shadowBlur = blur;
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.shadowColor = color;
    ctx.shadowBlur = blur;
    ctx.stroke();
    ctx.restore();
  }

  function moveToPoint(point) {
    ctx.moveTo(point.x, point.y);
  }

  function lineToPoint(point) {
    ctx.lineTo(point.x, point.y);
  }

  function ensureAudio() {
    if (audio) return;
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    audio = new AudioContext();
  }

  function playSound(name) {
    if (!audio) return;
    const now = audio.currentTime;
    const gain = audio.createGain();
    const osc = audio.createOscillator();
    const filter = audio.createBiquadFilter();
    const config = soundConfig(name);

    osc.type = config.type;
    osc.frequency.setValueAtTime(config.start, now);
    osc.frequency.exponentialRampToValueAtTime(config.end, now + config.duration);
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(config.filter, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(config.volume, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + config.duration);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(audio.destination);
    osc.start(now);
    osc.stop(now + config.duration + 0.02);
  }

  function soundConfig(name) {
    const sounds = {
      fire: { type: "square", start: 980, end: 210, duration: 0.08, volume: 0.04, filter: 1600 },
      hit: { type: "sawtooth", start: 170, end: 42, duration: 0.13, volume: 0.055, filter: 900 },
      split: { type: "triangle", start: 240, end: 90, duration: 0.2, volume: 0.055, filter: 1000 },
      chip: { type: "square", start: 620, end: 300, duration: 0.05, volume: 0.035, filter: 1400 },
      zap: { type: "sawtooth", start: 1200, end: 70, duration: 0.35, volume: 0.075, filter: 1800 },
      death: { type: "sawtooth", start: 90, end: 24, duration: 0.6, volume: 0.08, filter: 700 },
      clear: { type: "triangle", start: 260, end: 920, duration: 0.34, volume: 0.055, filter: 2200 },
      start: { type: "triangle", start: 180, end: 540, duration: 0.18, volume: 0.05, filter: 1800 },
    };
    return sounds[name] || sounds.hit;
  }

  function bindButton(button, name, onTap) {
    const set = (value) => {
      held[name] = value;
      button.classList.toggle("is-held", value);
    };
    button.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
      set(true);
      ensureAudio();
      if (onTap) onTap();
    });
    button.addEventListener("pointerup", (event) => {
      event.preventDefault();
      set(false);
    });
    button.addEventListener("pointercancel", () => set(false));
    button.addEventListener("lostpointercapture", () => set(false));
  }

  function bindInput() {
    window.addEventListener("keydown", (event) => {
      const codes = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Space", "KeyA", "KeyD", "KeyX", "KeyZ", "KeyP", "Enter"];
      if (codes.includes(event.code)) event.preventDefault();
      keys.add(event.code);
      ensureAudio();
      if ((event.code === "Enter" || event.code === "NumpadEnter") && (game.mode === "attract" || game.mode === "gameover")) {
        resetGame();
      }
      if ((event.code === "Enter" || event.code === "NumpadEnter") && game.mode === "paused") {
        game.mode = "playing";
        overlay.classList.remove("is-visible");
      }
      if (event.code === "KeyP" && (game.mode === "playing" || game.mode === "paused")) {
        game.mode = game.mode === "paused" ? "playing" : "paused";
        if (game.mode === "paused") showOverlay("PAUSED", "RESUME");
        else overlay.classList.remove("is-visible");
      }
    });

    window.addEventListener("keyup", (event) => {
      keys.delete(event.code);
    });

    startButton.addEventListener("click", startFromOverlay);
    bindButton(buttons.left, "left");
    bindButton(buttons.right, "right");
    bindButton(buttons.fire, "fire", fire);
    bindButton(buttons.zap, "zap", superZap);

    canvas.addEventListener("pointerdown", (event) => {
      ensureAudio();
      if (game.mode === "attract" || game.mode === "gameover") {
        resetGame();
        return;
      }
      game.pointerDown = true;
      canvas.setPointerCapture(event.pointerId);
      steerToPointer(event);
      fire();
    });

    canvas.addEventListener("pointermove", (event) => {
      if (!game.pointerDown || game.mode !== "playing") return;
      steerToPointer(event);
    });

    canvas.addEventListener("pointerup", (event) => {
      game.pointerDown = false;
      if (canvas.hasPointerCapture(event.pointerId)) {
        canvas.releasePointerCapture(event.pointerId);
      }
    });

    canvas.addEventListener("pointercancel", () => {
      game.pointerDown = false;
    });
  }

  function steerToPointer(event) {
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left - view.cx;
    const y = event.clientY - rect.top - view.cy;
    const angle = Math.atan2(y / 0.78, x) + Math.PI / 2;
    const laneFloat = wrapLane((angle / TWO_PI) * LANES);
    game.player = laneFloat;
  }

  window.addEventListener("resize", resize);
  bindInput();
  resize();
  updateHud();
  showOverlay("TEMPEST", "START");
  requestAnimationFrame(gameLoop);
})();
