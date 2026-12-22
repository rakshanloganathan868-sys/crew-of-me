/* Screens, input, saving and the frame loop. All rules live in sim.js. */
(function (EH) {
  const { LEVELS, Sim, CRACK_TICKS, TICK, art, audio } = EH;
  const $ = id => document.getElementById(id);
  const app = $('app'), board = $('board'), stage = $('stage');
  const bctx = board.getContext('2d');
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const REWIND_MS = 650;
  const TRIM = 0.6;                  // outer wall left off each edge so the rooms are bigger

  /* ---------- saved progress ---------- */
  const SAVE_KEY = 'echo-heist-v1';  // the game's first name; changing it would wipe saved progress
  const save = { done: {}, sfx: true, music: true, hat: 'beanie' };
  try { Object.assign(save, JSON.parse(localStorage.getItem(SAVE_KEY)) || {}); } catch { /* start fresh */ }
  // The first version stored progress by position in its list of ten levels.
  ['inside-job', 'chain-gang', 'the-long-way-round', 'fall-guy', 'hand-off', 'night-shift', 'red-handed', 'overtime', 'two-man-job', 'the-big-one']
    .forEach((id, i) => { if (save.done[i]) { save.done[id] ??= save.done[i]; delete save.done[i]; } });
  const store = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch { /* private mode */ } };
  const marksOf = i => save.done[LEVELS[i].id] || { out: false, gem: false, crew: false };
  const isDone = i => !!save.done[LEVELS[i].id];
  const unlocked = i => i === 0 || isDone(i) || isDone(i - 1);
  const count = m => m.out + m.gem + m.crew;
  const totalMarks = () => LEVELS.reduce((n, _, i) => n + count(marksOf(i)), 0);
  const firstOpen = () => LEVELS.findIndex((_, i) => !isDone(i));

  const HATS = [['beanie', 'Beanie', 0], ['party', 'Party hat', 6], ['cowboy', 'Cowboy hat', 15], ['chef', 'Chef hat', 27], ['top', 'Top hat', 42], ['crown', 'Crown', 60]];

  /* ---------- what echoes say ---------- */
  const LINES = {
    start: ['Not again.', 'Which one of us is real?', 'I did this already.', 'After you. I mean me.', 'Same plan?', 'I look good.'],
    plate: ['Got the door!', 'I live here now.', 'Go, go, go!', 'Standing. My one talent.'],
    lever: ['Done my bit!', 'Click!', 'You are welcome.'],
    caught: ['Worth it!', 'Tell me I love me!', 'I want my lawyer. Me.', 'It was the other me!'],
    fall: ['Aaaaah!', 'Not the floor!'],
    end: ['I will wait here.', 'Any time now.', 'Tick tock.']
  };
  const FAILS = {
    spikes: ['Spiked! Wait for them to drop.', 'Ouch. Watch the rhythm.', 'Those were the pointy bits.'],
    laser: ['Zapped! Wait for the beam to blink off.', 'Crispy. Try that run again.'],
    laserLinked: ['Zapped! Someone has to hold the matching plate.'],
    fall: ['The floor gave way. It only holds one crossing.', 'Down you go. Cracked floor breaks after one trip.']
  };
  const pick = list => list[Math.floor(Math.random() * list.length)];

  /* ---------- state ---------- */
  let li = 0, level, sim, echoes = [];
  let mode = 'idle';                 // ready | run | rewind | caught | won | paused
  let resumeMode = 'ready', rewind = null, replay = null, replayPickup = null;
  let trappedFor = 0;
  let roomLayer = null, tile = 0, doorAnim = {}, stepPhase = new Map(), hintAt = 0;
  let clock = 0, last = 0, acc = 0, shake = 0, wonPath = null;
  const keys = new Set();
  let stick = null;
  let bits = [], talk = [], spoken = null;   // particles, speech bubbles, who has said what

  function show(screen) {
    app.dataset.screen = screen;
    if (screen !== 'game') { mode = 'idle'; closeSheet(); }
    if (screen === 'levels') listLevels();
    if (screen === 'title') $('play').textContent = isDone(0) ? 'Continue' : 'Play';
    stick = null; keys.clear();
  }

  /* ---------- levels ---------- */
  function start(i) {
    li = i; level = LEVELS[i]; echoes = []; hintAt = 0; doorAnim = {}; roomLayer = null; replay = null;
    $('levelName').textContent = level.name;
    show('game'); closeSheet(); newRun(); layout();
  }

  function newRun() {
    sim = new Sim(level, echoes);
    mode = 'ready'; acc = 0; stepPhase = new Map(); replay = null;
    talk = []; spoken = new Map(); doorAnim = {};
    drawCrew(); hint();
  }

  /** Plays the run backwards, then starts the next one. */
  function rewindThen(next) {
    if (calm.matches || !sim.tick) { next(); newRun(); return; }
    audio.play('rewind');
    rewind = { t: 0, from: sim.tick, sim, next };
    mode = 'rewind';
  }

  function keepRun() {
    const path = sim.player.path;
    closeSheet();
    rewindThen(() => { echoes = [...echoes, path]; advanceHint('echo'); });
  }
  function retryRun() { closeSheet(); rewindThen(() => {}); }

  function stopRun() {
    if (mode === 'ready') return toast('Move first, then stop where you want the echo to stand.');
    if (mode !== 'run') return;
    if (echoes.length >= level.slots) return toast('No echoes left. Undo one, or finish the heist in this run.');
    keepRun();
  }
  function undoEcho() {
    if (!['ready', 'run'].includes(mode) || !echoes.length) return;
    audio.play('unplate');
    rewindThen(() => { echoes = echoes.slice(0, -1); });
  }

  function runEnded() {
    const room = echoes.length < level.slots;
    if (sim.result === 'time') {
      if (room) { toast('Time! That run is now an echo.'); keepRun(); }
      else { toast('Out of time and out of echoes. Try that run again.'); retryRun(); }
    } else if (sim.result === 'caught') {
      mode = 'caught'; shake = calm.matches ? 0 : 0.3;
      sheet('Caught!', room ? 'Keep this run and the guard will be busy arresting your echo next time.' : 'You have no echoes left to keep, so take that run again.', [],
        room ? [['Keep as echo', keepRun, true], ['Try again', retryRun]] : [['Try again', retryRun, true]]);
    } else if (sim.result === 'trapped') {
      const p = sim.player;
      shake = calm.matches ? 0 : 0.3;
      burst(p.x, p.y, sim.trap === 'laser' ? ['#ff9d00', '#fffaf0'] : ['#33122f', '#fffaf0', '#d5263a'], 16);
      const linked = sim.trap === 'laser' && sim.grid.lasers.some(l => l.off && sim.inBeam(l, p.x, p.y) && sim.laserOn(l));
      toast(pick(FAILS[linked ? 'laserLinked' : sim.trap]));
      mode = 'trapped'; trappedFor = 0;
    } else if (sim.result === 'won') won();
  }

  function won() {
    mode = 'won'; wonPath = sim.player.path;
    const now = { out: true, gem: sim.player.gem, crew: echoes.length <= level.par };
    const old = marksOf(li), before = totalMarks();
    save.done[level.id] = { out: true, gem: old.gem || now.gem, crew: old.crew || now.crew };
    store(); advanceHint('win');
    startReplay();
    if (!calm.matches) for (let i = 0; i < 4; i++) burst(1.5 + Math.random() * 6, 1 + Math.random() * 3, ['#ffc233', '#0c9a99', '#e2437f', '#fffaf0', '#d5263a'], 22, 1.6);
    const prize = HATS.find(h => h[2] > before && h[2] <= totalMarks());
    if (prize) { save.hat = prize[0]; store(); audio.play('unlock'); }
    const end = li === LEVELS.length - 1;
    const secs = (sim.tick / TICK).toFixed(1);
    const all = LEVELS.every((_, i) => count(marksOf(i)) === 3);
    setTimeout(() => {
      if (mode !== 'won') return;
      sheet(end ? 'Retired rich' : 'Clean getaway',
        end ? (all ? 'Every heist, every diamond, every perfect crew. Enjoy the crown.' : 'That was the last vault. Go back for the marks you missed.') + (prize && !all ? ` You unlocked the ${prize[1].toLowerCase()}.` : '')
          : `You escaped in ${secs} seconds with ${echoes.length} ${echoes.length === 1 ? 'echo' : 'echoes'}.` + (prize ? ` You unlocked the ${prize[1].toLowerCase()} and put it on.` : ''),
        [[now.out, 'Escaped with the gold'], [now.gem, 'Took the diamond too'], [now.crew, `Used ${level.par} ${level.par === 1 ? 'echo' : 'echoes'} or fewer`]],
        [end ? ['All heists', () => show('levels'), true] : ['Next heist', () => start(li + 1), true], ['Play again', () => start(li)]]);
    }, 700);
  }

  function startReplay() {
    replay = new Sim(level, [...echoes, wonPath], false);
    replayPickup = { loot: false, gem: false };
  }

  function pause() {
    if (!['ready', 'run'].includes(mode)) return;
    resumeMode = mode; mode = 'paused'; stick = null; keys.clear();
    sheet('Paused', '', [], [
      ['Resume', () => { closeSheet(); mode = resumeMode; }, true],
      ['Restart heist', () => start(li)],
      [save.sfx ? 'Turn sound off' : 'Turn sound on', () => { toggle('sfx'); mode = resumeMode; pause(); }],
      [save.music ? 'Turn music off' : 'Turn music on', () => { toggle('music'); mode = resumeMode; pause(); }],
      ['Leave heist', () => show('levels')]
    ]);
  }

  /* ---------- small UI ---------- */
  const markSvg = yes => yes
    ? '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#33122f"/><path d="M6.5 12.5l3.6 3.6 7.4-7.8" fill="none" stroke="#ffc233" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>'
    : '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.5" fill="none" stroke="#7a5a63" stroke-width="2" stroke-dasharray="3 3"/></svg>';

  function sheet(title, text, marks, buttons) {
    $('sheetTitle').textContent = title;
    $('sheetText').textContent = text;
    $('sheetMarks').innerHTML = marks.map(([yes, label]) => `<li class="${yes ? 'yes' : 'no'}">${markSvg(yes)}${label}</li>`).join('');
    $('sheetButtons').replaceChildren(...buttons.map(([label, fn, main]) => {
      const b = document.createElement('button');
      b.className = 'btn' + (main ? ' gold' : ''); b.textContent = label;
      b.onclick = () => { audio.play('tap'); fn(); };
      return b;
    }));
    $('sheet').hidden = false;
    $('sheetButtons').firstElementChild.focus({ preventScroll: true });
  }
  function closeSheet() { $('sheet').hidden = true; }

  let toastTimer;
  function toast(text) {
    const t = $('toast'); t.textContent = text; t.classList.add('on');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 2400);
  }

  function hint() { $('hint').textContent = level.hints[hintAt]?.text || ''; }
  function advanceHint(event) {
    if (level.hints[hintAt]?.until === event) { hintAt++; hint(); }
  }

  /* ---------- rules and credits ---------- */
  // Every picture is the real in-game artwork, drawn on a floor tile that is 1.3 tiles wide.
  const at = { c: 0, r: 0, x: 0.5, y: 0.5 };
  const THINGS = [
    ['Plate', 'Its door is open only while someone stands on it. If two plates match, both must be held.', c => art.plate(c, { ...at, id: 'a' }, false)],
    ['Door', 'Match its colour and shape to a plate or a lever.', c => art.door(c, { ...at, id: 'b' }, 0)],
    ['Lever', 'Touch it once and its door stays open for the rest of the run.', c => art.lever(c, { ...at, id: 'x' }, false)],
    ['Guard', 'Stay out of the torch beam. A guard who catches an echo is busy until the run ends, so getting caught on purpose can help.', c => art.guard(c, 0.5, 0.72, { ang: 0.6 })],
    ['Spikes', 'They rattle just before they shoot up. Cross while they are down.', c => art.spikes(c, at, true, false, 0)],
    ['Orange laser', 'Blinks on and off. Cross while it is off.', c => art.laser(c, { c0: 0, c1: 0, r0: 0, r1: 0, flat: true, off: null }, true, 0)],
    ['Coloured laser', 'Stays on until its matching plate is held.', c => art.laser(c, { c0: 0, c1: 0, r0: 0, r1: 0, flat: true, off: 'a' }, true, 0)],
    ['Cracked floor', 'Holds one crossing, then breaks. An echo that uses it breaks it too.', c => art.crack(c, at, 0)],
    ['Gold', 'You need it before the exit will count.', c => art.loot(c, at, 0)],
    ['Diamond', 'Optional, and worth a mark.', c => art.gem(c, 0.5, 0.5, 1.4)]
  ];
  let infoFrom = null, infoResume = null;
  function openInfo(kind, from) {
    infoFrom = from;
    if (['ready', 'run'].includes(mode)) { infoResume = mode; mode = 'paused'; stick = null; keys.clear(); }
    $('infoTitle').textContent = kind === 'rules' ? 'How to play' : 'Credits';
    $('rules').hidden = kind !== 'rules'; $('credits').hidden = kind !== 'credits';
    if (kind === 'rules') {
      $('things').replaceChildren(...THINGS.map(([name, text, draw]) => {
        const li2 = document.createElement('li'), c = document.createElement('canvas'), d = document.createElement('div'), b = document.createElement('b');
        c.width = c.height = 192; const x = c.getContext('2d');
        x.fillStyle = art.C.tileB; x.fillRect(0, 0, 192, 192); x.scale(192 / 1.3, 192 / 1.3); x.translate(0.15, 0.15); draw(x);
        b.textContent = name; d.append(b, text); li2.append(c, d); return li2;
      }));
      $('rules').scrollTop = 0;
    } else {
      const c = $('creditArt'); c.width = 660; c.height = 450; const x = c.getContext('2d'); x.scale(400, 400);
      art.thief(x, 0.4, 0.78, { echo: true, scale: 0.8, look: [1, 0.2], hat: save.hat }); art.thief(x, 1.25, 0.78, { echo: true, scale: 0.8, look: [-1, 0.2], hat: save.hat });
      art.thief(x, 0.825, 0.8, { look: [0, 0.3], loot: true, scale: 0.9, hat: save.hat });
    }
    $('info').hidden = false; $('infoClose').focus({ preventScroll: true });
  }
  function closeInfo() {
    if ($('info').hidden) return;
    $('info').hidden = true;
    if (infoResume) { mode = infoResume; infoResume = null; }
    if (app.dataset.screen !== 'game') infoFrom?.focus({ preventScroll: true });
  }

  function listLevels() {
    const total = totalMarks();
    listHats(total);
    $('total').textContent = `${total} of ${LEVELS.length * 3} marks`;
    const cards = LEVELS.map((l, i) => {
      const li2 = document.createElement('li'), b = document.createElement('button'), m = marksOf(i), ok = unlocked(i);
      b.className = 'btn'; b.disabled = !ok;
      b.innerHTML = `<b>${i + 1}</b><span>${l.name}<small>${ok ? `${l.time} sec, ${l.par} ${l.par === 1 ? 'echo' : 'echoes'}` : 'Finish the heist before it'}</small></span>` +
        (ok ? `<svg class="marks" viewBox="0 0 66 20" role="img" aria-label="${count(m)} of 3 marks">${[m.out, m.gem, m.crew].map((y, k) =>
          `<circle cx="${11 + k * 22}" cy="10" r="8" fill="${y ? '#ffc233' : 'none'}" stroke="#33122f" stroke-width="2.5"/>`).join('')}</svg>` : '');
      b.onclick = () => { audio.play('tap'); start(i); };
      li2.append(b); return li2;
    });
    $('levelList').replaceChildren(...[['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard'], ['expert', 'Expert']].flatMap(([tier, label]) => {
      const h = document.createElement('h3'), ol = document.createElement('ol');
      h.textContent = label; ol.append(...cards.filter((_, i) => LEVELS[i].tier === tier));
      return [h, ol];
    }));
  }

  function listHats(total) {
    $('hats').replaceChildren(...HATS.map(([id, label, need]) => {
      const b = document.createElement('button'), c = document.createElement('canvas'), ok = total >= need;
      c.width = 156; c.height = 174;
      const x = c.getContext('2d'); x.scale(140, 140);
      art.thief(x, 78 / 140, 0.93, { hat: id, look: [0.3, 0.2], alpha: ok ? 1 : 0.35 });
      b.className = 'btn'; b.disabled = !ok; b.setAttribute('aria-pressed', save.hat === id);
      b.append(c, ok ? label : `${need} marks`);
      b.onclick = () => { save.hat = id; store(); audio.play('plate'); listHats(total); };
      return b;
    }));
  }

  /* ---------- particles and speech ---------- */
  function burst(x, y, colours, n, force = 1) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 7, v = (1 + Math.random() * 3) * force;
      bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 2 * force, life: 0.6 + Math.random() * 0.7 * force, spin: Math.random() * 9, col: pick(colours) });
    }
  }
  function say(who, kind) {
    const said = spoken.get(who) || new Set();
    if (said.has(kind) || talk.length > 1) return;
    said.add(kind); spoken.set(who, said);
    talk = talk.filter(t => t.who !== who);
    talk.push({ who, text: pick(LINES[kind]), life: 1.7 });
  }
  /** Echoes comment on what they are doing. Only the newest one opens its mouth at the start. */
  function chatter() {
    const g = sim.grid, on = (a, o) => Math.floor(a.x) === o.c && Math.floor(a.y) === o.r;
    sim.echoes.forEach((e, i) => {
      if (e.fell) say(e, 'fall');
      else if (e.caught) say(e, 'caught');
      else if (sim.tick === 20 && i === sim.echoes.length - 1) say(e, 'start');
      else if (g.levers.some(l => on(e, l))) say(e, 'lever');
      else if (!e.moving && g.plates.some(p => on(e, p))) say(e, 'plate');
      else if (sim.tick > e.path.length / 2 + 90) say(e, 'end');
    });
  }

  function drawCrew() {
    const dpr = Math.min(3, devicePixelRatio || 1), out = [];
    for (let i = 0; i < level.slots; i++) {
      const c = document.createElement('canvas'); c.width = 36 * dpr; c.height = 44 * dpr;
      const x = c.getContext('2d'); x.scale(36 * dpr, 36 * dpr);
      art.thief(x, 0.5, 0.9, { echo: true, alpha: i < echoes.length ? 1 : 0.28, scale: 1.05, hat: save.hat, look: [0.4, 0.2] });
      out.push(c);
    }
    const s = document.createElement('span'); s.textContent = `${echoes.length} of ${level.slots} echoes`;
    $('crew').replaceChildren(...out, s);
    $('undo').disabled = !echoes.length;
  }

  function toggle(kind) {
    save[kind] = !save[kind]; store(); audio.set(kind, save[kind]); if (save[kind]) audio.unlock(); syncToggles();
  }
  function syncToggles() {
    document.querySelectorAll('[data-toggle]').forEach(b => {
      const v = save[b.dataset.toggle]; b.setAttribute('aria-pressed', v);
      b.textContent = (b.dataset.toggle === 'sfx' ? 'Sound ' : 'Music ') + (v ? 'on' : 'off');
    });
  }

  /* ---------- layout ---------- */
  function layout() {
    if (app.dataset.screen !== 'game' || !sim) return;
    const g = sim.grid, dpr = Math.min(3, devicePixelRatio || 1);
    const css = Math.min(stage.clientWidth / (g.w - 2 * TRIM), stage.clientHeight / (g.h - 2 * TRIM));
    if (css <= 0) return;
    const px = Math.max(8, Math.floor(css * dpr));
    if (px === tile && roomLayer) return;
    tile = px;
    board.width = Math.round(px * (g.w - 2 * TRIM)); board.height = Math.round(px * (g.h - 2 * TRIM));
    board.style.width = board.width / dpr + 'px'; board.style.height = board.height / dpr + 'px';
    roomLayer = document.createElement('canvas'); roomLayer.width = board.width; roomLayer.height = board.height;
    const c = roomLayer.getContext('2d'); c.scale(px, px); c.translate(-TRIM, -TRIM); art.room(c, g);
  }
  new ResizeObserver(layout).observe(stage);

  /* ---------- drawing ---------- */
  function render(dt) {
    const s = mode === 'won' && replay ? replay : sim;
    if (!roomLayer) layout();
    if (!roomLayer) return;
    const c = bctx, g = s.grid;
    c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(roomLayer, 0, 0);
    c.setTransform(tile, 0, 0, tile, -TRIM * tile, -TRIM * tile);
    if (shake > 0) { shake -= dt; c.translate(Math.sin(clock * 70) * shake * 0.25, 0); }

    g.cracks.forEach((k, i) => art.crack(c, k, s.isHole(i) ? 1 : s.cracked[i] / (CRACK_TICKS + 1)));
    g.spikes.forEach(q => art.spikes(c, q, s.spikeUp(q), s.spikeWarn(q), clock));
    g.plates.forEach((p, i) => art.plate(c, p, s.held[i]));
    g.levers.forEach(l => art.lever(c, l, s.pulled[l.id]));
    const got = mode === 'won' ? replayPickup : s.player;
    if (!got.loot) art.loot(c, g.loot, clock);
    if (!got.gem) { c.fillStyle = 'rgba(51,18,47,.2)'; c.beginPath(); c.ellipse(g.gem.x, g.gem.y + 0.33, 0.2, 0.06, 0, 0, 7); c.fill(); art.gem(c, g.gem.x, g.gem.y + Math.sin(clock * 3 + 1) * 0.04, 1); }
    if (got.loot && mode !== 'won') {
      c.strokeStyle = art.C.gold; c.lineWidth = 0.08; const k = 0.42 + Math.sin(clock * 6) * 0.06;
      c.strokeRect(g.exit.x - k, g.exit.y - k, k * 2, k * 2);
    }
    if (mode !== 'rewind') s.guards.forEach(q => { if (!q.busy) art.beam(c, s, q, [...q.seen.values()].some(v => v > 1)); });
    g.doors.forEach((d, i) => {
      const to = s.open[d.id] ? 1 : 0, from = doorAnim[i] ?? to;
      doorAnim[i] = from + Math.sign(to - from) * Math.min(Math.abs(to - from), dt * 6);
      art.door(c, d, doorAnim[i]);
    });

    g.lasers.forEach(l => art.laser(c, l, s.laserOn(l), clock));

    const things = [];
    let back = 0;
    if (mode === 'rewind') { const e = Math.min(1, rewind.t / REWIND_MS); back = 1 - e * e * (3 - 2 * e); }
    s.agents.forEach((a, i) => {
      let { x, y } = a;
      const live = a === s.player || (mode === 'won' && i === s.agents.length - 1);
      if (mode === 'rewind') {
        const k = Math.min(Math.floor(rewind.from * back), a.path.length / 2 - 1) * 2;
        if (k >= 0) { x = a.path[k]; y = a.path[k + 1]; }
      }
      const n = Math.hypot(a.dx, a.dy) || 1;
      if (a.moving && mode !== 'paused') stepPhase.set(a, (stepPhase.get(a) || 0) + dt * 15);
      if (a.fell || (mode === 'trapped' && live && sim.trap === 'fall')) return;
      things.push({ y, draw: () => {
        art.thief(c, x, y, { echo: !live, alpha: live ? 1 : 0.82, look: [a.dx / n, a.dy / n], step: a.moving ? stepPhase.get(a) : 0,
          loot: live && got.loot, cuffed: a.caught, hat: save.hat });
        if (a.caught && !talk.some(t => t.who === a)) art.bubble(c, x, y, '!', art.C.red);
      } });
    });
    if (mode === 'ready') {
      const p = s.player, k = 0.42 + Math.sin(clock * 4) * 0.05;
      things.push({ y: -1, draw: () => { c.strokeStyle = art.C.red; c.lineWidth = 0.06; c.beginPath(); c.ellipse(p.x, p.y + 0.2, k, k * 0.5, 0, 0, 7); c.stroke(); } });
    }
    s.guards.forEach(q => {
      if (q.moving && mode !== 'paused') stepPhase.set(q, (stepPhase.get(q) || 0) + dt * 11);
      things.push({ y: q.y, draw: () => art.guard(c, q.x, q.y, { ang: q.ang, step: q.moving ? stepPhase.get(q) : 0, busy: !!q.busy }) });
    });
    things.sort((a, b) => a.y - b.y).forEach(t => t.draw());

    bits = bits.filter(b => (b.life -= dt) > 0);
    for (const b of bits) {
      b.vy += dt * 7; b.x += b.vx * dt; b.y += b.vy * dt; b.spin += dt * 8;
      c.save(); c.translate(b.x, b.y); c.rotate(b.spin); c.globalAlpha = Math.min(1, b.life * 3); c.fillStyle = b.col; c.fillRect(-0.09, -0.05, 0.18, 0.1); c.restore();
    }
    if (mode === 'run' || mode === 'ready') {
      talk = talk.filter(t => (t.life -= dt) > 0);
      talk.forEach(t => art.speech(c, t.who.x, t.who.y, t.text, Math.min(1, t.life * 4), g.w));
    }

    if (mode === 'rewind') {
      c.fillStyle = 'rgba(12,154,153,.22)'; c.fillRect(0, 0, g.w, g.h);
      c.fillStyle = 'rgba(255,250,240,.22)';
      for (let y = (clock * 9) % 1; y < g.h; y += 1) c.fillRect(0, y, g.w, 0.07);
    }
    if (stick && stick.on) {
      const r = board.getBoundingClientRect(), k = (g.w - 2 * TRIM) / r.width, x = (stick.x - r.left) * k + TRIM, y = (stick.y - r.top) * k + TRIM;
      c.fillStyle = 'rgba(51,18,47,.28)'; c.beginPath(); c.arc(x, y, 46 * k, 0, 7); c.fill();
      c.fillStyle = 'rgba(255,250,240,.6)'; c.beginPath(); c.arc(x + stick.dx * k, y + stick.dy * k, 20 * k, 0, 7); c.fill();
    }
  }

  function drawClock() {
    const back = mode === 'rewind' ? Math.max(0, 1 - rewind.t / REWIND_MS) : 1;
    const left = (sim.limit - sim.tick * back) / TICK;
    $('clock').textContent = left.toFixed(1);
    $('timeFill').style.transform = `scaleX(${left / level.time})`;
    $('game').classList.toggle('late', left <= 5 && mode === 'run');
  }

  /* ---------- input ---------- */
  function direction() {
    let x = 0, y = 0;
    if (keys.has('ArrowLeft') || keys.has('KeyA')) x--;
    if (keys.has('ArrowRight') || keys.has('KeyD')) x++;
    if (keys.has('ArrowUp') || keys.has('KeyW')) y--;
    if (keys.has('ArrowDown') || keys.has('KeyS')) y++;
    if (!x && !y && stick && stick.on) { x = stick.dx; y = stick.dy; }
    return [x, y];
  }

  const gameEl = $('game');
  gameEl.addEventListener('pointerdown', e => {
    if (e.target.closest('button') || stick) return;
    stick = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0, on: false };
    try { gameEl.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
  });
  gameEl.addEventListener('pointermove', e => {
    if (!stick || e.pointerId !== stick.id) return;
    let dx = e.clientX - stick.x, dy = e.clientY - stick.y;
    const d = Math.hypot(dx, dy), max = 46;
    // The stick follows a long drag, so reversing direction is always quick.
    if (d > max) { stick.x += dx * (1 - max / d); stick.y += dy * (1 - max / d); dx *= max / d; dy *= max / d; }
    stick.dx = dx; stick.dy = dy; stick.on = d > 9;
  });
  const release = e => { if (stick && e.pointerId === stick.id) stick = null; };
  gameEl.addEventListener('pointerup', release);
  gameEl.addEventListener('pointercancel', release);
  addEventListener('contextmenu', e => { if (e.target.closest('#game')) e.preventDefault(); });

  addEventListener('keydown', e => {
    if (!$('info').hidden) {
      if (e.code === 'Escape') closeInfo();
      if (e.code === 'Tab') { e.preventDefault(); (document.activeElement === $('infoClose') && !$('rules').hidden ? $('rules') : $('infoClose')).focus(); }
      return;
    }
    if (app.dataset.screen !== 'game' || e.metaKey || e.ctrlKey || e.altKey) return;
    if (!$('sheet').hidden) {
      if (e.code === 'Escape' && mode === 'paused') { closeSheet(); mode = resumeMode; }
      return;
    }
    if (/^(Arrow(Left|Right|Up|Down)|Key[WASD])$/.test(e.code)) { keys.add(e.code); audio.unlock(); e.preventDefault(); return; }
    if (e.repeat) return;
    if (e.code === 'Space') { e.preventDefault(); stopRun(); }
    else if (e.code === 'KeyZ') undoEcho();
    else if (e.code === 'KeyR') { if (mode === 'run') retryRun(); }
    else if (e.code === 'Escape' || e.code === 'KeyP') pause();
  });
  addEventListener('keyup', e => {
    keys.delete(e.code);
    if (e.code === 'Space' && app.dataset.screen === 'game' && $('sheet').hidden && $('info').hidden) e.preventDefault();
  });
  addEventListener('blur', () => { keys.clear(); stick = null; });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { pause(); audio.suspend(); } else audio.resume();
  });
  addEventListener('pointerdown', () => audio.unlock(), true);
  addEventListener('pointerup', () => audio.unlock(), true);

  const tap = (id, fn) => { $(id).onclick = () => { audio.play('tap'); fn(); $(id).blur(); }; };
  tap('play', () => { const n = firstOpen(); start(n < 0 ? 0 : n); });
  tap('toLevels', () => show('levels'));
  tap('toTitle', () => show('title'));
  tap('pause', pause);
  tap('stop', stopRun);
  tap('undo', undoEcho);
  tap('infoClose', closeInfo);
  $('info').addEventListener('click', e => { if (e.target === $('info')) closeInfo(); });
  document.querySelectorAll('[data-info]').forEach(b => { b.onclick = () => { audio.play('tap'); b.blur(); openInfo(b.dataset.info, b); }; });
  document.querySelectorAll('[data-toggle]').forEach(b => { b.onclick = () => toggle(b.dataset.toggle); });

  /* ---------- frame loop ---------- */
  function tickOnce() {
    const [x, y] = direction();
    if (mode === 'ready') { if (!x && !y) return; mode = 'run'; }
    sim.step(x, y);
    for (const e of sim.events) {
      audio.play(e);
      advanceHint(e);
      if (e === 'loot') burst(sim.player.x, sim.player.y, ['#ffc233', '#fffaf0', '#d18a10'], 14);
      if (e === 'gem') burst(sim.player.x, sim.player.y, ['#e2437f', '#ff9dbf', '#fffaf0'], 12);
      if (e === 'collapse') sim.grid.cracks.forEach((k, i) => { if (sim.cracked[i] === CRACK_TICKS + 1) burst(k.x, k.y, ['#dfae7f', '#7c4632'], 12, 0.7); });
    }
    chatter();
    if (sim.player.moving && sim.tick % 17 === 0) audio.play('step');
    const left = sim.limit - sim.tick;
    if (left <= 5 * TICK && left > 0 && left % TICK === 0) audio.play('tick');
    if (sim.result) runEnded();
  }

  function replayOnce() {
    if (replay.tick > wonPath.length / 2 + TICK * 1.2) { startReplay(); doorAnim = {}; }
    replay.step(); replay.result = null;
    const me = replay.echoes[replay.echoes.length - 1], g = replay.grid;
    if (Math.hypot(me.x - g.loot.x, me.y - g.loot.y) < 0.55) replayPickup.loot = true;
    if (Math.hypot(me.x - g.gem.x, me.y - g.gem.y) < 0.55) replayPickup.gem = true;
  }

  const poster = $('poster'), pctx = poster.getContext('2d');
  function drawPoster() {
    const dpr = Math.min(2, devicePixelRatio || 1), w = poster.clientWidth, h = poster.clientHeight;
    if (poster.width !== Math.round(w * dpr) || poster.height !== Math.round(h * dpr)) { poster.width = Math.round(w * dpr); poster.height = Math.round(h * dpr); }
    pctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    art.poster(pctx, w, h, calm.matches ? 0 : clock, save.hat);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000 || 0); last = now; clock += dt;
    if (app.dataset.screen === 'title') { drawPoster(); return; }
    if (app.dataset.screen !== 'game') return;
    if (mode === 'rewind') {
      rewind.t += dt * 1000;
      if (rewind.t >= REWIND_MS) { rewind.next(); newRun(); }
    } else if (mode === 'trapped') {
      trappedFor += dt; if (trappedFor > 0.7) retryRun();
    } else if (mode === 'run' || mode === 'ready' || mode === 'won') {
      acc += dt;
      while (acc >= 1 / TICK) {
        acc -= 1 / TICK;
        if (mode === 'won') replayOnce(); else if (mode === 'run' || mode === 'ready') tickOnce(); else break;
      }
    }
    render(dt); drawClock();
  }

  audio.on.sfx = save.sfx; audio.on.music = save.music;
  syncToggles(); show('title');
  document.fonts?.ready.then(() => { roomLayer = null; });
  requestAnimationFrame(frame);

  EH.start = start;
  EH.state = () => ({ sim, level: li, mode, echoes: echoes.length, tick: sim?.tick, player: sim?.player && { x: sim.player.x, y: sim.player.y, loot: sim.player.loot, gem: sim.player.gem } });
})(window.EH);
