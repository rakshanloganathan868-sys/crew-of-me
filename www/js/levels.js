/* Level data.
 *
 * Map legend
 *   #  wall            .  floor
 *   S  start           E  exit (the getaway door)
 *   $  loot            *  bonus diamond
 *   a b c  pressure plates: door A/B/C is open while EVERY plate of that letter is held
 *   x y    levers: door X/Y stays open for the rest of the run once touched
 *
 * Guards: `path` is a list of [col,row] tiles. One tile = a guard who stands still
 * and looks towards `face`. Several tiles = a patrol (back and forth, or a loop).
 *
 * `par`   fewest echoes that can finish the level (proved by tests/verify.js)
 * `slots` echoes the player may keep
 */
(function (root) {
  const LEVELS = [
    {
      name: 'Inside Job', par: 1, slots: 2,
      map: [
        '#########',
        '#...$..*#',
        '#.......#',
        '#.......#',
        '####A####',
        '#.......#',
        '#.......#',
        '#.a.....#',
        '#.......#',
        '#.S...E.#',
        '#########'
      ],
      guards: [],
      hints: [
        { text: 'Drag anywhere to move. Step on the red plate.', until: 'plate' },
        { text: 'The door only stays open while someone stands here. Tap Stop here.', until: 'echo' },
        { text: 'That echo is your last run. It holds the door, so grab the gold!', until: 'loot' },
        { text: 'Now get to the exit.', until: 'win' }
      ]
    },
    {
      name: 'Chain Gang', par: 2, slots: 3,
      map: [
        '#########',
        '#...$..*#',
        '#.......#',
        '####B####',
        '#.......#',
        '#.......#',
        '#b......#',
        '####A####',
        '#.......#',
        '#......a#',
        '#.S...E.#',
        '#########'
      ],
      guards: [],
      hints: [
        { text: 'Two doors, two plates. Build your crew one run at a time.', until: 'echo' },
        { text: 'Your next run can walk through doors your echo holds open.', until: 'echo' }
      ]
    },
    {
      name: 'The Long Way Round', par: 1, slots: 2,
      map: [
        '#########',
        '#...$...#',
        '####X####',
        '#.S...E.#',
        '#.#######',
        '#......*#',
        '#######.#',
        '#.......#',
        '#.#######',
        '#.......#',
        '#######.#',
        '#.......#',
        '#.#######',
        '#.......#',
        '#######.#',
        '#x......#',
        '#########'
      ],
      guards: [],
      hints: [
        { text: 'Levers stay on once pulled. This one is a long walk away.', until: 'lever' },
        { text: 'No time to run back. Let an echo do the walking.', until: 'echo' }
      ]
    },
    {
      name: 'Fall Guy', par: 1, slots: 2,
      map: [
        '#########',
        '#...$..*#',
        '#.......#',
        '#.......#',
        '####.####',
        '####.####',
        '####.####',
        '####.####',
        '#.......#',
        '#.......#',
        '#.S...E.#',
        '#########'
      ],
      guards: [{ path: [[4, 3]], face: 'down', range: 6.4 }],
      hints: [
        { text: 'There is no sneaking past this guard. Get caught on purpose.', until: 'echo' },
        { text: 'A guard who catches an echo is busy until the run ends. Go!', until: 'loot' }
      ]
    },
    {
      name: 'Hand-Off', par: 1, slots: 2,
      map: [
        '#########',
        '#..#..E.#',
        '#b.#....#',
        '#..#.$..#',
        '#..###B##',
        '#..#....#',
        '#..#*...#',
        '#..###A##',
        '#a.#....#',
        '#..#....#',
        '#..#....#',
        '#.......#',
        '#...S...#',
        '#########'
      ],
      guards: [],
      hints: [
        { text: 'One echo can do two jobs. Wait on red, then move to blue.', until: 'echo' }
      ]
    },
    {
      name: 'Night Shift', par: 1, slots: 2,
      map: [
        '#########',
        '#*..$...#',
        '#.......#',
        '####A####',
        '#.......#',
        '#.#.#.#.#',
        '#.......#',
        '#.#.#.#.#',
        '#.......#',
        '#######.#',
        '#a......#',
        '#.S...E.#',
        '#########'
      ],
      guards: [
        { path: [[1, 4], [7, 4]], range: 3.2 },
        { path: [[7, 8], [1, 8]], range: 3.2 }
      ],
      hints: [
        { text: 'Guards walk the same route every run. Learn it, then slip behind.', until: 'loot' }
      ]
    },
    {
      name: 'Red-Handed', par: 1, slots: 2,
      map: [
        '#########',
        '#*..$...#',
        '#.......#',
        '####A####',
        '#.......#',
        '####.####',
        '##a.....#',
        '##.##.###',
        '#.......#',
        '#.......#',
        '#.S...E.#',
        '#########'
      ],
      guards: [{ path: [[7, 6]], face: 'left', range: 6.4 }],
      hints: [
        { text: 'It matters where you get caught.', until: 'echo' }
      ]
    },
    {
      name: 'Overtime', par: 2, slots: 3,
      map: [
        '#########',
        '#..#$..E#',
        '#c.#....#',
        '#..###C##',
        '#..#....#',
        '#..#*...#',
        '#..###B##',
        '#..#....#',
        '#..#b...#',
        '#..###A##',
        '#a.#....#',
        '#..#....#',
        '#.......#',
        '#...S...#',
        '#########'
      ],
      guards: [],
      hints: [
        { text: 'Three doors. You can do it with two echoes.', until: 'echo' }
      ]
    },
    {
      name: 'Two-Man Job', par: 2, slots: 3,
      map: [
        '#########',
        '#*..$...#',
        '#.......#',
        '#.##.##.#',
        '#.......#',
        '####A####',
        '#.......#',
        '#.#####.#',
        '#a#...#a#',
        '#.#.S.#.#',
        '#.#...#.#',
        '#....E..#',
        '#########'
      ],
      guards: [
        { path: [[1, 2], [7, 2], [7, 4], [1, 4]], loop: true, range: 3 }
      ],
      hints: [
        { text: 'Two red plates means both must be held.', until: 'echo' }
      ]
    },
    {
      name: 'The Big One', par: 3, slots: 4,
      map: [
        '#########',
        '#*..$...#',
        '#.......#',
        '####B####',
        '#.......#',
        '#b......#',
        '####.####',
        '####.####',
        '####A####',
        '#.......#',
        '####X####',
        '#.......#',
        '#a#####.#',
        '#.#x....#',
        '#.#####.#',
        '#.S...E.#',
        '#########'
      ],
      guards: [{ path: [[4, 5]], face: 'down', range: 5.4 }],
      hints: [
        { text: 'Everything you know, all at once. Four of you should do it.', until: 'echo' }
      ]
    }
  ];

  root.EH = root.EH || {};
  root.EH.LEVELS = LEVELS;
  if (typeof module !== 'undefined') module.exports = LEVELS;
})(typeof window !== 'undefined' ? window : globalThis);
