# Crew of Me

A time-loop heist game for the browser, by Rakshan Loganathan.

You have seconds to rob the vault. Every run you make replays beside you as an echo that
holds doors, pulls levers and distracts guards, so your crew is every run you already made.
Twenty heists, from easy to expert, with spikes, lasers, guards and collapsing floors.

## ▶ [Play it now: crew-of-me.netlify.app](https://crew-of-me.netlify.app)

Free, in your browser, on a phone or a computer. Nothing to install.

[![Title screen: click to play](docs/title.jpg)](https://crew-of-me.netlify.app)
![Three heists](docs/levels.jpg)

## How to play

1. Drag to move, or use the arrow keys or WASD. The clock starts when you do.
2. Press **Stop here** where you want help. That run becomes an echo and repeats every move you made.
3. Go again with your echoes beside you, grab the gold and reach the exit before time runs out.

The **?** button in the game explains every trap.

---

# For developers

Everything below is about changing the code. You don't need any of it to play.

## What is where

| Path | What it holds |
| --- | --- |
| `www/` | The whole website. Nothing to build; upload this folder to any web host. |
| `www/js/levels.js` | Level maps, guards, lasers, clocks and hints |
| `www/js/sim.js` | The rules of the game, with no graphics |
| `www/js/art.js` | All artwork, drawn in code |
| `www/js/audio.js` | Sound effects and music, made in code |
| `www/js/game.js` | Screens, controls, saving, rules and credits |
| `www/css/`, `www/fonts/` | Styles and lettering |
| `www/js/players.js` | Shows how many people are playing now |
| `netlify/functions/players.mjs` | Counts them, on Netlify |
| `tests/` | Checks that every heist is fair, and a robot that plays the game |
| `tools/icon.js` | Redraws the app icon |

## Run and test a copy

You need [Node.js](https://nodejs.org) 22.12 or newer.

    npm install
    npm start                      # serves your own copy on this computer only

    npm test                       # every heist can be won in time, and not with fewer echoes
    npx playwright install chromium
    # leave npm start running, then in a second window:
    npm run test:browser           # plays all twenty heists in a real browser (several minutes)

    npm run test:players           # the live player counter, with real browsers

## Add a heist

1. Add it to `www/js/levels.js`; the legend is at the top of the file.
2. Add a winning solution to `tests/solutions.js` under the same `id`.
3. Run `npm test`. It checks the clock against the difficulty and proves the echo target.

Never change a level's `id`: players' saved progress is stored under it.

## Live player count

The code includes an optional "playing now" counter, which is off on the current site. It needs
Netlify to deploy this repository, because `netlify/functions/players.mjs` runs on the server.
Without that, the counter stays hidden. It stores no names or addresses.

## Lettering

Shrikhand and Albert Sans, both under the SIL Open Font License 1.1. The licences are in `www/fonts/`.
