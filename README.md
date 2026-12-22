# Crew of Me

A time-loop heist game for the browser, by Rakshan Loganathan.

You have seconds to rob the vault. Every run you make replays beside you as an echo that
holds doors, pulls levers and distracts guards, so your crew is every run you already made.
Twenty heists, from easy to expert, with spikes, lasers, guards and collapsing floors.

![Title screen](docs/title.jpg)
![Three heists](docs/levels.jpg)

## Play it on your computer

You need [Node.js](https://nodejs.org).

    npm install
    npm start

Then open http://localhost:8123.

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

## Checks

    npm test                       # every heist can be won in time, and not with fewer echoes
    npx playwright install chromium
    npm start                      # leave running, then in a second window:
    npm run test:browser           # plays all twenty heists in a real browser (several minutes)

    npm run test:players           # the live player counter, with real browsers

## Live player count

Each open game sends a random id once a minute to a Netlify function, which counts the ids it
heard from in this minute and the last. It stores no names or addresses, and the id changes
each time the game is opened. The counter works only when Netlify deploys this repository;
dropping the `www` folder alone uploads the game without it, and the counter stays hidden.

## Add a heist

1. Add it to `www/js/levels.js`; the legend is at the top of the file.
2. Add a winning solution to `tests/solutions.js` under the same `id`.
3. Run `npm test`. It checks the clock against the difficulty and proves the echo target.

Never change a level's `id`: players' saved progress is stored under it.

## Lettering

Shrikhand and Albert Sans, both under the SIL Open Font License 1.1. The licences are in `www/fonts/`.
