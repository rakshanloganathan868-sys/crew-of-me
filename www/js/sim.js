/* Deterministic heist simulation. No DOM, no timers, no randomness: the same
 * inputs always give the same heist, which is what makes echoes possible.
 * Positions are in tiles; tile (c,r) has its centre at (c+0.5, r+0.5). */
(function (root) {
  const TICK = 60;
  const SPEED = 3.7 / TICK;
  const RADIUS = 0.29;
  const GUARD_SPEED = 1.5 / TICK;
  const GUARD_RUN = 3 / TICK;
  const GUARD_TURN = 5 / TICK;
  const GUARD_PAUSE = Math.round(0.5 * TICK);
  const FOV = 0.46;              // half angle, radians
  const SPOT_TICKS = 7;          // time in view before a guard reacts
  const BUMP = 0.6;
  const CYCLE = 144;              // timed traps repeat every 2.4 s
  const SPIKES_UP = 54;          // ...and spikes are up for the first 0.9 s of it
  const LASER_ON = 66;
  const WARN = 24;               // spikes rattle this long before they rise
  const CRACK_TICKS = 24;        // a cracked tile gives way this long after the first step
  const BEAM = 0.24;             // half width of a laser's deadly line
  const FACE = { right: 0, down: Math.PI / 2, left: Math.PI, up: -Math.PI / 2 };

  const angleDiff = (a, b) => {
    let d = (a - b) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    return d;
  };

  function parse(level) {
    const g = {
      w: level.map[0].length, h: level.map.length, wall: [], doors: [], plates: [], levers: [], spikes: [], cracks: [], lasers: [],
      start: null, exit: null, loot: null, gem: null
    };
    level.map.forEach((row, r) => {
      if (row.length !== g.w) throw new Error(`${level.name}: row ${r} has the wrong width`);
      [...row].forEach((ch, c) => {
        g.wall.push(ch === '#');
        const at = { c, r, x: c + 0.5, y: r + 0.5 };
        if ('ABCXY'.includes(ch)) g.doors.push({ ...at, id: ch.toLowerCase() });
        else if ('abc'.includes(ch)) g.plates.push({ ...at, id: ch });
        else if ('123'.includes(ch)) g.spikes.push({ ...at, phase: +ch - 1 });
        else if (ch === '~') g.cracks.push(at);
        else if ('xy'.includes(ch)) g.levers.push({ ...at, id: ch });
        else if (ch === 'S') g.start = at;
        else if (ch === 'E') g.exit = at;
        else if (ch === '$') g.loot = at;
        else if (ch === '*') g.gem = at;
      });
    });
    for (const l of level.lasers || []) {
      const [c0, r0] = l.from, [c1, r1] = l.to;
      g.lasers.push({ c0, r0, c1, r1, flat: r0 === r1, off: l.off || null, phase: l.phase || 0 });
    }
    return g;
  }

  /** Ticks into the repeating cycle for a timed trap. */
  const beatOf = (phase, tick) => (tick + CYCLE - phase * CYCLE / 3) % CYCLE;

  class Sim {
    /** @param echoes array of recorded paths: flat [x0,y0,x1,y1,...] */
    constructor(level, echoes = [], withPlayer = true) {
      this.level = level;
      this.grid = parse(level);
      const s = this.grid.start;
      this.tick = 0;
      this.limit = level.time * TICK;
      this.cracked = this.grid.cracks.map(() => 0);   // 0 whole, 1.. crumbling, > CRACK_TICKS a hole
      this.echoes = echoes.map(path => ({ path, x: s.x, y: s.y, dx: 0, dy: 1, moving: false, caught: false }));
      this.player = withPlayer
        ? { path: [], x: s.x, y: s.y, dx: 0, dy: 1, moving: false, caught: false, loot: false, gem: false }
        : null;
      this.open = {};
      this.pulled = {};
      this.held = this.grid.plates.map(() => false);
      this.guards = (level.guards || []).map(d => {
        const pts = d.path.map(([c, r]) => ({ x: c + 0.5, y: r + 0.5 }));
        const ang = pts.length > 1
          ? Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x)
          : FACE[d.face];
        return { pts, loop: !!d.loop, range: d.range, x: pts[0].x, y: pts[0].y, ang,
          next: pts.length > 1 ? 1 : 0, dir: 1, pause: 0, seen: new Map(), busy: null, moving: false };
      });
      this.result = null;       // 'won' | 'caught' | 'trapped' | 'time'
      this.trap = null;         // 'spikes' | 'laser' | 'fall'
      this.events = [];
      this.updateDoors(true);
    }

    get agents() { return this.player ? [...this.echoes, this.player] : this.echoes; }

    solid(c, r) {
      const g = this.grid;
      if (c < 0 || r < 0 || c >= g.w || r >= g.h) return true;
      if (g.wall[r * g.w + c]) return true;
      const d = g.doors.find(o => o.c === c && o.r === r);
      return !!d && !this.open[d.id];
    }

    /** Advance one tick. ix,iy is the desired direction (any length; 0,0 = stand still). */
    step(ix = 0, iy = 0) {
      if (this.result) return;
      this.events = [];
      const i = this.tick++;
      for (const e of this.echoes) {
        if (e.caught) { e.moving = false; continue; }
        const k = Math.min(i, e.path.length / 2 - 1) * 2;
        if (k < 0) continue;
        const nx = e.path[k], ny = e.path[k + 1];
        const dx = nx - e.x, dy = ny - e.y;
        e.moving = Math.hypot(dx, dy) > 0.004;
        if (e.moving) { e.dx = dx; e.dy = dy; }
        e.x = nx; e.y = ny;
      }
      if (this.player) this.movePlayer(ix, iy);
      this.updateDoors(false);
      this.guards.forEach(g => this.stepGuard(g));
      this.stepTraps();
      if (this.player && !this.result) this.checkGoals();
      if (!this.result && this.tick >= this.limit) this.result = 'time';
    }

    movePlayer(ix, iy) {
      const p = this.player, len = Math.hypot(ix, iy);
      const ox = p.x, oy = p.y;
      if (len > 0.001) {
        p.dx = ix / len; p.dy = iy / len;
        p.x += p.dx * SPEED; p.y += p.dy * SPEED;
        this.collide(p, ox, oy);
      }
      p.moving = Math.hypot(p.x - ox, p.y - oy) > 0.004;
      p.x = Math.round(p.x * 1e4) / 1e4;
      p.y = Math.round(p.y * 1e4) / 1e4;
      p.path.push(p.x, p.y);
    }

    collide(p, ox, oy) {
      const inC = Math.floor(ox), inR = Math.floor(oy);
      for (let pass = 0; pass < 3; pass++) {
        // Resolve the deepest overlap first so flat walls beat corners.
        let best = null;
        for (let r = Math.floor(p.y - RADIUS); r <= Math.floor(p.y + RADIUS); r++) {
          for (let c = Math.floor(p.x - RADIUS); c <= Math.floor(p.x + RADIUS); c++) {
            // A door that shuts on you never traps you.
            if ((c === inC && r === inR) || !this.solid(c, r)) continue;
            const qx = Math.max(c, Math.min(p.x, c + 1)), qy = Math.max(r, Math.min(p.y, r + 1));
            const dx = p.x - qx, dy = p.y - qy, d = Math.hypot(dx, dy);
            if (d >= RADIUS - 1e-9) continue;
            if (!best || d < best.d) best = { dx, dy, d };
          }
        }
        if (!best) return;
        if (best.d < 1e-6) { p.x = ox; p.y = oy; return; }
        p.x += best.dx / best.d * (RADIUS - best.d);
        p.y += best.dy / best.d * (RADIUS - best.d);
      }
    }

    updateDoors(silent) {
      const g = this.grid, on = o => this.agents.some(a => !a.fell && Math.floor(a.x) === o.c && Math.floor(a.y) === o.r);
      g.plates.forEach((p, i) => {
        const h = on(p);
        if (h !== this.held[i] && !silent) this.events.push(h ? 'plate' : 'unplate');
        this.held[i] = h;
      });
      for (const l of g.levers) {
        if (!this.pulled[l.id] && on(l)) { this.pulled[l.id] = true; this.events.push('lever'); }
      }
      for (const d of g.doors) {
        const was = !!this.open[d.id];
        const now = 'xy'.includes(d.id)
          ? !!this.pulled[d.id]
          : g.plates.every((p, i) => p.id !== d.id || this.held[i]);
        if (now !== was && !silent) this.events.push(now ? 'open' : 'close');
        this.open[d.id] = now;
      }
    }

    spikeUp(s, tick = this.tick) { return beatOf(s.phase, tick) < SPIKES_UP; }
    spikeWarn(s) { return beatOf(s.phase, this.tick) >= CYCLE - WARN; }
    laserOn(l, tick = this.tick) {
      if (l.off) return !this.grid.plates.every((p, i) => p.id !== l.off || this.held[i]);
      return beatOf(l.phase, tick) < LASER_ON;
    }
    inBeam(l, x, y) {
      return l.flat ? Math.abs(y - l.r0 - 0.5) < BEAM && x >= l.c0 && x <= l.c1 + 1
        : Math.abs(x - l.c0 - 0.5) < BEAM && y >= l.r0 && y <= l.r1 + 1;
    }
    isHole(i) { return this.cracked[i] > CRACK_TICKS; }

    /** Is a tile deadly at some later tick? Lets the test robots wait like a person would. */
    deadlyAt(c, r, tick) {
      const g = this.grid;
      return g.spikes.some(s => s.c === c && s.r === r && this.spikeUp(s, tick))
        || g.lasers.some(l => this.inBeam(l, c + 0.5, r + 0.5) && this.laserOn(l, tick))
        || g.cracks.some((k, i) => k.c === c && k.r === r && this.isHole(i));
    }

    stepTraps() {
      const g = this.grid, inTile = (a, o) => Math.floor(a.x) === o.c && Math.floor(a.y) === o.r;
      g.cracks.forEach((k, i) => {
        if (this.cracked[i]) {
          if (++this.cracked[i] === CRACK_TICKS + 1) this.events.push('collapse');
        } else if (this.agents.some(a => !a.fell && inTile(a, k))) { this.cracked[i] = 1; this.events.push('crack'); }
      });
      for (const a of this.agents) {
        if (a.fell) continue;
        let trap = null;
        if (g.cracks.some((k, i) => this.isHole(i) && inTile(a, k))) trap = 'fall';
        else if (a.caught) continue;
        else if (g.spikes.some(s => inTile(a, s) && this.spikeUp(s))) trap = 'spikes';
        else if (g.lasers.some(l => this.inBeam(l, a.x, a.y) && this.laserOn(l))) trap = 'laser';
        if (!trap) continue;
        if (a === this.player) {
          if (!this.result) { this.result = 'trapped'; this.trap = trap; this.events.push(trap); }
        } else if (trap === 'fall') { a.fell = a.caught = true; a.moving = false; this.events.push('fall'); }
      }
    }

    /** Clear line between two points (walls and shut doors block). */
    clear(x0, y0, x1, y1) {
      const d = Math.hypot(x1 - x0, y1 - y0), n = Math.ceil(d / 0.08);
      for (let i = 1; i < n; i++) {
        const t = i / n;
        if (this.solid(Math.floor(x0 + (x1 - x0) * t), Math.floor(y0 + (y1 - y0) * t))) return false;
      }
      return true;
    }

    sees(g, x, y) {
      const dx = x - g.x, dy = y - g.y, d = Math.hypot(dx, dy);
      if (d < BUMP) return this.clear(g.x, g.y, x, y);
      return d <= g.range && Math.abs(angleDiff(Math.atan2(dy, dx), g.ang)) <= FOV && this.clear(g.x, g.y, x, y);
    }

    /** How far a guard's torch reaches in one direction; used to draw the beam. */
    ray(g, ang) {
      const cx = Math.cos(ang), cy = Math.sin(ang);
      for (let d = 0.1; d < g.range; d += 0.03) {
        if (this.solid(Math.floor(g.x + cx * d), Math.floor(g.y + cy * d))) return d;
      }
      return g.range;
    }

    stepGuard(g) {
      g.moving = false;
      if (g.busy) {
        const dx = g.busy.x - g.x, dy = g.busy.y - g.y, d = Math.hypot(dx, dy);
        g.ang = Math.atan2(dy, dx);
        if (d > 0.75) { g.x += dx / d * GUARD_RUN; g.y += dy / d * GUARD_RUN; g.moving = true; }
        return;
      }
      if (g.pts.length > 1) this.patrol(g);
      for (const a of this.agents) {
        if (a.caught) continue;
        const n = this.sees(g, a.x, a.y) ? (g.seen.get(a) || 0) + 1 : Math.max(0, (g.seen.get(a) || 0) - 1);
        g.seen.set(a, n);
        if (n >= SPOT_TICKS) {
          a.caught = true; a.moving = false; g.busy = a;
          this.events.push('caught');
          if (a === this.player) this.result = 'caught';
          return;
        }
      }
    }

    patrol(g) {
      if (g.pause > 0) { g.pause--; return; }
      const t = g.pts[g.next], dx = t.x - g.x, dy = t.y - g.y, d = Math.hypot(dx, dy);
      if (d < GUARD_SPEED) {
        g.x = t.x; g.y = t.y;
        if (g.loop) g.next = (g.next + 1) % g.pts.length;
        else {
          if (g.next + g.dir < 0 || g.next + g.dir >= g.pts.length) g.dir *= -1;
          g.next += g.dir;
        }
        g.pause = GUARD_PAUSE;
        return;
      }
      const want = Math.atan2(dy, dx), diff = angleDiff(want, g.ang);
      if (Math.abs(diff) > GUARD_TURN) { g.ang += Math.sign(diff) * GUARD_TURN; return; }
      g.ang = want;
      g.x += dx / d * GUARD_SPEED; g.y += dy / d * GUARD_SPEED;
      g.moving = true;
    }

    checkGoals() {
      const p = this.player, g = this.grid;
      const near = o => o && Math.hypot(o.x - p.x, o.y - p.y) < 0.55;
      if (!p.loot && near(g.loot)) { p.loot = true; this.events.push('loot'); }
      if (!p.gem && near(g.gem)) { p.gem = true; this.events.push('gem'); }
      if (p.loot && near(g.exit)) { this.result = 'won'; this.events.push('win'); }
    }
  }

  root.EH = root.EH || {};
  Object.assign(root.EH, { Sim, parse, CRACK_TICKS, TICK, SPEED, RADIUS, FOV });
  if (typeof module !== 'undefined') module.exports = root.EH;
})(typeof window !== 'undefined' ? window : globalThis);
