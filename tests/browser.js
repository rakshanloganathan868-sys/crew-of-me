/* Plays the whole game in a real browser, using only key presses, touches and on-screen
 * buttons, and checks every level can be finished with full marks.
 * Run: node tests/browser.js http://localhost:8123/ [screenshot dir] [levels, e.g. 1,2,3] */
const { chromium } = require('playwright');
const LEVELS = require('../www/js/levels.js'), { parse } = require('../www/js/sim.js');
const SOLUTIONS = require('./solutions.js'), { route } = require('./verify.js');
const [url, shots, only] = process.argv.slice(2);
const wanted = only ? only.split(',').map(n => n - 1) : LEVELS.map((_, i) => i);

(async () => {
  const browser = await chromium.launch(), errors = [];
  const page = await browser.newPage({ viewport: { width: 393, height: 852 }, hasTouch: true, isMobile: true });
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  await page.route('**/api/players', r => r.fulfill({ json: { players: 1 } }));   // the counter has its own test
  await page.goto(url);
  for (const i of wanted) {
    await page.evaluate(n => EH.start(n), i);
    const g = parse(LEVELS[i]), runs = SOLUTIONS[LEVELS[i].id];
    for (let n = 0; n < runs.length; n++) {
      // Expand the script to tile-by-tile targets, then walk it with real key events.
      let at = [g.start.c, g.start.r]; const plan = [];
      for (const s of runs[n]) {
        if (typeof s === 'number') plan.push(s); else { plan.push(...route(g, at, s).map(([c, r]) => [c + 0.5, r + 0.5])); at = s; }
      }
      await page.waitForFunction(() => EH.state().mode === 'ready');
      const end = await page.evaluate(plan => new Promise(done => {
        const down = new Set(), codes = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'];
        const press = want => codes.forEach(c => {
          if (want.includes(c) !== down.has(c)) {
            dispatchEvent(new KeyboardEvent(down.has(c) ? 'keyup' : 'keydown', { code: c }));
            down.has(c) ? down.delete(c) : down.add(c);
          }
        });
        let k = 0, until = null;
        (function go() {
          const s = EH.state();
          if (!['ready', 'run'].includes(s.mode)) { press([]); return done(s.mode); }
          // Like the robots in verify.js: do not step onto a trap that is about to fire.
          const next = plan[k], c = next && Math.floor(next[0]), r = next && Math.floor(next[1]);
          if (next?.length && (c !== Math.floor(s.player.x) || r !== Math.floor(s.player.y))) {
            for (let t = 0; t < 34; t += 2) if (s.sim.deadlyAt(c, r, s.tick + t)) { press([]); return requestAnimationFrame(go); }
          }
          if (k >= plan.length) { press([]); return done('end'); }
          const t = plan[k];
          if (typeof t === 'number') { press([]); until ??= s.tick + t * 60; if (s.tick >= until) { k++; until = null; } }
          else {
            const dx = t[0] - s.player.x, dy = t[1] - s.player.y, w = [];
            if (Math.abs(dx) > 0.12) w.push(dx < 0 ? codes[0] : codes[1]);
            if (Math.abs(dy) > 0.12) w.push(dy < 0 ? codes[2] : codes[3]);
            if (w.length) press(w); else { k++; return go(); }
          }
          requestAnimationFrame(go);
        })();
      }), plan);
      if (n < runs.length - 1) {
        if (end === 'caught') await page.tap('#sheetButtons .gold');
        else if (end === 'end') await page.tap('#stop');
      } else {
        await page.waitForSelector('#sheet:not([hidden])', { timeout: 4000 }).catch(() => {});
        const marks = await page.locator('#sheetMarks .yes').count();
        console.log(`${marks === 3 ? 'ok  ' : 'FAIL'} ${i + 1}. ${LEVELS[i].name}: ${end}, ${marks} of 3 marks`);
        if (marks !== 3) process.exitCode = 1;
        if (shots && i === 2) await page.screenshot({ path: `${shots}/won.png` });
        if (end === 'won') await page.tap('#sheetButtons .gold');
      }
      if (shots && [11, 13, 15, 16, 19].includes(i) && n === runs.length - 2) { await page.waitForTimeout(1200); await page.screenshot({ path: `${shots}/l${i + 1}.png` }); }
    }
  }
  // Touch: drag the stick right and check the thief moves; saved marks survive a reload.
  if (shots) await page.screenshot({ path: `${shots}/levels.png` });
  await page.reload();
  await page.tap('#toLevels');
  console.log('after reload:', await page.textContent('#total'));
  await page.tap('#levelList li:first-child button');
  await page.waitForFunction(() => EH.state().mode === 'ready');
  const x0 = (await page.evaluate(() => EH.state())).player.x;
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  await touch('touchStart', 150, 650); for (let i = 1; i < 8; i++) await touch('touchMove', 150 + i * 8, 650);
  await page.waitForTimeout(500);
  if (shots) await page.screenshot({ path: `${shots}/stick.png` });
  await touch('touchEnd');
  const x1 = (await page.evaluate(() => EH.state())).player.x;
  console.log(`${x1 > x0 + 0.5 ? 'ok  ' : 'FAIL'} touch stick moved the thief ${(x1 - x0).toFixed(2)} tiles`);
  if (!(x1 > x0 + 0.5)) process.exitCode = 1;
  // Let the clock run out: the run must become an echo by itself.
  await page.waitForFunction(() => EH.state().echoes === 1, null, { timeout: 30000 });
  console.log('ok   running out of time leaves an echo');
  console.log('page errors:', errors.length ? errors : 'none');
  if (errors.length) process.exitCode = 1;
  await browser.close();
})();
