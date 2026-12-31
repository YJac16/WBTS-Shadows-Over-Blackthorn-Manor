import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { resolveStripImages } from '../game/comics.js';

const manifest = JSON.parse(fs.readFileSync(new URL('../public/comics/landscape-comics.json', import.meta.url), 'utf8'));
const meta = (id) => JSON.parse(fs.readFileSync(new URL(`../public/comics/${id}/meta.json`, import.meta.url), 'utf8'));

test('manifest covers cs-01..cs-11 and every panel file exists', () => {
    for (let n = 1; n <= 11; n += 1) {
        const id = `cs-${String(n).padStart(2, '0')}`;
        assert.ok(Array.isArray(manifest[id]) && manifest[id].length > 0, `${id} has panels`);
        manifest[id].forEach((p) => {
            assert.ok(fs.existsSync(new URL(`../public/${p}`, import.meta.url)), `${p} exists`);
        });
    }
});

test('manifest entry wins; no entry falls back to the old slices', () => {
    const withManifest = resolveStripImages(meta('cs-01'), 'cs-01', manifest);
    assert.deepEqual(withManifest.map((i) => i.path), manifest['cs-01']);
    assert.ok(withManifest.every((i) => i.width === 1920 && i.height === 1080));

    const fallback = resolveStripImages(meta('cs-01'), 'cs-01', {});
    assert.equal(fallback.length, meta('cs-01').slices.length);
    assert.ok(fallback[0].path.startsWith('comics/cs-01/'));
});
