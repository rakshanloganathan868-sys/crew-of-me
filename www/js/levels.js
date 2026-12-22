/* Level data.
 *
 * Map legend
 *   #  wall            .  floor
 *   S  start           E  exit (the getaway door)
 *   $  loot            *  bonus diamond
 *   a b c  pressure plates: door A/B/C is open while EVERY plate of that letter is held
 *   x y    levers: door X/Y stays open for the rest of the run once touched
 *   1 2 3  spikes that rise and fall; the number sets which third of the beat they rise on
 *   ~      cracked floor: gives way shortly after the first person steps on it
 *
 * Lasers: `from`/`to` tiles of one straight beam. `off: 'a'` = off while every plate of
 * that letter is held; otherwise the beam blinks, starting on third `phase` of the beat.
 *
 * Guards: `path` is a list of [col,row] tiles. One tile = a guard who stands still
 * and looks towards `face`. Several tiles = a patrol (back and forth, or a loop).
 *
 * `par`   fewest echoes that can finish the level (proved by tests/verify.js)
 * `slots` echoes the player may keep
 * `time`  seconds on the clock. tests/verify.js checks it against a real winning run:
 *         easy levels leave about twice the time needed, expert ones about a third extra.
 * `id`    never change it: saved progress is stored under it
 */
(function (root) {
  const LEVELS = [
    {
      id: 'inside-job', name: 'Inside Job', tier: 'easy', time: 14, par: 1, slots: 2,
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
      id: 'chain-gang', name: 'Chain Gang', tier: 'easy', time: 16, par: 2, slots: 3,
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
      id: 'fall-guy', name: 'Fall Guy', tier: 'easy', time: 21, par: 1, slots: 2,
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
      id: 'pincushion', name: 'Pincushion', tier: 'easy', time: 22, par: 1, slots: 2,
      map: [
        '#########',
        '#...$..*#',
        '#.......#',
        '####A####',
        '#.......#',
        '#1111111#',
        '#.......#',
        '#2222222#',
        '#.......#',
        '#a......#',
        '#.S...E.#',
        '#########'
      ],
      guards: [],
      hints: [
        { text: "Spikes rattle before they rise. Wait, then go.", until: 'loot' },
        { text: "Same way back. Watch the beat.", until: 'win' }
      ]
    },
    {
      id: 'tripwire', name: 'Tripwire', tier: 'medium', time: 13, par: 1, slots: 2,
      map: [
        '#########',
        '#*..$...#',
        '#.......#',
        '#.......#',
        '#.......#',
        '###.#.###',
        '#.......#',
        '#.......#',
        '#.......#',
        '#a......#',
        '#.S...E.#',
        '#########'
      ],
      guards: [],
      lasers: [{ from: [1, 3], to: [7, 3], off: 'a' }, { from: [1, 7], to: [7, 7] }],
      hints: [
        { text: "A red laser is off while the red plate is held. The orange laser just blinks.", until: 'echo' }
      ]
    },
    {
      id: 'the-long-way-round', name: 'The Long Way Round', tier: 'medium', time: 20, par: 1, slots: 2,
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
      id: 'one-way-ticket', name: 'One-Way Ticket', tier: 'medium', time: 21, par: 1, slots: 2,
      map: [
        '#########',
        '#...$..*#',
        '#.......#',
        '####X####',
        '#.......#',
        '#.S...E.#',
        '#######~#',
        '#.3.2...#',
        '#.#######',
        '#..1.2.x#',
        '#########'
      ],
      guards: [],
      hints: [
        { text: "Cracked floor breaks after one crossing. Whoever pulls that lever is not coming back.", until: 'lever' },
        { text: "Good thing you are replaceable.", until: 'echo' }
      ]
    },
    {
      id: 'hand-off', name: 'Hand-Off', tier: 'medium', time: 14, par: 1, slots: 2,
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
      id: 'thin-ice', name: 'Thin Ice', tier: 'medium', time: 18, par: 1, slots: 2,
      map: [
        '#########',
        '#*..$..a#',
        '#.......#',
        '#.#####A#',
        '#~#####.#',
        '#.#####.#',
        '#.......#',
        '#.2.1.2.#',
        '#.......#',
        '#.S...E.#',
        '#########'
      ],
      guards: [],
      hints: [
        { text: "The floor holds one trip in. Someone inside has to open the way out.", until: 'echo' }
      ]
    },
    {
      id: 'red-handed', name: 'Red-Handed', tier: 'medium', time: 15, par: 1, slots: 2,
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
      id: 'night-shift', name: 'Night Shift', tier: 'medium', time: 20, par: 1, slots: 2,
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
      id: 'hot-foot', name: 'Hot Foot', tier: 'hard', time: 17, par: 1, slots: 2,
      map: [
        '#########',
        '#a..1...#',
        '#######.#',
        '#*2.3...#',
        '#.#######',
        '#..1..2.#',
        '#######.#',
        '#.S...E.#',
        '####A####',
        '#.......#',
        '#...$...#',
        '#########'
      ],
      guards: [],
      hints: [
        { text: "The plate is at the far end. Your echo has to survive the walk first.", until: 'echo' }
      ]
    },
    {
      id: 'overtime', name: 'Overtime', tier: 'hard', time: 16, par: 2, slots: 3,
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
      id: 'blackout', name: 'Blackout', tier: 'hard', time: 16, par: 2, slots: 3,
      map: [
        '#########',
        '#...$..*#',
        '#.......#',
        '#.......#',
        '#.......#',
        '#a##.##a#',
        '#.##.##.#',
        '#1##2##3#',
        '#.......#',
        '#.......#',
        '#.S...E.#',
        '#########'
      ],
      guards: [],
      lasers: [{ from: [1, 3], to: [7, 3], off: 'a' }, { from: [1, 2], to: [7, 2], phase: 1 }],
      hints: [
        { text: "Both red plates have to be held to cut the red laser.", until: 'echo' }
      ]
    },
    {
      id: 'two-man-job', name: 'Two-Man Job', tier: 'hard', time: 24, par: 2, slots: 3,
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
      id: 'spotlight', name: 'Spotlight', tier: 'hard', time: 16, par: 2, slots: 3,
      map: [
        '#########',
        '#*..$...#',
        '#.......#',
        '####B####',
        '#.......#',
        '#.#.#.#.#',
        '#.b.....#',
        '####A####',
        '#.1.1.1.#',
        '#.......#',
        '#a......#',
        '#.S...E.#',
        '#########'
      ],
      guards: [{ path: [[1, 4], [7, 4]], range: 3 }],
      hints: [
        { text: "The pillars hide you. The guard looks around at each end of the beat.", until: 'echo' }
      ]
    },
    {
      id: 'house-of-cards', name: 'House of Cards', tier: 'hard', time: 12, par: 2, slots: 3,
      map: [
        '#########',
        '#a..$..*#',
        '#.......#',
        '#.###A###',
        '#~###.###',
        '#.......#',
        '#1213121#',
        '#.......#',
        '#a..#...#',
        '#.S...E.#',
        '#########'
      ],
      guards: [],
      hints: [
        { text: "One red plate out here, one past the cracks. The door needs both.", until: 'echo' }
      ]
    },
    {
      id: 'nowhere-to-hide', name: 'Nowhere to Hide', tier: 'expert', time: 17, par: 3, slots: 4,
      map: [
        '#########',
        '#*..$...#',
        '#.......#',
        '####.####',
        '####.####',
        '#.......#',
        '#b......#',
        '####.####',
        '####.####',
        '#.......#',
        '#a......#',
        '#.S...E.#',
        '#########'
      ],
      guards: [{ path: [[4, 2]], face: 'down', range: 3.6 }],
      lasers: [{ from: [4, 4], to: [4, 4], off: 'b' }, { from: [4, 8], to: [4, 8], off: 'a' }],
      hints: [
        { text: "Two lasers and a guard who never blinks. Someone has to take the fall.", until: 'echo' }
      ]
    },
    {
      id: 'the-big-one', name: 'The Big One', tier: 'expert', time: 25, par: 3, slots: 4,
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
    },
    {
      id: 'the-crown-job', name: 'The Crown Job', tier: 'expert', time: 26, par: 3, slots: 4,
      map: [
        '#########',
        '#*..$...#',
        '#.......#',
        '####B####',
        '#.......#',
        '#b......#',
        '####.####',
        '####.####',
        '####X####',
        '#.......#',
        '#3322311#',
        '#.......#',
        '#.S...E.#',
        '#######~#',
        '#..2.1..#',
        '#x#######',
        '#########'
      ],
      guards: [{ path: [[4, 5]], face: 'down', range: 3.4 }],
      lasers: [{ from: [1, 2], to: [7, 2] }],
      hints: [
        { text: "The last job. One will not return, one gets caught, one holds the door.", until: 'echo' }
      ]
    }
  ];

  root.EH = root.EH || {};
  root.EH.LEVELS = LEVELS;
  if (typeof module !== 'undefined') module.exports = LEVELS;
})(typeof window !== 'undefined' ? window : globalThis);
