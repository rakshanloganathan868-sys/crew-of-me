/* Renders www/icon.png from the game's own artwork. Run: node tools/icon.js */
const { chromium } = require('playwright'), path = require('path');
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 512, height: 512 } });
  await p.setContent('<body style="margin:0"><canvas width=512 height=512 style="display:block">');
  await p.evaluate(() => { window.EH = {}; });
  await p.addScriptTag({ path: path.join(__dirname, '../www/js/art.js') });
  await p.evaluate(() => {
    const c = document.querySelector('canvas').getContext('2d'), { thief, C } = EH.art;
    c.fillStyle = '#df4128'; c.fillRect(0, 0, 512, 512);
    c.fillStyle = C.gold; c.beginPath(); c.arc(256, 270, 215, 0, 7); c.fill();
    c.fillStyle = C.cream; c.beginPath(); c.arc(256, 270, 188, 0, 7); c.fill();
    c.scale(512, 512);
    thief(c, 0.24, 0.72, { echo: true, scale: 0.72, look: [1, 0.2] });
    thief(c, 0.76, 0.72, { echo: true, scale: 0.72, look: [-1, 0.2] });
    thief(c, 0.5, 0.82, { scale: 1.05, look: [0.3, 0.2] });
  });
  await p.screenshot({ path: path.join(__dirname, '../www/icon.png') });
  await b.close();
})();
