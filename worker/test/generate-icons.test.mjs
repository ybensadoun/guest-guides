// The icons the generator (engine/scripts/generate-site.py) gives a guide for the phone's home screen and the browser's
// tab: from the host's logo, else the house photo, else the first room photo, else Hello House Guide's mark on a paper
// square (engine/scripts/hello-house-icon-512.png, since 8 Dec 2026). The mark is only an icon, never the guide's logo:
// logo-head.png only when the host gave a logo. Runs the generator on made-up answers into a site folder of its own,
// removed after; pictures are flat colours made with Pillow. Needs python3 with Pillow.   node --test 'worker/test/*.test.mjs'
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = { placeName: 'Test house', town: 'Calafell', languages: ['en', 'es'], world: 'sea' };
const ICONS = [['favicon.png', 64], ['apple-touch-icon.png', 180], ['icons/icon-192.png', 192], ['icons/icon-512.png', 512]];
// Where the mark is, in parts of the icon's side: its dark half, its lit half, the paper in a corner.
const SPOTS = [[24 / 64, 30 / 64], [40 / 64, 40 / 64], [2 / 64, 2 / 64]];
const MARK = ['#14233A', '#F3B55B', '#EFEDE8'];
// The house photo is kept as a JPEG: its flat colour may move by a step or two.
const near = (a, b) => [1, 3, 5].every(i => Math.abs(parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16)) <= 3);
let n = 0;

// A flat picture of one colour ('RGB'), or a transparent one with a square of the colour in its middle ('RGBA', a logo).
const PIL = `import json, sys
from PIL import Image
for path, mode, col in json.loads(sys.argv[1]):
    rgb = tuple(int(col[i:i + 2], 16) for i in (1, 3, 5))
    im = Image.new(mode, (200, 150), rgb if mode == 'RGB' else (0, 0, 0, 0))
    if mode == 'RGBA': im.paste(rgb + (255,), (50, 25, 150, 125))
    im.save(path)`;
// The colours of every icon at the spots, read before the site folder goes.
const READ = `import json, sys
from PIL import Image
site, icons, spots = json.loads(sys.argv[1])
out = {}
for f, size in icons:
    im = Image.open(site + '/public/' + f).convert('RGB')
    assert im.size == (size, size), (f, im.size)
    out[f] = ['#%02X%02X%02X' % im.getpixel((int(x * size), int(y * size))) for x, y in spots]
print(json.dumps(out))`;

function generate(uploads = []) {
  const src = mkdtempSync(join(tmpdir(), 'gen-icons-')), slug = `zz-test-icons-${process.pid}-${++n}`, site = resolve(ROOT, 'sites', slug);
  try {
    mkdirSync(join(src, 'uploads')); mkdirSync(join(src, 'assets'));
    writeFileSync(join(src, 'host.json'), JSON.stringify({ answers: BASE }));
    writeFileSync(join(src, 'geocode.json'), '{}');
    if (uploads.length) {
      const p = spawnSync('python3', ['-c', PIL, JSON.stringify(uploads.map(u => [join(src, 'assets', u.id + '.png'), u.mode || 'RGB', u.colour]))], { encoding: 'utf8' });
      assert.equal(p.status, 0, p.stderr);
      for (const u of uploads) writeFileSync(join(src, 'uploads', u.id + '.json'), JSON.stringify({ kind: u.kind, assetId: u.id }));
    }
    const r = spawnSync('python3', ['engine/scripts/generate-site.py', src, '--slug', slug, '--lat', '41.2', '--lng', '1.5'], { cwd: ROOT, encoding: 'utf8', timeout: 60000 });
    assert.equal(r.status, 0, (r.stderr || '').slice(-600));
    const p = spawnSync('python3', ['-c', READ, JSON.stringify([site, ICONS, SPOTS])], { encoding: 'utf8' });
    assert.equal(p.status, 0, p.stderr);
    return { icons: JSON.parse(p.stdout), logo: existsSync(join(site, 'public/logo-head.png')), maskable: existsSync(join(site, 'public/icons/icon-maskable-512.png')) };
  } finally { rmSync(site, { recursive: true, force: true }); rmSync(src, { recursive: true, force: true }); }
}

test('generator icons: no logo and no photo, every icon is Hello House Guide\'s mark on its paper, and the guide has no logo', () => {
  const g = generate();
  for (const [f] of ICONS) assert.deepEqual(g.icons[f], MARK, f);
  assert.equal(g.logo, false, 'never a made-up logo');
  assert.ok(g.maskable);
});

test('generator icons: the house photo still wins over the mark', () => {
  const g = generate([{ id: 'c1', kind: 'cover', colour: '#2D7FB8' }]);
  for (const [f] of ICONS) assert.ok(g.icons[f].every(c => near(c, '#2D7FB8')), f + ': ' + g.icons[f]);
  assert.equal(g.logo, false);
});

test('generator icons: the host\'s logo wins, and only then the guide has a logo', () => {
  const g = generate([{ id: 'c1', kind: 'cover', colour: '#2D7FB8' }, { id: 'l1', kind: 'logo', mode: 'RGBA', colour: '#7A3E9D' }]);
  for (const [f] of ICONS) assert.equal(g.icons[f][1], '#7A3E9D', f);   // the logo's square, in the middle of the icon
  assert.equal(g.logo, true);
});
