# Crew of Me

A time-loop heist game for the browser. No build step and no dependencies:
everything in `www/` is the website. Upload that folder to any static host.

- `www/js/levels.js`  level maps, guards, hints
- `www/js/sim.js`     the rules (deterministic, no DOM)
- `www/js/art.js`, `audio.js`  drawn and synthesised in code
- `www/js/game.js`    screens, input, saving

Checks (Node, plus Playwright for the second):

    node tests/verify.js
    npx http-server www -p 8123 & node tests/browser.js http://localhost:8123/

After adding a level, add its solution to `tests/solutions.js`; `verify.js` then checks its clock and proves it
can be won with `par` echoes and cannot be won with fewer.

Fonts: Shrikhand and Albert Sans, both SIL Open Font License 1.1 (see `www/fonts/`).
