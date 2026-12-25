import { readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';

// Only instrument a temporary copy. Chrome loads all game assets from the HTML itself.
function verifyGame() {
  const check = (v, msg) => { if (!v) throw new Error(msg); };
  const report = result => {
    document.documentElement.replaceChildren();
    document.documentElement.textContent = 'COREBREAK_TEST_' + result;
  };
  let attempts = 0;
  function verify() {
    try {
      if (!ready && attempts++ < 250) return setTimeout(verify, 20);
      check(ready && view === 'title', 'loading');
      check(sprites.length === 17 && weapons.length === 6 && tiles.length === 16, 'textures');
      document.querySelector('#actions .primary').click();
      check(s && s.id === 0 && view === 'run', 'start');
      const press = code => window.dispatchEvent(new KeyboardEvent('keydown', { code }));
      press('KeyF');
      s.step(1 / 90, input());
      check(s.shots === 1 && s.ammo[1] === 18, 'first shot');
      press('Space');
      check(s.dash > 0, 'dash');
      press('KeyM');
      check(showMap, 'map');
      press('KeyP');
      check(view === 'paused', 'pause');
      for (let id = 0; id < 10; id++) {
        start(id);
        paint(s, true);
        const row = ctx.getImageData(0, 144, cv.width, 1).data;
        check(new Set(new Uint32Array(row.buffer)).size > 5, 'canvas ' + id);
      }
      home();
      document.querySelector('#actions > button:nth-child(2)').click();
      document.querySelector('#dialog .primary').click();
      check(s.arena && s.maxGun === 5 && s.wave === 1, 'arena');
      pause();
      report('OK');
    } catch (e) { report('ERROR ' + e.message); }
  }
  verify();
}

const html = readFileSync(new URL('../release/COREBREAK-Overdrive.html', import.meta.url), 'utf8');
const scratch = mkdtempSync(join(tmpdir(), 'corebreak-'));
try {
  const probe = join(scratch, 'play.html');
  writeFileSync(probe, html.replace('</body>', () => '<script>(' + verifyGame.toString() + ')()</script></body>'));
  const run = spawnSync(process.env.CHROME_BIN || 'google-chrome', [
    '--headless', '--no-first-run', '--disable-background-networking',
    '--user-data-dir=' + join(scratch, 'profile'), '--window-size=1280,720',
    '--virtual-time-budget=7000', '--dump-dom', pathToFileURL(probe).href
  ], { encoding: 'utf8', timeout: 60000, maxBuffer: 24 * 1024 * 1024 });
  if (run.error) throw run.error;
  assert.equal(run.status, 0, run.stderr.slice(-500));
  if (!run.stdout.includes('COREBREAK_TEST_OK')) {
    const message = run.stdout.match(/COREBREAK_TEST_ERROR [^<]{1,250}/);
    throw new Error(message?.[0] || 'Игра не запустилась в Chrome. ' + run.stderr.slice(-500));
  }
  console.log('Chrome — запуск, выстрел, рывок, карта, пауза, отрисовка всех секторов и арена проверены.');
} finally {
  rmSync(scratch, { recursive: true, force: true, maxRetries: 3 });
}
