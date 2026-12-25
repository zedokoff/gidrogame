import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { Script } from 'node:vm';
import { fileURLToPath } from 'node:url';
import { strict as assert } from 'node:assert';

const game = new URL('../game/', import.meta.url);
const dir = new URL('../release/', import.meta.url);
const read = name => readFileSync(new URL(name, game), 'utf8');
const assets = {};
for (const name of ['cover', 'units', 'walls', 'arsenal', 'panoramas']) {
  const b = readFileSync(new URL(name + '.png', game));
  assert.equal(b.toString('hex', 0, 8), '89504e470d0a1a0a', name);
  const w = name !== 'cover' ? [1254, 1254] : [1672, 941];
  assert.deepEqual([b.readUInt32BE(16), b.readUInt32BE(20)], w, name);
  assets[name] = 'data:image/png;base64,' + b.toString('base64');
}
for (const name of ['shot', 'boom', 'hit', 'zap', 'get']) {
  const b = readFileSync(new URL(name + '.wav', game));
  assert.equal(b.toString('ascii', 0, 4), 'RIFF');
  assert.equal(b.toString('ascii', 8, 12), 'WAVE');
  assert.equal(b.readUInt32LE(4) + 8, b.length);
  assets[name] = 'data:audio/wav;base64,' + b.toString('base64');
}

const track = readFileSync(new URL('drive.mp3', game));
assert(track.length > 10000 && (track.toString('ascii', 0, 3) === 'ID3' || track[0] === 255));
assets.drive = 'data:audio/mpeg;base64,' + track.toString('base64');
// Keep the HTML portable across file://, HTTPS and subdirectory hosting.
let html = read('index.html').replace('<link rel="preload" href="cover.png" as="image">', '');
const css = read('style.css').replace('url(cover.png)', () => 'url(' + assets.cover + ')');
delete assets.cover;
html = html.replace('<link rel="stylesheet" href="style.css">', () => '<style>' + css + '</style>');
html = html.replace(/<script src="([\w.-]+\.js)"><\/script>/g, (_, file) => {
  let js = read(file)
    .replace("pic.src=name+'.png'", 'pic.src=EMBEDDED[name]')
    .replace("fetch(k+'.wav')", 'fetch(EMBEDDED[k])')
    .replace("new Audio('drive.mp3')","new Audio(EMBEDDED.drive)");
  assert(!/<\/script/i.test(js), 'Unexpected script terminator');
  new Script(js, { filename: file });
  return '<script>' + js + '</script>';
});
html = html.replace('</head>', () => '<script>const EMBEDDED=' + JSON.stringify(assets) + ';</script></head>');
assert(!/<(?:link|script|img)\b[^>]*\b(?:src|href)=|url\(cover\.png\)|fetch\(k\+|pic.src=name/.test(html));
assert.equal((html.match(/data:image\/png;base64,/g) || []).length, 5);
assert.equal((html.match(/data:audio\/wav;base64,/g) || []).length, 5);
assert.equal((html.match(/data:audio\/mpeg;base64,/g) || []).length, 1);
assert(html.includes('new Audio(EMBEDDED.drive)'));
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
assert.equal(scripts.length, 4);
new Script(scripts.map(m => m[1]).join('\n'));
mkdirSync(dir, { recursive: true });
const out = new URL('COREBREAK-Overdrive.html', dir);
writeFileSync(out, html);
console.log('Готово — ' + fileURLToPath(out));

