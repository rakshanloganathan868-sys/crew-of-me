/* Sound effects and a walking-bass loop, synthesised so nothing has to download. */
(function (EH) {
  let ctx = null, sfxBus, musicBus, timer = null, nextAt = 0, beat = 0;
  const on = { sfx: true, music: true };

  function unlock() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      const out = ctx.createDynamicsCompressor(); out.connect(ctx.destination);
      sfxBus = ctx.createGain(); sfxBus.gain.value = 0.5; sfxBus.connect(out);
      musicBus = ctx.createGain(); musicBus.gain.value = 0.22; musicBus.connect(out);
    }
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
    if (on.music) startMusic();
  }

  function tone(bus, freq, at, len, { type = 'sine', vol = 0.5, to = freq } = {}) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, at); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), at + len);
    g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(vol, at + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    o.connect(g).connect(bus); o.start(at); o.stop(at + len + 0.02);
  }

  let noiseBuf;
  function noise(bus, at, len, freq, vol, q = 1) {
    if (!noiseBuf) {
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuf; s.loop = true; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    g.gain.setValueAtTime(vol, at); g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    s.connect(f).connect(g).connect(bus); s.start(at); s.stop(at + len + 0.02);
  }

  const SFX = {
    step: t => noise(sfxBus, t, 0.05, 500, 0.1),
    plate: t => { tone(sfxBus, 190, t, 0.09, { type: 'square', vol: 0.16 }); tone(sfxBus, 380, t + 0.05, 0.1, { type: 'triangle', vol: 0.3 }); },
    unplate: t => tone(sfxBus, 300, t, 0.1, { type: 'triangle', vol: 0.22, to: 170 }),
    lever: t => { noise(sfxBus, t, 0.08, 1800, 0.4); tone(sfxBus, 240, t + 0.06, 0.2, { type: 'triangle', vol: 0.4, to: 480 }); },
    open: t => { noise(sfxBus, t, 0.25, 700, 0.3, 2); tone(sfxBus, 110, t, 0.22, { type: 'sawtooth', vol: 0.1, to: 190 }); },
    close: t => { noise(sfxBus, t, 0.14, 300, 0.45, 2); tone(sfxBus, 120, t, 0.15, { type: 'triangle', vol: 0.35, to: 60 }); },
    loot: t => [659, 880, 1109, 1319].forEach((f, i) => tone(sfxBus, f, t + i * 0.06, 0.22, { type: 'triangle', vol: 0.3 })),
    gem: t => [1319, 1760, 2093].forEach((f, i) => tone(sfxBus, f, t + i * 0.05, 0.25, { vol: 0.22 })),
    caught: t => [330, 311, 294, 220].forEach((f, i) => tone(sfxBus, f, t + i * 0.13, 0.2, { type: 'sawtooth', vol: 0.16 })),
    spikes: t => { noise(sfxBus, t, 0.12, 4200, 0.5, 3); tone(sfxBus, 700, t, 0.25, { type: 'sawtooth', vol: 0.12, to: 140 }); },
    laser: t => { tone(sfxBus, 1500, t, 0.3, { type: 'sawtooth', vol: 0.14, to: 90 }); noise(sfxBus, t, 0.25, 3000, 0.3); },
    crack: t => { noise(sfxBus, t, 0.09, 900, 0.5, 2); noise(sfxBus, t + 0.12, 0.07, 1300, 0.4, 2); },
    collapse: t => noise(sfxBus, t, 0.35, 260, 0.7),
    fall: t => tone(sfxBus, 800, t, 0.55, { vol: 0.25, to: 90 }),
    unlock: t => [523, 659, 784, 1047].forEach((f, i) => tone(sfxBus, f, t + 0.75 + i * 0.08, 0.3, { type: 'triangle', vol: 0.28 })),
    rewind: t => { tone(sfxBus, 900, t, 0.5, { type: 'sawtooth', vol: 0.07, to: 120 }); noise(sfxBus, t, 0.5, 2400, 0.12); },
    tick: t => tone(sfxBus, 1250, t, 0.04, { type: 'square', vol: 0.1 }),
    tap: t => tone(sfxBus, 520, t, 0.06, { type: 'triangle', vol: 0.25 }),
    win: t => [440, 554, 659, 880, 659, 880].forEach((f, i) => tone(sfxBus, f, t + i * 0.11, i > 4 ? 0.6 : 0.18, { type: 'triangle', vol: 0.32 }))
  };

  function play(name) {
    if (!ctx || !on.sfx || ctx.state !== 'running') return;
    SFX[name]?.(ctx.currentTime + 0.001);
  }

  // Sixteen swung beats in A minor.
  const BASS = [110, 131, 147, 156, 165, 147, 131, 104, 110, 98, 87, 98, 110, 131, 156, 165];
  const STAB = { 3: [523, 659], 6: [494, 622], 11: [440, 587], 14: [415, 622] };
  function schedule() {
    if (!ctx || ctx.state !== 'running') return;
    if (nextAt < ctx.currentTime) nextAt = ctx.currentTime + 0.05;
    const B = 60 / 112;
    while (nextAt < ctx.currentTime + 0.35) {
      const i = beat % 16;
      tone(musicBus, BASS[i], nextAt, B * 0.85, { type: 'triangle', vol: 0.8 });
      noise(musicBus, nextAt, 0.05, 7000, i % 2 ? 0.35 : 0.12);
      noise(musicBus, nextAt + B * 0.66, 0.03, 8000, 0.12);
      (STAB[i] || []).forEach(f => tone(musicBus, f, nextAt + B * 0.66, 0.16, { type: 'triangle', vol: 0.18 }));
      nextAt += B; beat++;
    }
  }
  function startMusic() { if (!timer) timer = setInterval(schedule, 100); }
  function stopMusic() { clearInterval(timer); timer = null; }

  EH.audio = {
    unlock, play, on,
    set(kind, value) { on[kind] = value; if (kind === 'music') value && ctx ? startMusic() : stopMusic(); },
    suspend() { stopMusic(); ctx?.suspend().catch(() => {}); },
    resume() { if (ctx) unlock(); }
  };
})(window.EH = window.EH || {});
