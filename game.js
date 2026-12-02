/* NEON VOID — original arcade space shooter.
   Single self-contained game. NO network requests: no CDN, no external
   fonts/images/audio. Everything is drawn on canvas and sounded with
   WebAudio oscillators. Open index.html directly (file://) or serve
   the folder with any static server. */
'use strict';

(function () {
  var W = 720, H = 960;

  var canvas = document.getElementById('game');
  var ctx = canvas.getContext('2d');

  /* ---------------- state ---------------- */
  var state = 'menu'; // menu | playing | paused | gameover
  var score = 0;
  var hiScore = loadHi();
  var lives = 3;
  var wave = 0;
  var bombs = 3;
  var newHigh = false;

  var player = {
    x: W / 2, y: H - 140, r: 16, speed: 460,
    inv: 0, shield: false, doubleT: 0, fireT: 0, alive: true
  };

  var bullets = [];    // player shots
  var ebullets = [];   // enemy shots
  var enemies = [];
  var parts = [];      // particles
  var pops = [];       // floating score popups
  var pows = [];       // power-ups
  var stars = [];

  var spawnQueue = [];
  var spawnT = 0;
  var waveClearT = 0;
  var shake = 0;
  var flashT = 0;
  var elapsed = 0;

  var mouse = { x: W / 2, y: H - 150, active: false };
  var keys = {};
  var muted = false;
  var audioCtx = null;

  /* ---------------- high score (localStorage, guarded) ---------------- */
  function loadHi() {
    try {
      var v = window.localStorage.getItem('neonvoid_highscore');
      return v ? parseInt(v, 10) || 0 : 0;
    } catch (e) { return 0; }
  }
  function saveHi() {
    try { window.localStorage.setItem('neonvoid_highscore', String(hiScore)); }
    catch (e) { /* storage unavailable (e.g. strict file://) — non-fatal */ }
  }

  /* ---------------- audio: WebAudio oscillators only ---------------- */
  function audio() {
    if (muted) return null;
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      return audioCtx;
    } catch (e) { return null; }
  }
  function beep(freq, dur, type, vol, slideTo) {
    var ac = audio();
    if (!ac) return;
    try {
      var o = ac.createOscillator();
      var g = ac.createGain();
      o.type = type || 'square';
      o.frequency.setValueAtTime(freq, ac.currentTime);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), ac.currentTime + dur);
      g.gain.setValueAtTime(vol || 0.05, ac.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + dur);
      o.connect(g); g.connect(ac.destination);
      o.start(); o.stop(ac.currentTime + dur);
    } catch (e) { /* audio is best-effort */ }
  }
  function sfx(name) {
    if (muted) return;
    if (name === 'shoot') beep(880, 0.07, 'square', 0.025, 440);
    else if (name === 'boom') beep(160, 0.35, 'sawtooth', 0.09, 40);
    else if (name === 'hit') beep(220, 0.25, 'sawtooth', 0.08, 60);
    else if (name === 'power') { beep(660, 0.08, 'sine', 0.06); setTimeout(function () { beep(990, 0.12, 'sine', 0.06); }, 70); }
    else if (name === 'wave') { beep(523, 0.1, 'sine', 0.06); setTimeout(function () { beep(784, 0.16, 'sine', 0.06); }, 90); }
    else if (name === 'bomb') beep(90, 0.5, 'sawtooth', 0.1, 30);
  }

  /* ---------------- starfield ---------------- */
  function initStars() {
    stars = [];
    for (var i = 0; i < 110; i++) {
      stars.push({
        x: Math.random() * W, y: Math.random() * H,
        layer: 1 + Math.floor(Math.random() * 3), // 1 slow .. 3 fast
        size: 1 + Math.random() * 2,
        tw: Math.random() * Math.PI * 2
      });
    }
  }
  initStars();

  /* ---------------- helpers ---------------- */
  function rand(a, b) { return a + Math.random() * (b - a); }
  function dist2(ax, ay, bx, by) { var dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

  function explode(x, y, color, n, speed) {
    for (var i = 0; i < n; i++) {
      var a = Math.random() * Math.PI * 2;
      var s = rand(speed * 0.3, speed);
      parts.push({
        x: x, y: y, vx: Math.cos(a) * s, vy: Math.sin(a) * s,
        life: rand(0.35, 0.8), max: 0.8, color: color, size: rand(2, 5)
      });
    }
  }
  function popup(x, y, text, color) {
    pops.push({ x: x, y: y, text: text, color: color || '#ffffff', life: 1 });
  }

  /* ---------------- waves ---------------- */
  function spawnWave(n) {
    wave = n;
    spawnQueue = [];
    var drones = 4 + n * 2;
    var weavers = Math.min(1 + n, 8);
    var tanks = n >= 2 ? Math.min(n - 1, 4) : 0;
    var i, types = [];
    for (i = 0; i < drones; i++) types.push('drone');
    for (i = 0; i < weavers; i++) types.push('weaver');
    for (i = 0; i < tanks; i++) types.push('tank');
    // shuffle
    for (i = types.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = types[i]; types[i] = types[j]; types[j] = t;
    }
    for (i = 0; i < types.length; i++) spawnQueue.push(types[i]);
    spawnT = 0.4;
    popup(W / 2, H / 2 - 60, 'WAVE ' + n, '#00f0ff');
  }

  function spawnEnemy(type) {
    var x = rand(50, W - 50);
    var base = { x: x, y: -30, t: 0, phase: rand(0, Math.PI * 2), shootT: rand(1.2, 2.2) };
    if (type === 'drone') {
      base.type = 'drone'; base.hp = 1; base.r = 18; base.vy = rand(70, 110) + wave * 6;
      base.score = 100; base.color = '#ff2fd6';
    } else if (type === 'weaver') {
      base.type = 'weaver'; base.hp = 2; base.r = 18; base.vy = rand(80, 110) + wave * 5;
      base.score = 150; base.color = '#00f0ff'; base.baseX = x;
    } else {
      base.type = 'tank'; base.hp = 3; base.r = 28; base.vy = rand(38, 55) + wave * 3;
      base.score = 300; base.color = '#ff9f1c';
    }
    enemies.push(base);
  }

  function dropPowerup(x, y) {
    var roll = Math.random();
    var kind;
    if (roll < 0.05) kind = 'life';       // rare
    else if (roll < 0.12) kind = 'shield';
    else if (roll < 0.20) kind = 'double';
    else return;
    pows.push({ x: x, y: y, kind: kind, t: 0 });
  }

  /* ---------------- game flow ---------------- */
  function startGame() {
    score = 0; lives = 3; bombs = 3; newHigh = false;
    bullets = []; ebullets = []; enemies = []; parts = []; pops = []; pows = [];
    spawnQueue = []; waveClearT = 0; shake = 0; flashT = 0;
    player.x = W / 2; player.y = H - 140;
    player.inv = 2; player.shield = false; player.doubleT = 0; player.alive = true;
    spawnWave(1);
    state = 'playing';
  }

  function gameOver() {
    state = 'gameover';
    newHigh = false;
    if (score > hiScore) { hiScore = score; saveHi(); newHigh = true; }
    sfx('boom');
  }

  function damagePlayer() {
    if (state !== 'playing' || player.inv > 0 || !player.alive) return;
    if (player.shield) {
      player.shield = false;
      player.inv = 1.5;
      explode(player.x, player.y, '#37e6ff', 24, 260);
      popup(player.x, player.y - 30, 'SHIELD DOWN', '#37e6ff');
      sfx('hit');
      return;
    }
    lives--;
    shake = 16;
    explode(player.x, player.y, '#ff4d6d', 46, 340);
    sfx('hit');
    if (lives <= 0) {
      player.alive = false;
      explode(player.x, player.y, '#00f0ff', 70, 420);
      gameOver();
    } else {
      player.inv = 2.5;
      player.x = W / 2; player.y = H - 140;
    }
  }

  function useBomb() {
    if (state !== 'playing' || bombs <= 0) return;
    bombs--;
    flashT = 0.35;
    shake = 10;
    sfx('bomb');
    ebullets = [];
    for (var i = enemies.length - 1; i >= 0; i--) {
      var e = enemies[i];
      e.hp -= 2;
      explode(e.x, e.y, '#ffffff', 10, 200);
      if (e.hp <= 0) killEnemy(i, true);
    }
  }

  function killEnemy(i, byBomb) {
    var e = enemies[i];
    enemies.splice(i, 1);
    explode(e.x, e.y, e.color, e.type === 'tank' ? 40 : 24, 300);
    score += e.score;
    popup(e.x, e.y, '+' + e.score, e.color);
    if (!byBomb) dropPowerup(e.x, e.y);
    sfx('boom');
  }

  /* ---------------- update ---------------- */
  function update(dt) {
    elapsed += dt;

    // starfield always drifts (menu background too)
    for (var s = 0; s < stars.length; s++) {
      var st = stars[s];
      st.y += st.layer * 34 * dt;
      st.tw += dt * 3;
      if (st.y > H + 4) { st.y = -4; st.x = Math.random() * W; }
    }

    // particles & popups always animate
    for (var i = parts.length - 1; i >= 0; i--) {
      var p = parts[i];
      p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.98; p.vy *= 0.98;
      p.life -= dt;
      if (p.life <= 0) parts.splice(i, 1);
    }
    for (var j = pops.length - 1; j >= 0; j--) {
      pops[j].y -= 42 * dt; pops[j].life -= dt * 0.9;
      if (pops[j].life <= 0) pops.splice(j, 1);
    }
    if (shake > 0) shake = Math.max(0, shake - dt * 34);
    if (flashT > 0) flashT -= dt;

    if (state !== 'playing') return;

    // --- player movement: mouse follow + keyboard ---
    var mx = 0, my = 0;
    if (keys['ArrowLeft'] || keys['KeyA']) mx -= 1;
    if (keys['ArrowRight'] || keys['KeyD']) mx += 1;
    if (keys['ArrowUp'] || keys['KeyW']) my -= 1;
    if (keys['ArrowDown'] || keys['KeyS']) my += 1;
    if (mouse.active) {
      var dx = mouse.x - player.x, dy = mouse.y - player.y;
      player.x += dx * Math.min(1, dt * 12);
      player.y += dy * Math.min(1, dt * 12);
    }
    if (mx || my) {
      var len = Math.sqrt(mx * mx + my * my);
      player.x += (mx / len) * player.speed * dt;
      player.y += (my / len) * player.speed * dt;
      mouse.active = false; // keyboard takes over until mouse moves again
    }
    player.x = clamp(player.x, 28, W - 28);
    player.y = clamp(player.y, H / 2, H - 40);
    if (player.inv > 0) player.inv -= dt;
    if (player.doubleT > 0) player.doubleT -= dt;

    // --- auto-fire ---
    player.fireT -= dt;
    if (player.fireT <= 0) {
      player.fireT = player.doubleT > 0 ? 0.15 : 0.19;
      bullets.push({ x: player.x, y: player.y - 22, vx: 0, vy: -620, r: 5 });
      if (player.doubleT > 0) {
        bullets.push({ x: player.x - 14, y: player.y - 12, vx: -40, vy: -600, r: 5 });
        bullets.push({ x: player.x + 14, y: player.y - 12, vx: 40, vy: -600, r: 5 });
      }
      sfx('shoot');
    }

    // --- spawn queue ---
    if (spawnQueue.length > 0) {
      spawnT -= dt;
      if (spawnT <= 0) {
        spawnEnemy(spawnQueue.shift());
        spawnT = Math.max(0.22, 0.55 - wave * 0.03);
      }
    }

    // --- enemies ---
    for (var ei = enemies.length - 1; ei >= 0; ei--) {
      var e = enemies[ei];
      e.t += dt;
      if (e.type === 'drone') {
        e.y += e.vy * dt;
      } else if (e.type === 'weaver') {
        e.y += e.vy * dt;
        e.x = e.baseX + Math.sin(e.t * 3 + e.phase) * 90;
      } else { // tank
        e.y += e.vy * dt;
        e.shootT -= dt;
        if (e.shootT <= 0 && e.y > 0 && e.y < H * 0.6) {
          e.shootT = rand(1.6, 2.3);
          var ang = Math.atan2(player.y - e.y, player.x - e.x);
          ebullets.push({
            x: e.x, y: e.y + e.r * 0.6,
            vx: Math.cos(ang) * 230, vy: Math.sin(ang) * 230, r: 7
          });
          beep(300, 0.08, 'square', 0.02, 180);
        }
      }
      if (e.y > H + 50) { enemies.splice(ei, 1); continue; }
      // collision with player
      if (player.alive && dist2(e.x, e.y, player.x, player.y) < (e.r + player.r) * (e.r + player.r)) {
        enemies.splice(ei, 1);
        explode(e.x, e.y, e.color, 26, 300);
        damagePlayer();
      }
    }

    // --- player bullets ---
    for (var bi = bullets.length - 1; bi >= 0; bi--) {
      var b = bullets[bi];
      b.x += b.vx * dt; b.y += b.vy * dt;
      if (b.y < -20 || b.x < -20 || b.x > W + 20) { bullets.splice(bi, 1); continue; }
      var hit = false;
      for (var ej = enemies.length - 1; ej >= 0; ej--) {
        var en = enemies[ej];
        if (dist2(b.x, b.y, en.x, en.y) < (en.r + b.r) * (en.r + b.r)) {
          en.hp -= 1;
          explode(b.x, b.y, '#ffe14d', 6, 160);
          bullets.splice(bi, 1); hit = true;
          if (en.hp <= 0) killEnemy(ej, false);
          break;
        }
      }
      if (hit) continue;
    }

    // --- enemy bullets ---
    for (var bi2 = ebullets.length - 1; bi2 >= 0; bi2--) {
      var eb = ebullets[bi2];
      eb.x += eb.vx * dt; eb.y += eb.vy * dt;
      if (eb.y < -20 || eb.y > H + 20 || eb.x < -20 || eb.x > W + 20) { ebullets.splice(bi2, 1); continue; }
      if (player.alive && dist2(eb.x, eb.y, player.x, player.y) < (eb.r + player.r - 4) * (eb.r + player.r - 4)) {
        ebullets.splice(bi2, 1);
        damagePlayer();
      }
    }

    // --- power-ups ---
    for (var pi = pows.length - 1; pi >= 0; pi--) {
      var pw = pows[pi];
      pw.t += dt;
      pw.y += 90 * dt;
      if (pw.y > H + 20) { pows.splice(pi, 1); continue; }
      if (player.alive && dist2(pw.x, pw.y, player.x, player.y) < 34 * 34) {
        if (pw.kind === 'shield') { player.shield = true; popup(player.x, player.y - 34, 'SHIELD!', '#37e6ff'); }
        else if (pw.kind === 'double') { player.doubleT = 10; popup(player.x, player.y - 34, 'DOUBLE SHOT!', '#ffe14d'); }
        else if (pw.kind === 'life') { lives = Math.min(5, lives + 1); popup(player.x, player.y - 34, '+1 LIFE!', '#ff5c8a'); }
        explode(pw.x, pw.y, '#ffffff', 12, 180);
        pows.splice(pi, 1);
        sfx('power');
      }
    }

    // --- wave clear ---
    if (spawnQueue.length === 0 && enemies.length === 0) {
      waveClearT += dt;
      if (waveClearT > 1.4) {
        var bonus = 250 * wave;
        score += bonus;
        popup(W / 2, H / 2, 'WAVE CLEAR  +' + bonus, '#7CFF6B');
        bombs = Math.min(5, bombs + 1);
        waveClearT = 0;
        sfx('wave');
        spawnWave(wave + 1);
      }
    } else {
      waveClearT = 0;
    }
  }

  /* ---------------- drawing ---------------- */
  function drawShipIcon(x, y, scale, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.fillStyle = color || '#00f0ff';
    ctx.beginPath();
    ctx.moveTo(0, -14); ctx.lineTo(10, 10); ctx.lineTo(0, 5); ctx.lineTo(-10, 10);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);

    // background: deep space + nebula blobs
    ctx.fillStyle = '#050510';
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 0.10; ctx.fillStyle = '#7b2ff7';
    ctx.beginPath(); ctx.arc(150, 220, 190, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 0.08; ctx.fillStyle = '#ff2fd6';
    ctx.beginPath(); ctx.arc(590, 640, 220, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 0.08; ctx.fillStyle = '#00b3ff';
    ctx.beginPath(); ctx.arc(560, 140, 150, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;

    ctx.save();
    if (shake > 0) ctx.translate(rand(-shake, shake), rand(-shake, shake));

    // stars (parallax)
    for (var i = 0; i < stars.length; i++) {
      var st = stars[i];
      var a = 0.35 + 0.3 * Math.sin(st.tw) + st.layer * 0.14;
      ctx.globalAlpha = clamp(a, 0.15, 1);
      ctx.fillStyle = st.layer === 3 ? '#ffffff' : '#9fd8ff';
      ctx.fillRect(st.x, st.y, st.size, st.size);
    }
    ctx.globalAlpha = 1;

    // power-ups
    for (var pi = 0; pi < pows.length; pi++) {
      var pw = pows[pi];
      var col = pw.kind === 'shield' ? '#37e6ff' : (pw.kind === 'double' ? '#ffe14d' : '#ff5c8a');
      var pulse = 1 + 0.12 * Math.sin(pw.t * 6);
      ctx.save();
      ctx.translate(pw.x, pw.y); ctx.scale(pulse, pulse);
      ctx.strokeStyle = col; ctx.lineWidth = 2.5;
      ctx.shadowColor = col; ctx.shadowBlur = 14;
      ctx.beginPath(); ctx.arc(0, 0, 15, 0, Math.PI * 2); ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.fillStyle = col;
      ctx.font = 'bold 15px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(pw.kind === 'shield' ? 'S' : (pw.kind === 'double' ? '2' : '+'), 0, 1);
      ctx.restore();
    }

    // enemies
    for (var ei = 0; ei < enemies.length; ei++) {
      var e = enemies[ei];
      ctx.save();
      ctx.translate(e.x, e.y);
      ctx.shadowColor = e.color; ctx.shadowBlur = 16;
      ctx.fillStyle = e.color;
      if (e.type === 'drone') {
        ctx.rotate(Math.PI / 4);
        ctx.fillRect(-11, -11, 22, 22);
        ctx.shadowBlur = 0; ctx.fillStyle = '#050510';
        ctx.fillRect(-5, -5, 10, 10);
      } else if (e.type === 'weaver') {
        ctx.beginPath();
        ctx.moveTo(0, -18); ctx.lineTo(16, 12); ctx.lineTo(0, 5); ctx.lineTo(-16, 12);
        ctx.closePath(); ctx.fill();
        ctx.shadowBlur = 0; ctx.fillStyle = '#050510';
        ctx.beginPath(); ctx.arc(0, -2, 4, 0, Math.PI * 2); ctx.fill();
      } else {
        ctx.beginPath();
        for (var k = 0; k < 6; k++) {
          var ang = k * Math.PI / 3;
          var px = Math.cos(ang) * 28, py = Math.sin(ang) * 28;
          if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.closePath(); ctx.fill();
        ctx.shadowBlur = 0; ctx.fillStyle = '#050510';
        ctx.beginPath(); ctx.arc(0, 0, 10, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = e.color;
        ctx.beginPath(); ctx.arc(0, 0, 5, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
      // hp pips for damaged multi-hp enemies
      if (e.hp > 1) {
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 11px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
        ctx.fillText('x' + e.hp, e.x, e.y + e.r + 2);
      }
    }

    // player bullets
    for (var bi = 0; bi < bullets.length; bi++) {
      var b = bullets[bi];
      ctx.save();
      ctx.shadowColor = '#ffe14d'; ctx.shadowBlur = 10;
      ctx.fillStyle = '#fff7ae';
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    // enemy bullets
    for (var bi2 = 0; bi2 < ebullets.length; bi2++) {
      var eb = ebullets[bi2];
      ctx.save();
      ctx.shadowColor = '#ff4d6d'; ctx.shadowBlur = 12;
      ctx.fillStyle = '#ff5c7a';
      ctx.beginPath(); ctx.arc(eb.x, eb.y, eb.r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(eb.x, eb.y, 3, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    // player ship (blink while invulnerable)
    if (player.alive && (state === 'playing' || state === 'paused')) {
      if (player.inv <= 0 || Math.floor(elapsed * 12) % 2 === 0) {
        ctx.save();
        ctx.translate(player.x, player.y);
        ctx.shadowColor = '#00f0ff'; ctx.shadowBlur = 18;
        // engine flame
        ctx.fillStyle = '#ff9f1c';
        var fl = 10 + Math.random() * 10;
        ctx.beginPath(); ctx.moveTo(-6, 12); ctx.lineTo(0, 12 + fl); ctx.lineTo(6, 12); ctx.closePath(); ctx.fill();
        // hull
        ctx.fillStyle = '#00f0ff';
        ctx.beginPath();
        ctx.moveTo(0, -20); ctx.lineTo(13, 12); ctx.lineTo(5, 7); ctx.lineTo(0, 10);
        ctx.lineTo(-5, 7); ctx.lineTo(-13, 12);
        ctx.closePath(); ctx.fill();
        ctx.shadowBlur = 0;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.arc(0, -4, 4, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
        if (player.shield) {
          ctx.save();
          ctx.strokeStyle = '#37e6ff'; ctx.lineWidth = 2.5;
          ctx.shadowColor = '#37e6ff'; ctx.shadowBlur = 14;
          ctx.beginPath(); ctx.arc(player.x, player.y, 30 + 3 * Math.sin(elapsed * 5), 0, Math.PI * 2); ctx.stroke();
          ctx.restore();
        }
      }
    }

    // particles
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      ctx.globalAlpha = Math.max(0, p.life / p.max);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    ctx.globalAlpha = 1;

    // floating score popups
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (var j = 0; j < pops.length; j++) {
      var pp = pops[j];
      ctx.globalAlpha = clamp(pp.life, 0, 1);
      ctx.font = 'bold 20px monospace';
      ctx.fillStyle = pp.color;
      ctx.fillText(pp.text, pp.x, pp.y);
    }
    ctx.globalAlpha = 1;

    ctx.restore(); // end shake

    // bomb flash
    if (flashT > 0) {
      ctx.globalAlpha = clamp(flashT * 1.6, 0, 0.55);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = 1;
    }

    if (state === 'playing' || state === 'paused') drawHUD();
    if (state === 'menu') drawMenu();
    else if (state === 'paused') drawPaused();
    else if (state === 'gameover') drawGameOver();
  }

  function drawHUD() {
    // top strip
    ctx.fillStyle = 'rgba(5,5,20,0.55)';
    ctx.fillRect(0, 0, W, 64);
    ctx.fillStyle = 'rgba(0,240,255,0.35)';
    ctx.fillRect(0, 64, W, 2);

    // LIVES — ship icons, top-left corner
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.font = 'bold 13px monospace';
    ctx.fillStyle = '#8ef6ff';
    ctx.fillText('LIVES', 16, 20);
    for (var i = 0; i < lives; i++) drawShipIcon(34 + i * 30, 44, 1, '#00f0ff');

    // SCORE — top centre
    ctx.textAlign = 'center';
    ctx.font = 'bold 15px monospace';
    ctx.fillStyle = '#8ef6ff';
    ctx.fillText('SCORE', W / 2, 18);
    ctx.font = 'bold 30px monospace';
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = '#00f0ff'; ctx.shadowBlur = 12;
    ctx.fillText(String(score), W / 2, 44);
    ctx.shadowBlur = 0;

    // WAVE — top-right corner
    ctx.textAlign = 'right';
    ctx.font = 'bold 15px monospace';
    ctx.fillStyle = '#8ef6ff';
    ctx.fillText('WAVE', W - 16, 18);
    ctx.font = 'bold 30px monospace';
    ctx.fillStyle = '#ffe14d';
    ctx.shadowColor = '#ff9f1c'; ctx.shadowBlur = 12;
    ctx.fillText(String(wave), W - 16, 44);
    ctx.shadowBlur = 0;

    // bombs — bottom-left
    ctx.textAlign = 'left';
    ctx.font = 'bold 13px monospace';
    ctx.fillStyle = '#ffb3c6';
    ctx.fillText('BOMBS', 16, H - 44);
    for (var b = 0; b < bombs; b++) {
      ctx.save();
      ctx.shadowColor = '#ff4d6d'; ctx.shadowBlur = 10;
      ctx.fillStyle = '#ff5c7a';
      ctx.beginPath(); ctx.arc(30 + b * 26, H - 22, 8, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    // hi-score — bottom-right
    ctx.textAlign = 'right';
    ctx.font = 'bold 13px monospace';
    ctx.fillStyle = '#8ef6ff';
    ctx.fillText('HI-SCORE  ' + hiScore, W - 16, H - 30);
    // active power-up timers
    if (player.doubleT > 0) {
      ctx.textAlign = 'center';
      ctx.font = 'bold 14px monospace';
      ctx.fillStyle = '#ffe14d';
      ctx.fillText('DOUBLE SHOT ' + Math.ceil(player.doubleT) + 's', W / 2, 84);
    }
  }

  function panelBox(x, y, w, h) {
    ctx.fillStyle = 'rgba(5,5,24,0.82)';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = '#00f0ff'; ctx.lineWidth = 2;
    ctx.shadowColor = '#00f0ff'; ctx.shadowBlur = 18;
    ctx.strokeRect(x, y, w, h);
    ctx.shadowBlur = 0;
  }

  function drawMenu() {
    ctx.fillStyle = 'rgba(5,5,16,0.55)';
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';

    ctx.font = 'bold 84px monospace';
    ctx.shadowColor = '#ff2fd6'; ctx.shadowBlur = 30;
    ctx.fillStyle = '#ffffff';
    ctx.fillText('NEON', W / 2, 250);
    ctx.shadowColor = '#00f0ff';
    ctx.fillText('VOID', W / 2, 335);
    ctx.shadowBlur = 0;

    ctx.font = 'bold 20px monospace';
    ctx.fillStyle = '#ffe14d';
    ctx.fillText('— A NEON ARCADE SHOOTER —', W / 2, 400);

    panelBox(110, 450, 500, 240);
    ctx.font = 'bold 17px monospace';
    ctx.fillStyle = '#ffffff';
    var lines = [
      'MOUSE  move ship  •  CLICK / SPACE  bomb',
      'ARROWS / WASD  move  •  P  pause  •  M  mute',
      '',
      'Blast drones, weavers and tanks.',
      'Grab S = shield, 2 = double shot, + = extra life.',
      'Clear every wave to advance. 3 ships. Good luck!'
    ];
    for (var i = 0; i < lines.length; i++) {
      ctx.fillText(lines[i], W / 2, 480 + i * 32);
    }

    if (hiScore > 0) {
      ctx.font = 'bold 18px monospace';
      ctx.fillStyle = '#8ef6ff';
      ctx.fillText('HI-SCORE  ' + hiScore, W / 2, 730);
    }
    ctx.font = 'bold 24px monospace';
    ctx.fillStyle = Math.floor(elapsed * 2) % 2 === 0 ? '#00f0ff' : '#ffffff';
    ctx.fillText('CLICK OR PRESS ENTER TO START', W / 2, 790);
  }

  function drawPaused() {
    ctx.fillStyle = 'rgba(5,5,16,0.6)';
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = 'bold 56px monospace';
    ctx.shadowColor = '#00f0ff'; ctx.shadowBlur = 24;
    ctx.fillStyle = '#ffffff';
    ctx.fillText('PAUSED', W / 2, H / 2 - 30);
    ctx.shadowBlur = 0;
    ctx.font = 'bold 20px monospace';
    ctx.fillStyle = '#8ef6ff';
    ctx.fillText('Press P to resume', W / 2, H / 2 + 30);
  }

  function drawGameOver() {
    ctx.fillStyle = 'rgba(5,5,16,0.72)';
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';

    ctx.font = 'bold 64px monospace';
    ctx.shadowColor = '#ff2f5e'; ctx.shadowBlur = 28;
    ctx.fillStyle = '#ffffff';
    ctx.fillText('GAME OVER', W / 2, 330);
    ctx.shadowBlur = 0;

    if (newHigh) {
      ctx.font = 'bold 24px monospace';
      ctx.fillStyle = '#ffe14d';
      ctx.fillText('★ NEW HIGH SCORE! ★', W / 2, 400);
    }

    ctx.font = 'bold 18px monospace';
    ctx.fillStyle = '#8ef6ff';
    ctx.fillText('FINAL SCORE', W / 2, 470);
    ctx.font = 'bold 58px monospace';
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = '#00f0ff'; ctx.shadowBlur = 18;
    ctx.fillText(String(score), W / 2, 520);
    ctx.shadowBlur = 0;

    ctx.font = 'bold 18px monospace';
    ctx.fillStyle = '#8ef6ff';
    ctx.fillText('HI-SCORE  ' + hiScore + '      WAVE REACHED  ' + wave, W / 2, 590);

    ctx.font = 'bold 24px monospace';
    ctx.fillStyle = Math.floor(elapsed * 2) % 2 === 0 ? '#00f0ff' : '#ffffff';
    ctx.fillText('PRESS ENTER OR CLICK TO RESTART', W / 2, 680);
  }

  /* ---------------- main loop ---------------- */
  var last = 0;
  function loop(t) {
    requestAnimationFrame(loop);
    var dt = Math.min((t - last) / 1000 || 0.016, 0.05);
    last = t;
    update(dt);
    draw();
  }

  /* ---------------- input ---------------- */
  function toCanvas(e) {
    var r = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - r.left) * (W / r.width),
      y: (e.clientY - r.top) * (H / r.height)
    };
  }
  canvas.addEventListener('mousemove', function (e) {
    var p = toCanvas(e);
    mouse.x = p.x; mouse.y = p.y; mouse.active = true;
  });
  canvas.addEventListener('mousedown', function (e) {
    audio();
    var p = toCanvas(e);
    mouse.x = p.x; mouse.y = p.y; mouse.active = true;
    if (state === 'menu' || state === 'gameover') startGame();
    else if (state === 'playing') useBomb();
  });
  window.addEventListener('keydown', function (e) {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].indexOf(e.code) >= 0) e.preventDefault();
    if (e.repeat) return;
    keys[e.code] = true;
    audio();
    if (e.code === 'Enter') {
      if (state === 'menu' || state === 'gameover') startGame();
    } else if (e.code === 'Space') {
      if (state === 'playing') useBomb();
    } else if (e.code === 'KeyP') {
      if (state === 'playing') state = 'paused';
      else if (state === 'paused') state = 'playing';
    } else if (e.code === 'KeyM') {
      muted = !muted;
      popup(player.x, player.y - 40, muted ? 'MUTED' : 'SOUND ON', '#8ef6ff');
    }
  });
  window.addEventListener('keyup', function (e) { keys[e.code] = false; });
  window.addEventListener('blur', function () { keys = {}; if (state === 'playing') state = 'paused'; });

  /* ---------------- resize: keep 720x960 logical size, scale to fit ---------------- */
  function fit() {
    var pad = 16;
    var aw = window.innerWidth - pad, ah = window.innerHeight - pad;
    var s = Math.min(aw / W, ah / H, 1.15);
    canvas.style.width = Math.floor(W * s) + 'px';
    canvas.style.height = Math.floor(H * s) + 'px';
  }
  window.addEventListener('resize', fit);
  fit();

  requestAnimationFrame(loop);

  /* Debug/test hooks (harmless in play): expose state + transitions. */
  window.NEONVOID = {
    get state() { return state; },
    get score() { return score; },
    get lives() { return lives; },
    get wave() { return wave; },
    get bombs() { return bombs; },
    get hiScore() { return hiScore; },
    get enemies() { return enemies; },
    get bullets() { return bullets; },
    get ebullets() { return ebullets; },
    get player() { return player; },
    start: startGame,
    hurt: damagePlayer,
    bomb: useBomb,
    _set: function (o) {
      if (o.enemies !== undefined) enemies = o.enemies;
      if (o.spawnQueue !== undefined) spawnQueue = o.spawnQueue;
      if (o.ebullets !== undefined) ebullets = o.ebullets;
    }
  };
})();
