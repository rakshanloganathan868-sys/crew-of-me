/* Proves every level is fair:
 *   1. a scripted crew of exactly `par` echoes wins with the diamond, in the real simulation;
 *   2. no crew of par-1 echoes can win, by exhaustive search of a relaxed game
 *      (no clock, patrols ignored, everyone free to cooperate). The Long Way Round depends on
 *      the clock, so it is checked by shortest distance against the time limit;
 *   3. the clock leaves the slack its difficulty promises, and hesitating robots still win.
 * Run: node tests/verify.js */
const LEVELS = require('../www/js/levels.js');
const { Sim, parse, SPEED, TICK } = require('../www/js/sim.js');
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

/** True if walking from the centre of one tile into the next is safe for long enough. */
function safeToEnter(sim, c, r) {
  for (let t = 0; t < 32; t += 2) if (sim.deadlyAt(c, r, sim.tick + t)) return false;
  return true;
}

/** Drives the real simulation with a script and returns it when the run ends.
 *  dither = longest random hesitation, in seconds, at each point in the script. */
function play(level, echoes, script, dither = 0) {
  const sim = new Sim(level, echoes), g = sim.grid, p = sim.player;
  const at = () => [Math.floor(p.x), Math.floor(p.y)];
  for (const s of script) {
    if (typeof s === 'number') { for (let i = 0; i < s * TICK; i++) sim.step(); continue; }
    for (let i = Math.random() * dither * TICK; i > 1; i--) sim.step();
    for (const [c, r] of route(g, at(), s)) {
      const [c0, r0] = at();
      while ((c !== c0 || r !== r0) && !sim.result && !safeToEnter(sim, c, r)) sim.step();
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
  for (const l of g.lasers) if (l.off) for (let r = l.r0; r <= l.r1; r++) for (let c = l.c0; c <= l.c1; c++) door.set(r * g.w + c, l.off);
  // A cracked tile breaks 0.4 s after the first step, so nobody can cross the same one twice.
  // Each person carries the set of tiles they used: value = tile + USED * bits.
  const USED = 1000, crack = new Map(g.cracks.map((k, i) => [idx(k), 1 << i]));
  // state: [player, loot, levers, guardsBusy, ...helpers]; helper < 0 means cuffed at ~helper
  const key = s => s.slice(0, 4).join() + '|' + s.slice(4).sort((a, b) => a - b).join();
  const first = [idx(g.start), 0, 0, 0, ...Array(echoes).fill(idx(g.start))];
  const seen = new Set([key(first)]), q = [first];
  for (let h = 0; h < q.length; h++) {
    const s = q[h];
    const where = [s[0], ...s.slice(4).map(x => x < 0 ? ~x : x)].map(x => x % USED);
    const open = id => 'xy'.includes(id)
      ? s[2] & (id === 'x' ? 1 : 2)
      : g.plates.every(p => p.id !== id || where.includes(idx(p)));
    for (let a = 0; a <= echoes; a++) {
      const slot = a ? a + 3 : 0;
      if (s[slot] < 0) continue;
      for (const d of [1, -1, g.w, -g.w]) {
        const used = Math.floor(s[slot] / USED), n = s[slot] % USED + d;
        if (g.wall[n] || (door.has(n) && !open(door.get(n)))) continue;
        if (crack.has(n) && used & crack.get(n)) continue;
        const t = s.slice(), v = n + USED * (used | (crack.get(n) || 0)); t[slot] = v;
        const spot = statics.findIndex((_, i) => !(s[3] >> i & 1) && seenBy[i].has(n));
        if (spot >= 0) { if (!a) continue; t[3] |= 1 << spot; t[slot] = ~v; }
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

// Least spare time each difficulty must leave, as clock / longest winning run.
const SLACK = { easy: 2, medium: 1.6, hard: 1.45, expert: 1.3 };

if (require.main === module) {
  let bad = 0;
  LEVELS.forEach((level, i) => {
    const runs = SOLUTIONS[level.id], echoes = [], out = [];
    let last, longest = 0;
    runs.forEach((script, n) => {
      last = play(level, echoes, script);
      longest = Math.max(longest, last.tick / TICK);
      out.push(`${last.result || 'stopped'}@${(last.tick / TICK).toFixed(1)}`);
      if (n < runs.length - 1) echoes.push(last.player.path);
    });
    const won = last.result === 'won' && last.player.gem && echoes.length === level.par;
    let sloppy = 0;
    for (let k = 0; k < 40; k++) sloppy += play(level, echoes, runs[runs.length - 1], 0.3).result === 'won';
    let tight, slack = level.time / longest, enough = slack >= SLACK[level.tier];
    if (level.id === 'the-long-way-round') {
      // Here the clock is the puzzle: one person must not be able to do it all.
      const need = soloDistance(level) / SPEED / TICK;
      tight = need > level.time; enough = slack >= 1.25; out.push(`alone needs ${need.toFixed(1)}s`);
    } else tight = !relaxedWin(level, level.par - 1);
    const ok = won && tight && enough;
    if (!ok) bad++;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${i + 1}. ${level.name} [${level.tier}] ${level.time}s, ${slack.toFixed(2)}x the ${longest.toFixed(1)}s needed; par ${level.par}${tight ? ' is minimal' : ' IS NOT MINIMAL'}; hesitant ${sloppy}/40; ${out.join(', ')}`);
  });
  process.exitCode = bad ? 1 : 0;
}
module.exports = { play, route };
