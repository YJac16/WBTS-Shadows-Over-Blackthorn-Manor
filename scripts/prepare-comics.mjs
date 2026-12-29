/**
 * Slice and compress approved comic strips for web playback.
 *
 * Source of truth: assets/comics/source/*.jpg (1080 px wide, lettering baked in).
 * Output: public/comics/cs-XX/ with neutral names, WebP slices, and a small meta.json.
 *
 * Re-run after swapping source art:
 *   node scripts/prepare-comics.mjs
 */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const sourceDir = path.join(root, 'assets/comics/source');
const layoutDir = path.join(root, 'assets/comics/layouts');
const renderDir = path.join(root, 'assets/comics/render');
const outDir = path.join(root, 'public/comics');

const MAX_SLICE_HEIGHT = 2048;
const WEBP_QUALITY = 78;

const COMICS = [
    { id: 'cs-01', source: '01-Opening-scroll.jpg', layout: '01-Opening.json', render: '01-Opening-render.json' },
    { id: 'cs-02', source: '02-Eleanor-What-She-Poured-scroll.jpg', layout: '02-Eleanor-What-She-Poured.json', render: '02-Eleanor-What-She-Poured-render.json' },
    { id: 'cs-03', source: '03-Victor-One-More-Day-scroll.jpg', layout: '03-Victor-One-More-Day.json', render: '03-Victor-One-More-Day-render.json' },
    { id: 'cs-04', source: '04-Thomas-Not-a-Fall-scroll.jpg', layout: '04-Thomas-Not-a-Fall.json', render: '04-Thomas-Not-a-Fall-render.json' },
    { id: 'cs-05', source: '05-Whitlock-A-Trained-Hand-scroll.jpg', layout: '05-Whitlock-A-Trained-Hand.json', render: '05-Whitlock-A-Trained-Hand-render.json' },
    { id: 'cs-06', source: '06-Lydia-No-Place-Left-scroll.jpg', layout: '06-Lydia-No-Place-Left.json', render: '06-Lydia-No-Place-Left-render.json' },
    { id: 'cs-07', source: '07-Partial-Incomplete-Justice-scroll.jpg', layout: '07-Partial-Incomplete-Justice.json', render: '07-Partial-Incomplete-Justice-render.json' },
    { id: 'cs-08', source: '08-Wrong-Accusation-scroll.jpg', layout: '08-Wrong-Accusation.json', render: '08-Wrong-Accusation-render.json' },
    { id: 'cs-09', source: '09-No-Autopsy-scroll.jpg', layout: '09-No-Autopsy.json', render: '09-No-Autopsy-render.json' },
    { id: 'cs-10', source: '10-Inconsistent-Evidence-scroll.jpg', layout: '10-Inconsistent-Evidence.json', render: '10-Inconsistent-Evidence-render.json' },
    { id: 'cs-11', source: '11-Time-Runs-Out-scroll.jpg', layout: '11-Time-Runs-Out.json', render: '11-Time-Runs-Out-render.json' }
];

function readJson(filePath) {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function probeSize(imagePath) {
    const result = spawnSync('ffprobe', [
        '-v', 'error',
        '-select_streams', 'v:0',
        '-show_entries', 'stream=width,height',
        '-of', 'csv=p=0',
        imagePath
    ], { encoding: 'utf8' });
    if (result.status !== 0) {
        throw new Error(`ffprobe failed for ${imagePath}: ${result.stderr}`);
    }
    const [width, height] = result.stdout.trim().split(',').map(Number);
    return { width, height };
}

function transcriptFromLayout(layout) {
    const lines = [];
    for (const panel of layout.panels || []) {
        for (const item of panel.items || []) {
            const text = typeof item.text === 'string' ? item.text.trim() : '';
            if (text) lines.push(text);
        }
    }
    return lines;
}

function collectCutPoints(height, render) {
    const cuts = new Set([0, height]);
    for (const cut of render?.section_cuts || []) {
        if (Number.isInteger(cut) && cut > 0 && cut < height) {
            cuts.add(cut);
        }
    }
    if (render?.panels) {
        for (const box of Object.values(render.panels)) {
            if (!Array.isArray(box) || box.length < 4) continue;
            const panelBottom = box[1] + box[3];
            const gapAfter = box[4] || 0;
            const afterGap = panelBottom + gapAfter;
            if (afterGap > 0 && afterGap < height) cuts.add(afterGap);
            if (panelBottom > 0 && panelBottom < height) cuts.add(panelBottom);
        }
    }
    return Array.from(cuts).sort((a, b) => a - b);
}

function planSlices(height, cutPoints) {
    const slices = [];
    let start = 0;
    while (start < height) {
        const limit = Math.min(height, start + MAX_SLICE_HEIGHT);
        let end = limit;
        if (limit < height) {
            const candidates = cutPoints.filter((cut) => cut > start + 400 && cut <= limit);
            if (candidates.length) {
                end = candidates[candidates.length - 1];
            }
        } else {
            end = height;
        }
        if (end <= start) {
            end = Math.min(height, start + MAX_SLICE_HEIGHT);
        }
        slices.push({ y: start, height: end - start });
        start = end;
    }
    return slices;
}

function encodeSlice(sourcePath, destPath, y, sliceHeight) {
    const result = spawnSync('ffmpeg', [
        '-y',
        '-i', sourcePath,
        '-vf', `crop=iw:${sliceHeight}:0:${y}`,
        '-c:v', 'libwebp',
        '-preset', 'drawing',
        '-quality', String(WEBP_QUALITY),
        destPath
    ], { encoding: 'utf8' });
    if (result.status !== 0) {
        throw new Error(`ffmpeg failed for ${destPath}: ${result.stderr}`);
    }
}

function prepareComic(comic) {
    const sourcePath = path.join(sourceDir, comic.source);
    const layoutPath = path.join(layoutDir, comic.layout);
    const renderPath = path.join(renderDir, comic.render);
    if (!fs.existsSync(sourcePath)) {
        throw new Error(`Missing source strip: ${sourcePath}`);
    }

    const { width, height } = probeSize(sourcePath);
    const layout = fs.existsSync(layoutPath) ? readJson(layoutPath) : { panels: [] };
    const render = fs.existsSync(renderPath) ? readJson(renderPath) : null;
    const cutPoints = collectCutPoints(height, render);
    const slices = planSlices(height, cutPoints);

    const comicOut = path.join(outDir, comic.id);
    fs.rmSync(comicOut, { recursive: true, force: true });
    fs.mkdirSync(comicOut, { recursive: true });

    const sliceMeta = slices.map((slice, index) => {
        const file = `${String(index + 1).padStart(2, '0')}.webp`;
        encodeSlice(sourcePath, path.join(comicOut, file), slice.y, slice.height);
        return {
            file,
            width,
            height: slice.height
        };
    });

    const meta = {
        id: comic.id,
        width,
        height,
        slices: sliceMeta,
        lines: transcriptFromLayout(layout)
    };
    fs.writeFileSync(path.join(comicOut, 'meta.json'), JSON.stringify(meta));
    const bytes = sliceMeta.reduce((sum, slice) => sum + fs.statSync(path.join(comicOut, slice.file)).size, 0);
    console.log(`${comic.id}: ${width}x${height}, ${sliceMeta.length} slices, ${(bytes / 1024).toFixed(0)} KB`);
}

fs.mkdirSync(outDir, { recursive: true });
for (const comic of COMICS) {
    prepareComic(comic);
}
console.log('Prepared comic slices.');
