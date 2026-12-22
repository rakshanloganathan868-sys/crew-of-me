/* All artwork, drawn in code. Every function works in tile units: the caller
 * scales the context so that 1 unit = 1 tile. */
(function (EH) {
  const C = {
    plum: '#33122f', plumTop: '#57224b', plumEdge: '#6f3260', cream: '#fbe3c4', tileA: '#f8d9b4', tileB: '#f3cfa6',
    gold: '#ffc233', goldDark: '#d18a10', skin: '#f3b58d', echo: '#0c9a99', echoDark: '#076a6c', echoLight: '#7fe0d6',
    navy: '#253266', navyDark: '#161f45', white: '#fffaf0', red: '#d5263a'
  };
  const KEY = {
    a: { main: '#d5263a', dark: '#8f1023', shape: 'circle' },
    b: { main: '#2166c9', dark: '#123f85', shape: 'triangle' },
    c: { main: '#7d3cab', dark: '#4e2070', shape: 'square' },
    x: { main: '#16875a', dark: '#0a5236', shape: 'diamond' },
    y: { main: '#c25a0a', dark: '#7d3703', shape: 'cross' }
  };

  function rr(c, x, y, w, h, r) { c.beginPath(); c.roundRect(x, y, w, h, r); }
  function oval(c, x, y, rx, ry) { c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); }

  function symbol(c, shape, x, y, s, fill) {
    c.fillStyle = fill;
    c.beginPath();
    if (shape === 'circle') c.arc(x, y, s, 0, 7);
    else if (shape === 'square') c.rect(x - s * 0.88, y - s * 0.88, s * 1.76, s * 1.76);
    else if (shape === 'triangle') { c.moveTo(x, y - s * 1.1); c.lineTo(x + s * 1.1, y + s * 0.85); c.lineTo(x - s * 1.1, y + s * 0.85); }
    else if (shape === 'diamond') { c.moveTo(x, y - s * 1.25); c.lineTo(x + s * 1.1, y); c.lineTo(x, y + s * 1.25); c.lineTo(x - s * 1.1, y); }
    else { c.rect(x - s * 1.1, y - s * 0.35, s * 2.2, s * 0.7); c.rect(x - s * 0.35, y - s * 1.1, s * 0.7, s * 2.2); }
    c.fill();
  }

  /** Walls and floor never change during a level, so they are painted once. */
  function room(c, g) {
    const wall = (x, y) => x < 0 || y < 0 || x >= g.w || y >= g.h || g.wall[y * g.w + x];
    for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) {
      if (wall(x, y)) continue;
      c.fillStyle = (x + y) % 2 ? C.tileA : C.tileB;
      c.fillRect(x, y, 1.01, 1.01);
      c.fillStyle = 'rgba(94,34,60,.17)';
      if (wall(x, y - 1)) c.fillRect(x, y, 1.01, 0.2);
      if (wall(x - 1, y)) c.fillRect(x, y, 0.1, 1.01);
    }
    for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) {
      if (!wall(x, y)) continue;
      const face = y + 1 < g.h && !wall(x, y + 1);
      c.fillStyle = C.plumTop; c.fillRect(x, y, 1.01, 1.01);
      if (face) {
        c.fillStyle = C.plum; c.fillRect(x, y + 0.58, 1.01, 0.43);
        c.fillStyle = C.plumEdge; c.fillRect(x, y + 0.53, 1.01, 0.06);
      }
    }
    const e = g.exit;
    c.fillStyle = C.echoDark; rr(c, e.c + 0.08, e.r + 0.08, 0.84, 0.84, 0.12); c.fill();
    c.strokeStyle = C.echoLight; c.lineWidth = 0.05; rr(c, e.c + 0.15, e.r + 0.15, 0.7, 0.7, 0.08); c.stroke();
    c.fillStyle = C.white; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.save(); c.translate(e.x, e.y + 0.02); c.scale(0.1, 0.1); c.font = '800 2.7px "Albert Sans", sans-serif'; c.fillText('EXIT', 0, 0); c.restore();
  }

  function plate(c, p, held) {
    const k = KEY[p.id];
    c.fillStyle = k.dark; rr(c, p.c + 0.09, p.r + 0.12, 0.82, 0.8, 0.14); c.fill();
    c.fillStyle = held ? k.main : C.white; rr(c, p.c + 0.12, p.r + (held ? 0.14 : 0.07), 0.76, 0.74, 0.12); c.fill();
    symbol(c, k.shape, p.x, p.y + (held ? 0.01 : -0.06), 0.2, held ? C.white : k.main);
  }

  function lever(c, l, on) {
    const k = KEY[l.id];
    c.fillStyle = k.dark; rr(c, l.c + 0.12, l.r + 0.2, 0.76, 0.66, 0.14); c.fill();
    c.fillStyle = on ? k.main : C.white; rr(c, l.c + 0.16, l.r + 0.22, 0.68, 0.54, 0.1); c.fill();
    const a = on ? 0.8 : -0.8, tx = l.x + Math.sin(a) * 0.34, ty = l.y + 0.05 - Math.cos(a) * 0.4;
    c.strokeStyle = C.plum; c.lineWidth = 0.1; c.lineCap = 'round';
    c.beginPath(); c.moveTo(l.x, l.y + 0.05); c.lineTo(tx, ty); c.stroke();
    symbol(c, k.shape, tx, ty, 0.13, on ? C.gold : k.main);
  }

  /** open: 0 shut, 1 open. The shutter slides sideways into the wall. */
  function door(c, d, open) {
    const k = KEY[d.id], w = 0.5 * (1 - open * 0.84);
    c.fillStyle = 'rgba(51,18,47,.25)'; c.fillRect(d.c, d.r, 1, 0.16);
    for (const side of [0, 1]) {
      const x = side ? d.c + 1 - w : d.c;
      c.fillStyle = k.main; c.fillRect(x, d.r, w, 0.58);
      c.fillStyle = k.dark; c.fillRect(x, d.r + 0.58, w, 0.42);
      c.fillStyle = 'rgba(255,255,255,.28)'; c.fillRect(x, d.r, w, 0.06);
    }
    if (open < 0.6) {
      c.globalAlpha = 1 - open / 0.6;
      c.fillStyle = C.white; oval(c, d.x, d.r + 0.42, 0.3, 0.3); c.fill();
      symbol(c, k.shape, d.x, d.r + 0.42, 0.16, k.main);
      c.globalAlpha = 1;
    }
  }

  function spikes(c, s, up, warn, t) {
    c.fillStyle = '#c9a27c'; rr(c, s.c + 0.07, s.r + 0.07, 0.86, 0.86, 0.1); c.fill();
    const jig = warn ? Math.sin(t * 60) * 0.025 : 0;
    for (const dy of [0.27, 0.55, 0.83]) for (const dx of [0.24, 0.5, 0.76]) {
      const x = s.c + dx + jig, y = s.r + dy, h = up ? 0.3 : warn ? 0.09 : 0;
      c.fillStyle = C.plum; oval(c, x, y, 0.085, 0.05); c.fill();
      if (!h) continue;
      c.fillStyle = '#eef1f6'; c.beginPath(); c.moveTo(x - 0.075, y); c.lineTo(x, y - h); c.lineTo(x, y + 0.02); c.fill();
      c.fillStyle = '#8f97ab'; c.beginPath(); c.moveTo(x + 0.075, y); c.lineTo(x, y - h); c.lineTo(x, y + 0.02); c.fill();
    }
  }

  /** stage: 0 whole, 0..1 crumbling, 1 a hole */
  function crack(c, k, stage) {
    if (stage >= 1) {
      c.fillStyle = '#1b0819'; rr(c, k.c + 0.04, k.r + 0.04, 0.92, 0.92, 0.16); c.fill();
      c.fillStyle = C.plumTop; c.fillRect(k.c + 0.1, k.r + 0.06, 0.8, 0.12);
      return;
    }
    const j = stage ? Math.sin(stage * 40) * 0.03 : 0;
    c.fillStyle = '#dfae7f'; c.fillRect(k.c + 0.05 + j, k.r + 0.05, 0.9, 0.9);
    c.strokeStyle = '#7c4632'; c.lineWidth = 0.05 + stage * 0.05; c.lineJoin = 'round';
    for (const line of [[[0.1, 0.3], [0.4, 0.42], [0.5, 0.2], [0.85, 0.12]], [[0.4, 0.42], [0.45, 0.68], [0.2, 0.9]], [[0.45, 0.68], [0.7, 0.62], [0.92, 0.8]]]) {
      c.beginPath(); line.forEach(([x, y]) => c.lineTo(k.c + x + j, k.r + y)); c.stroke();
    }
  }

  function laser(c, l, on, t) {
    const col = l.off ? KEY[l.off] : { main: '#ff9d00', dark: '#8a4b00', shape: 'cross' };
    const x0 = l.flat ? l.c0 : l.c0 + 0.5, y0 = l.flat ? l.r0 + 0.5 : l.r0, x1 = l.flat ? l.c1 + 1 : x0, y1 = l.flat ? y0 : l.r1 + 1;
    c.lineCap = 'butt';
    const line = (w, s) => { c.strokeStyle = s; c.lineWidth = w; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke(); };
    if (on) {
      c.globalAlpha = 0.28; line(0.36 + Math.sin(t * 30) * 0.04, col.main); c.globalAlpha = 1;
      line(0.15, col.main); line(0.05, C.white);
    } else { c.setLineDash([0.08, 0.22]); c.globalAlpha = 0.55; line(0.04, col.main); c.globalAlpha = 1; c.setLineDash([]); }
    for (const [x, y] of [[x0, y0], [x1, y1]]) {
      c.fillStyle = col.dark; oval(c, x, y, 0.2, 0.2); c.fill();
      symbol(c, col.shape, x, y, 0.095, on ? C.white : col.main);
    }
  }

  function loot(c, o, t) {
    const y = o.y + Math.sin(t * 3) * 0.03;
    c.fillStyle = 'rgba(51,18,47,.22)'; oval(c, o.x, o.y + 0.34, 0.38, 0.1); c.fill();
    for (const [dx, dy] of [[-0.2, 0.16], [0.2, 0.16], [0, -0.06]]) {
      const x = o.x + dx, b = y + dy;
      c.fillStyle = C.goldDark; c.beginPath(); c.moveTo(x - 0.21, b + 0.13); c.lineTo(x + 0.21, b + 0.13); c.lineTo(x + 0.15, b - 0.1); c.lineTo(x - 0.15, b - 0.1); c.fill();
      c.fillStyle = C.gold; c.beginPath(); c.moveTo(x - 0.17, b + 0.04); c.lineTo(x + 0.17, b + 0.04); c.lineTo(x + 0.13, b - 0.12); c.lineTo(x - 0.13, b - 0.12); c.fill();
    }
    sparkle(c, o.x + 0.26, y - 0.16, t);
  }

  function gem(c, x, y, s) {
    const p = [[-0.3, -0.08], [-0.16, -0.24], [0.16, -0.24], [0.3, -0.08], [0, 0.3]];
    c.fillStyle = '#e2437f'; c.beginPath(); p.forEach(([a, b]) => c.lineTo(x + a * s, y + b * s)); c.fill();
    c.fillStyle = '#ff9dbf'; c.beginPath(); [[-0.16, -0.24], [0.16, -0.24], [0.1, -0.08], [-0.1, -0.08]].forEach(([a, b]) => c.lineTo(x + a * s, y + b * s)); c.fill();
    c.fillStyle = '#b81f5a'; c.beginPath(); [[0.1, -0.08], [0.3, -0.08], [0, 0.3]].forEach(([a, b]) => c.lineTo(x + a * s, y + b * s)); c.fill();
  }

  function sparkle(c, x, y, t) {
    const s = Math.max(0, Math.sin(t * 2.3)) * 0.16;
    if (s < 0.02) return;
    c.fillStyle = C.white; c.beginPath();
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, r = i % 2 ? s * 0.28 : s; c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); }
    c.fill();
  }

  /** The thief, standing on (x,y). o: look [dx,dy], step phase, echo, loot, scale, cuffed */
  function thief(c, x, y, o = {}) {
    const e = o.echo, s = o.scale || 1, [lx, ly] = o.look || [0, 1], step = o.step || 0;
    const ink = e ? C.echoDark : '#241026', shirt = e ? C.echoLight : C.white, skin = e ? '#b9f0e8' : C.skin, hat = e ? C.echo : '#241026';
    c.save(); c.translate(x, y); c.scale(s, s);
    c.globalAlpha = o.alpha ?? 1;
    c.fillStyle = 'rgba(51,18,47,.28)'; oval(c, 0, 0.26, 0.27, 0.09); c.fill();
    const f = Math.sin(step) * 0.07, bob = Math.abs(Math.cos(step)) * (o.step ? 0.035 : 0);
    c.fillStyle = ink; oval(c, -0.12, 0.23 - Math.max(0, f), 0.1, 0.065); c.fill(); oval(c, 0.12, 0.23 - Math.max(0, -f), 0.1, 0.065); c.fill();
    c.translate(0, -bob);
    if (o.loot) {
      const side = lx > 0.2 ? -1 : 1;
      c.fillStyle = '#b98246'; oval(c, side * 0.25, -0.02, 0.2, 0.22); c.fill();
      c.fillStyle = '#8c5c2b'; oval(c, side * 0.2, -0.22, 0.07, 0.05); c.fill();
      c.fillStyle = C.gold; oval(c, side * 0.28, 0.01, 0.075, 0.075); c.fill();
    }
    // jumper
    c.save(); rr(c, -0.22, -0.16, 0.44, 0.38, 0.15); c.clip();
    c.fillStyle = shirt; c.fillRect(-0.3, -0.2, 0.6, 0.5);
    c.fillStyle = ink; for (const b of [-0.02, 0.09, 0.2]) c.fillRect(-0.3, b, 0.6, 0.055);
    c.restore();
    c.fillStyle = shirt; oval(c, -0.23, 0.06 + f * 0.5, 0.065, 0.085); c.fill(); oval(c, 0.23, 0.06 - f * 0.5, 0.065, 0.085); c.fill();
    if (o.cuffed) { c.strokeStyle = '#8d93a6'; c.lineWidth = 0.05; oval(c, -0.08, 0.1, 0.07, 0.07); c.stroke(); oval(c, 0.08, 0.1, 0.07, 0.07); c.stroke(); }
    // head
    c.fillStyle = skin; oval(c, 0, -0.28, 0.25, 0.225); c.fill();
    c.save(); oval(c, 0, -0.28, 0.25, 0.225); c.clip();
    const back = ly < -0.6;
    if (!back) {
      c.fillStyle = ink; c.fillRect(-0.3, -0.355 + ly * 0.02, 0.6, 0.145);
      c.fillStyle = C.white;
      for (const k of [-1, 1]) { oval(c, k * 0.095 + lx * 0.07, -0.283 + ly * 0.02, 0.058, 0.05); c.fill(); }
      c.fillStyle = e ? C.echoDark : '#241026';
      for (const k of [-1, 1]) { oval(c, k * 0.095 + lx * 0.095, -0.28 + ly * 0.03, 0.027, 0.03); c.fill(); }
    }
    c.fillStyle = hat; c.fillRect(-0.3, -0.56, 0.6, back ? 0.32 : 0.215);
    if (!o.hat || o.hat === 'beanie') { c.fillStyle = e ? C.echoLight : C.red; c.fillRect(-0.3, back ? -0.27 : -0.385, 0.6, 0.055); }
    c.restore();
    (HATS[o.hat] || HATS.beanie)(c, (col, echo) => { c.fillStyle = e ? echo : col; });
    c.restore();
  }

  // Each hat gets the thief's context and ink(colour, colour when worn by an echo).
  const HATS = {
    beanie(c, ink) { ink(C.red, C.echoLight); oval(c, 0, -0.51, 0.06, 0.05); c.fill(); },
    party(c, ink) {
      ink('#e2437f', C.echo); c.beginPath(); c.moveTo(-0.16, -0.43); c.quadraticCurveTo(0, -0.38, 0.16, -0.43); c.lineTo(0, -0.86); c.fill();
      ink(C.gold, C.echoLight); oval(c, 0, -0.86, 0.06, 0.06); c.fill(); oval(c, -0.05, -0.52, 0.03, 0.03); c.fill(); oval(c, 0.05, -0.62, 0.03, 0.03); c.fill();
    },
    cowboy(c, ink) {
      ink('#8c5c2b', C.echo); oval(c, 0, -0.42, 0.38, 0.085); c.fill(); rr(c, -0.17, -0.66, 0.34, 0.25, 0.1); c.fill();
      ink('#5c3817', C.echoLight); c.fillRect(-0.17, -0.49, 0.34, 0.05);
    },
    chef(c, ink) {
      ink(C.white, C.echoLight); c.fillRect(-0.17, -0.58, 0.34, 0.18); for (const x of [-0.13, 0.13, 0]) { oval(c, x, x ? -0.62 : -0.69, 0.13, 0.12); c.fill(); }
      ink('#d9cdbb', C.echo); c.fillRect(-0.17, -0.44, 0.34, 0.035);
    },
    top(c, ink) {
      ink('#241026', C.echoDark); oval(c, 0, -0.44, 0.32, 0.07); c.fill(); rr(c, -0.19, -0.86, 0.38, 0.43, 0.04); c.fill();
      ink(C.red, C.echoLight); c.fillRect(-0.19, -0.55, 0.38, 0.07);
    },
    crown(c, ink) {
      ink(C.gold, C.echoLight); c.beginPath(); [[-0.21, -0.42], [-0.25, -0.7], [-0.11, -0.56], [0, -0.77], [0.11, -0.56], [0.25, -0.7], [0.21, -0.42]].forEach(([x, y]) => c.lineTo(x, y)); c.fill();
      ink('#e2437f', C.echo); for (const x of [-0.11, 0, 0.11]) { oval(c, x, -0.47, 0.032, 0.032); c.fill(); }
    }
  };

  function guard(c, x, y, o) {
    const lx = Math.cos(o.ang), ly = Math.sin(o.ang), f = Math.sin(o.step || 0) * 0.07;
    c.save(); c.translate(x, y); c.scale(1.08, 1.08);
    c.fillStyle = 'rgba(51,18,47,.28)'; oval(c, 0, 0.27, 0.3, 0.1); c.fill();
    c.fillStyle = C.navyDark; oval(c, -0.13, 0.24 - Math.max(0, f), 0.11, 0.07); c.fill(); oval(c, 0.13, 0.24 - Math.max(0, -f), 0.11, 0.07); c.fill();
    c.fillStyle = C.navy; rr(c, -0.26, -0.17, 0.52, 0.41, 0.17); c.fill();
    c.fillStyle = C.navyDark; c.fillRect(-0.255, 0.07, 0.51, 0.06);
    c.fillStyle = C.gold; c.fillRect(-0.045, 0.06, 0.09, 0.08); oval(c, 0.12, -0.04, 0.045, 0.045); c.fill();
    if (!o.busy) {
      c.strokeStyle = '#4b4f5e'; c.lineWidth = 0.1; c.lineCap = 'round'; c.beginPath(); c.moveTo(lx * 0.2, 0.02 + ly * 0.14); c.lineTo(lx * 0.36, 0.02 + ly * 0.27); c.stroke();
    }
    c.fillStyle = C.skin; oval(c, 0, -0.27, 0.235, 0.21); c.fill();
    if (ly > -0.6) {
      c.fillStyle = '#241026'; for (const k of [-1, 1]) { oval(c, k * 0.085 + lx * 0.08, -0.29, 0.027, 0.034); c.fill(); }
      c.fillStyle = '#6b3a1e'; oval(c, -0.06 + lx * 0.08, -0.19, 0.075, 0.036); c.fill(); oval(c, 0.06 + lx * 0.08, -0.19, 0.075, 0.036); c.fill();
    }
    c.fillStyle = C.navy; c.beginPath(); c.ellipse(0, -0.38, 0.26, 0.15, 0, Math.PI, 0); c.fill(); c.fillRect(-0.26, -0.39, 0.52, 0.05);
    c.fillStyle = C.navyDark; oval(c, lx * 0.07, -0.335, 0.22, 0.045); c.fill();
    c.fillStyle = C.gold; oval(c, lx * 0.08, -0.43, 0.045, 0.045); c.fill();
    c.restore();
  }

  function beam(c, sim, g, alert) {
    const n = 72;
    c.beginPath(); c.moveTo(g.x, g.y);
    for (let i = 0; i <= n; i++) {
      const a = g.ang - EH.FOV + 2 * EH.FOV * i / n, d = sim.ray(g, a);
      c.lineTo(g.x + Math.cos(a) * d, g.y + Math.sin(a) * d);
    }
    c.closePath();
    c.fillStyle = alert ? 'rgba(224,38,38,.5)' : 'rgba(255,214,40,.55)'; c.fill();
    c.strokeStyle = alert ? 'rgba(170,10,30,.9)' : 'rgba(190,120,0,.55)'; c.lineWidth = 0.035; c.stroke();
  }

  function bubble(c, x, y, text, col) {
    c.fillStyle = C.white; oval(c, x, y - 0.86, 0.23, 0.21); c.fill();
    c.beginPath(); c.moveTo(x - 0.08, y - 0.7); c.lineTo(x + 0.08, y - 0.7); c.lineTo(x, y - 0.57); c.fill();
    c.save(); c.translate(x, y - 0.85); c.scale(0.1, 0.1); c.fillStyle = col; c.font = '800 3.2px "Albert Sans", sans-serif';
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, 0, 0.1); c.restore();
  }

  /** A line of speech above someone's head, kept inside the board. */
  function speech(c, x, y, text, alpha, w) {
    c.save(); c.globalAlpha = alpha; c.scale(0.1, 0.1); c.font = '700 3.3px "Albert Sans", sans-serif';
    const half = c.measureText(text).width / 20 + 0.16, cx = Math.max(0.65 + half, Math.min(w - 0.65 - half, x)), top = Math.max(0.7, y - 1.2);
    c.scale(10, 10);
    c.fillStyle = C.white; rr(c, cx - half, top, half * 2, 0.46, 0.18); c.fill();
    c.beginPath(); c.moveTo(x - 0.08, top + 0.44); c.lineTo(x + 0.08, top + 0.44); c.lineTo(x, top + 0.58); c.fill();
    c.scale(0.1, 0.1); c.fillStyle = C.plum; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, cx * 10, (top + 0.24) * 10); c.restore();
  }

  /** Title poster: a vault door, one thief, and the crew he used to be. */
  function poster(c, w, h, t, hat) {
    c.clearRect(0, 0, w, h);
    const wide = w > h * 1.05, cx = wide ? w * 0.7 : w / 2, cy = wide ? h * 0.5 : h * (h < 620 ? 0.6 : 0.6);
    const R = wide ? Math.min(h * 0.44, w * 0.29) : Math.min(w * 0.46, h * (h < 620 ? 0.155 : h < 760 ? 0.19 : 0.29));
    const ring = (r, col) => { c.fillStyle = col; c.beginPath(); c.arc(cx, cy, r, 0, 7); c.fill(); };
    c.fillStyle = '#c93420';
    for (let i = 0; i < 12; i++) {
      const a = i * Math.PI / 6 + t * 0.03; c.beginPath(); c.moveTo(cx, cy);
      c.arc(cx, cy, w + h, a, a + Math.PI / 12); c.fill();
    }
    ring(R * 1.08, C.plum); ring(R, C.gold); ring(R * 0.9, C.goldDark); ring(R * 0.87, C.cream);
    c.fillStyle = C.plum;
    for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; c.beginPath(); c.arc(cx + Math.cos(a) * R * 0.95, cy + Math.sin(a) * R * 0.95, R * 0.028, 0, 7); c.fill(); }
    c.fillStyle = C.plum; c.beginPath(); c.ellipse(cx, cy + R * 0.6, R * 0.8, R * 0.12, 0, 0, 7); c.fill();
    const S = R * 1.35, sway = Math.sin(t * 1.4) * 0.012;
    const put = (dx, dy, k, o) => { c.save(); c.translate(cx + dx * R, cy + dy * R); c.scale(S * k, S * k); thief(c, 0, 0, { ...o, hat }); c.restore(); };
    put(-0.6, 0.36, 0.6, { echo: true, alpha: 0.75, look: [1, 0.2] });
    put(0.6, 0.36, 0.6, { echo: true, alpha: 0.75, look: [-1, 0.2] });
    put(-0.36 + sway, 0.4, 0.74, { echo: true, alpha: 0.9, look: [0.7, 0.2] });
    put(0.36 - sway, 0.4, 0.74, { echo: true, alpha: 0.9, look: [-0.7, 0.2] });
    put(0, 0.46, 0.92, { look: [Math.sin(t * 0.8) * 0.8, 0.3], loot: true });
  }

  EH.art = { C, KEY, room, plate, lever, door, spikes, crack, laser, speech, loot, gem, thief, guard, beam, bubble, poster };
})(window.EH = window.EH || {});
