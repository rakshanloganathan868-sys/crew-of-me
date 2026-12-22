/* The "playing now" counter on the title screen. The server side is
 * netlify/functions/players.mjs. Where that is missing, the counter stays hidden:
 * it never shows a number it did not get from the server. */
(function () {
  const BEAT_MS = 50000, URL = '/api/players';
  const pill = document.getElementById('players'), text = document.getElementById('playersText');
  // Runs only on the real site: a preview or a file opened from disk has no server to ask.
  if (!/^https?:$/.test(location.protocol) || /(^|\.)(claude\.ai|claudeusercontent\.com)$/.test(location.hostname)) return;

  const id = Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join('');
  let timer = null, misses = 0;

  function showCount(n) {
    pill.hidden = !(n > 0);
    if (n > 0) text.textContent = `${n.toLocaleString('en')} playing now`;
  }

  async function beat() {
    clearTimeout(timer);
    if (document.hidden) return;
    try {
      const r = await fetch(URL, { method: 'POST', body: JSON.stringify({ id }) });
      if (!r.ok) throw new Error(r.status);
      showCount((await r.json()).players);
      misses = 0;
    } catch {
      showCount(0);
      if (++misses >= 3) return;      // no server here, or it is down: stop asking
    }
    if (!document.hidden) timer = setTimeout(beat, BEAT_MS);
  }

  function leave() {
    clearTimeout(timer);
    if (misses < 3) navigator.sendBeacon?.(URL, JSON.stringify({ id, leaving: true }));
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) leave(); else if (misses < 3) beat(); });
  addEventListener('pagehide', leave);
  beat();
})();
