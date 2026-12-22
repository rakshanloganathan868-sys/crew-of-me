/* Proves every level is fair:
 *   1. a scripted crew of exactly `par` echoes wins with the diamond, in the real simulation;
 *   2. no crew of par-1 echoes can win, by exhaustive search of a relaxed game
 *      (no clock, patrols ignored, everyone free to cooperate). Level 3 depends on
 *      the clock, so it is checked by shortest distance against the time limit.
 * Run: node tests/verify.js */
const LEVELS = require('../www/js/levels.js');
const { Sim, parse, RUN_TICKS, SPEED, TICK } = require('../www/js/sim.js');
const SOLUTIONS = require('./solutions.js');

function route(g, from, to) {
  const id = (c, r) => r * g.w + c, prev = new Map([[id(...from), null]]), q = [from];
  while (q.length) {
    const [c, r] = q.shift();
    if (c === to[0] && r === to[1]) break;
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const n = [c + dc, r + dr];
      if (g.wall[id(...n)] || prev.has(id(...n))) continue;
      prev.set(id(...n), [c, r]); q.push(n);
    }
  }
  const out = [];
  for (let n = to; n; n = prev.get(id(...n))) out.unshift(n);
  return out;
}

/** Drives the real simulation with a script and returns it when the run ends. */
function play(level, echoes, script) {
  const sim = new Sim(level, echoes), g = sim.grid, p = sim.player;
  const at = () => [Math.floor(p.x), Math.floor(p.y)];
  for (const s of script) {
    if (typeof s === 'number') { for (let i = 0; i < s * TICK; i++) sim.step(); continue; }
    for (const [c, r] of route(g, at(), s)) {
      while (!sim.result) {
        const dx = c + 0.5 - p.x, dy = r + 0.5 - p.y;
        if (Math.hypot(dx, dy) < 0.08) break;
        sim.step(dx, dy);
      }
    }
  }
  return sim;
}

/** Exhaustive search with `echoes` helpers plus the player. True if any win exists. */
function relaxedWin(level, echoes) {
  const g = parse(level), sim = new Sim(level);
  const statics = sim.guards.filter(x => x.pts.length === 1);
  const cells = g.wall.map((w, i) => i);
  const seenBy = statics.map(s => new Set(cells.filter(i => !g.wall[i] &&
    (() => { const o = sim.open; sim.open = { a: 1, b: 1, c: 1, x: 1, y: 1 };
      const v = sim.sees(s, i % g.w + 0.5, Math.floor(i / g.w) + 0.5); sim.open = o; return v; })())));
  const idx = o => o.r * g.w + o.c, door = new Map(g.doors.map(d => [idx(d), d.id]));
  // state: [player, loot, levers, guardsBusy, ...helpers]; helper < 0 means cuffed at ~helper
  const key = s => s.slice(0, 4).join() + '|' + s.slice(4).sort((a, b) => a - b).join();
  const first = [idx(g.start), 0, 0, 0, ...Array(echoes).fill(idx(g.start))];
  const seen = new Set([key(first)]), q = [first];
  for (let h = 0; h < q.length; h++) {
    const s = q[h];
    const where = [s[0], ...s.slice(4).map(x => x < 0 ? ~x : x)];
    const open = id => 'xy'.includes(id)
      ? s[2] & (id === 'x' ? 1 : 2)
      : g.plates.every(p => p.id !== id || where.includes(idx(p)));
    for (let a = 0; a <= echoes; a++) {
      const slot = a ? a + 3 : 0;
      if (s[slot] < 0) continue;
      for (const d of [1, -1, g.w, -g.w]) {
        const n = s[slot] + d;
        if (g.wall[n] || (door.has(n) && !open(door.get(n)))) continue;
        const t = s.slice(); t[slot] = n;
        const spot = statics.findIndex((_, i) => !(s[3] >> i & 1) && seenBy[i].has(n));
        if (spot >= 0) { if (!a) continue; t[3] |= 1 << spot; t[slot] = ~n; }
        for (const l of g.levers) if (idx(l) === n) t[2] |= l.id === 'x' ? 1 : 2;
        if (!a && n === idx(g.loot)) t[1] = 1;
        if (!a && t[1] && n === idx(g.exit)) return true;
        const k = key(t);
        if (!seen.has(k)) { seen.add(k); q.push(t); }
      }
    }
  }
  return false;
}

/** Lower bound on the walking distance start > lever > loot > exit, cutting every corner. */
function soloDistance(level) {
  const g = parse(level), N = 8, W = g.w * N, dist = (from, to) => {
    const D = new Float64Array(W * g.h * N).fill(1e9), at = o => Math.round(o.y * N) * W + Math.round(o.x * N);
    const free = (x, y) => !g.wall[Math.floor(y / N) * g.w + Math.floor(x / N)];
    const buckets = [[at(from)]]; D[at(from)] = 0;
    for (let b = 0; b < buckets.length; b++) for (const i of buckets[b] || []) {
      if (Math.floor(D[i] * 4) !== b) continue;
      for (let dy = -1; dy < 2; dy++) for (let dx = -1; dx < 2; dx++) {
        const x = i % W + dx, y = Math.floor(i / W) + dy, j = y * W + x, d = D[i] + Math.hypot(dx, dy);
        if ((dx || dy) && free(x, y) && d < D[j] - 1e-9) { D[j] = d; (buckets[Math.floor(d * 4)] ||= []).push(j); }
      }
    }
    return D[at(to)] / N / 1.0824 - 0.6;
  };
  return dist(g.start, g.levers[0]) + dist(g.levers[0], g.loot) + dist(g.loot, g.exit);
}

if (require.main === module) {
  let bad = 0;
  LEVELS.forEach((level, i) => {
    const out = [], runs = SOLUTIONS[i], echoes = [];
    let last;
    for (const script of runs) {
      if (!script) { out.push('no script'); break; }
      last = play(level, echoes, script);
      out.push(`${last.result || 'stopped'}@${(last.tick / TICK).toFixed(1)}`);
      if (script !== runs[runs.length - 1]) echoes.push(last.player.path);
    }
    const won = last.result === 'won' && last.player.gem && echoes.length === level.par;
    let tight;
    if (level.name === 'The Long Way Round') {
      const need = soloDistance(level), have = RUN_TICKS * SPEED;
      tight = need > have; out.push(`solo needs ${need.toFixed(1)} tiles, clock allows ${have.toFixed(1)}`);
    } else tight = !relaxedWin(level, level.par - 1);
    if (!won || !tight) bad++;
    console.log(`${won && tight ? 'ok  ' : 'FAIL'} ${i + 1}. ${level.name}: par ${level.par}${tight ? ' is minimal' : ' IS NOT MINIMAL'}; ${out.join(', ')}`);
  });
  process.exitCode = bad ? 1 : 0;
}
module.exports = { play, route };
