/**
 * Landscape comic cutscene player.
 *
 * One continuous strip that scrolls left to right. Touch: native swipe with inertia.
 * Mouse: drag, wheel, arrow keys or the Prev/Next buttons. Optional auto-scroll
 * (Auto button); a tap on the strip pauses/resumes it. Skip always works.
 *
 * Art source, in order of preference:
 *   1. comics/landscape-comics.json (manifest): { "cs-01": ["comics/landscape/01-Opening/01.webp", ...] }
 *      ordered 1920x1080 panels, laid side by side. Used whenever the comic has an entry.
 *   2. comics/<id>/meta.json:
 *   - "landscape": { "strip": "strip.webp", "width": 7680, "height": 1080 }
 *         one wide strip image, scaled to the screen height
 *   - "landscape": { "panels": ["p01.webp", "p02.webp", ...] }      (16:9 each)
 *         or entries as { "file": "p01.webp", "width": 1920, "height": 1080 }
 *   3. Fallback: the old portrait slices from meta.json, laid side by side at screen height.
 *
 * Loads one comic at a time, after the triggering moment.
 * Failures resolve quietly so the game can continue.
 */

import { assetUrl } from './media.js';
import { comicMetaPath, comicSlicePath } from './comic-map.js';

const FADE_MS = 280;
const AUTO_SPEED_PX_S = 70;     // auto-scroll speed in CSS px per second
const AUTO_RESUME_MS = 1400;    // auto-scroll waits this long after the reader touches the strip
const TAP_SLOP_PX = 10;         // same drag-vs-tap threshold as the room pan
const DEFAULT_PANEL = { width: 1920, height: 1080 };
const LANDSCAPE_MANIFEST_PATH = 'comics/landscape-comics.json';

/**
 * Turn a comic's meta into the list of images for the strip.
 * @returns {{ file:string, width:number, height:number }[]}
 */
export function resolveStripImages(meta, comicId, manifest) {
    const listed = manifest && comicId && Array.isArray(manifest[comicId]) ? manifest[comicId] : null;
    if (listed && listed.length) {
        return listed.map((path) => ({ path, ...DEFAULT_PANEL }));
    }
    const land = meta && meta.landscape;
    if (land && typeof land.strip === 'string') {
        return [{ path: comicSlicePath(comicId, land.strip), width: land.width || 0, height: land.height || 0 }];
    }
    if (land && Array.isArray(land.panels) && land.panels.length) {
        return land.panels.map((panel) => (typeof panel === 'string'
            ? { path: comicSlicePath(comicId, panel), ...DEFAULT_PANEL }
            : { path: comicSlicePath(comicId, panel.file), width: panel.width || DEFAULT_PANEL.width, height: panel.height || DEFAULT_PANEL.height }));
    }
    // Placeholder: current art, side by side
    return (meta?.slices || []).map((slice) => ({
        path: comicSlicePath(comicId, slice.file),
        width: slice.width || meta.width || 1080,
        height: slice.height
    }));
}

let activePlayback = null;
let coverVisible = false;

function prefersReducedMotion() {
    return typeof window !== 'undefined'
        && window.matchMedia
        && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function wait(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchJson(url) {
    const response = await fetch(url, { cache: 'force-cache' });
    if (!response.ok) {
        throw new Error(`Comic meta ${response.status}`);
    }
    return response.json();
}

let manifestPromise = null;

/** Landscape panel manifest. Resolves to {} if it is missing or broken (fallback art is used). */
function loadLandscapeManifest() {
    if (!manifestPromise) {
        manifestPromise = fetchJson(assetUrl(LANDSCAPE_MANIFEST_PATH)).catch((error) => {
            console.warn('Landscape comic manifest unavailable; using fallback slices.', error);
            return {};
        });
    }
    return manifestPromise;
}

function loadImage(url) {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.decoding = 'async';
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error(`Failed to load ${url}`));
        img.src = url;
    });
}

function ensureOverlay() {
    let overlay = document.getElementById('comic-overlay');
    if (overlay) return overlay;

    overlay = document.createElement('div');
    overlay.id = 'comic-overlay';
    overlay.className = 'comic-overlay';
    overlay.hidden = true;
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'comic-overlay-title');
    overlay.innerHTML = `
        <h2 id="comic-overlay-title" class="sr-only">Illustrated scene</h2>
        <div class="comic-overlay__progress" aria-hidden="true">
            <div class="comic-overlay__progress-bar" id="comic-progress-bar"></div>
        </div>
        <div class="comic-overlay__toolbar">
            <button type="button" class="choice-button comic-overlay__auto" id="comic-auto-btn" aria-pressed="false">Auto</button>
            <button type="button" class="choice-button comic-overlay__skip" id="comic-skip-btn">Skip</button>
        </div>
        <div class="comic-overlay__scroller" id="comic-scroller" tabindex="0" aria-label="Comic. Swipe sideways or use the arrow keys.">
            <div class="comic-overlay__column" id="comic-column"></div>
        </div>
        <button type="button" class="comic-overlay__nav comic-overlay__nav--prev" id="comic-prev-btn" aria-label="Scroll back">\u2039</button>
        <button type="button" class="comic-overlay__nav comic-overlay__nav--next" id="comic-next-btn" aria-label="Scroll forward">\u203A</button>
        <div class="comic-overlay__paused" id="comic-paused" aria-hidden="true" hidden>Paused</div>
        <div class="comic-overlay__end">
            <button type="button" class="choice-button comic-overlay__continue is-pending" id="comic-continue-btn" aria-hidden="true" tabindex="-1">Continue</button>
        </div>
        <div id="comic-transcript" class="sr-only"></div>
    `;
    document.body.appendChild(overlay);
    return overlay;
}

function setBackgroundInert(inert) {
    const app = document.getElementById('app');
    const bar = document.querySelector('.athariq-bar');
    [app, bar].forEach((el) => {
        if (!el) return;
        if (inert) {
            // Move focus out first: aria-hidden is not allowed on an element that holds focus
            if (el.contains(document.activeElement) && typeof document.activeElement.blur === 'function') {
                document.activeElement.blur();
            }
            el.setAttribute('inert', '');
            el.setAttribute('aria-hidden', 'true');
        } else {
            el.removeAttribute('inert');
            el.removeAttribute('aria-hidden');
        }
    });
}

function resetComicScroll(scroller) {
    if (!scroller) return;
    scroller.scrollLeft = 0;
    scroller.scrollTo(0, 0);
}

function showCover(overlay) {
    overlay.hidden = false;
    overlay.classList.add('comic-overlay--visible');
    document.body.classList.add('comic-active');
    setBackgroundInert(true);
    coverVisible = true;
    resetComicScroll(overlay.querySelector('#comic-scroller'));
}

function hideCover(overlay) {
    if (!overlay) return;
    overlay.hidden = true;
    overlay.classList.remove('comic-overlay--visible', 'comic-overlay--instant', 'comic-overlay--enter', 'comic-overlay--loading');
    const column = overlay.querySelector('#comic-column');
    const transcript = overlay.querySelector('#comic-transcript');
    const scroller = overlay.querySelector('#comic-scroller');
    if (column) column.innerHTML = '';
    if (transcript) transcript.innerHTML = '';
    resetComicScroll(scroller);
    document.body.classList.remove('comic-active');
    setBackgroundInert(false);
    coverVisible = false;
}

/**
 * Cover the game immediately so the hall or accusation screen cannot flash
 * through while a comic is loading.
 */
export function showComicCover() {
    const overlay = ensureOverlay();
    overlay.classList.add('comic-overlay--loading');
    showCover(overlay);
}

export function hideComicCover() {
    hideCover(document.getElementById('comic-overlay'));
}

function setContinuePending(button, pending) {
    if (!button) return;
    button.classList.toggle('is-pending', pending);
    button.setAttribute('aria-hidden', pending ? 'true' : 'false');
    button.tabIndex = pending ? -1 : 0;
}

function updateProgress(scroller, bar) {
    if (!scroller || !bar) return;
    const max = Math.max(1, scroller.scrollWidth - scroller.clientWidth);
    const ratio = Math.min(1, Math.max(0, scroller.scrollLeft / max));
    bar.style.transform = `scaleX(${ratio})`;
}

/**
 * Play a comic by neutral id. Resolves when skipped, continued, or unloadable.
 * @param {string} comicId
 * @returns {Promise<void>}
 */
export function playComic(comicId, options = {}) {
    if (!comicId) return Promise.resolve();
    if (activePlayback) return activePlayback;

    activePlayback = playComicInternal(comicId, options).finally(() => {
        activePlayback = null;
    });
    return activePlayback;
}

async function playComicInternal(comicId, options = {}) {
    const overlay = ensureOverlay();
    const scroller = overlay.querySelector('#comic-scroller');
    const column = overlay.querySelector('#comic-column');
    const skipBtn = overlay.querySelector('#comic-skip-btn');
    const autoBtn = overlay.querySelector('#comic-auto-btn');
    const prevBtn = overlay.querySelector('#comic-prev-btn');
    const nextBtn = overlay.querySelector('#comic-next-btn');
    const pausedBadge = overlay.querySelector('#comic-paused');
    const continueBtn = overlay.querySelector('#comic-continue-btn');
    const progressBar = overlay.querySelector('#comic-progress-bar');
    const transcript = overlay.querySelector('#comic-transcript');
    const reduceMotion = prefersReducedMotion();

    showComicCover();

    let meta = null;
    let images;
    try {
        const manifest = await loadLandscapeManifest();
        const hasPanels = Array.isArray(manifest[comicId]) && manifest[comicId].length > 0;
        try {
            meta = await fetchJson(assetUrl(comicMetaPath(comicId)));
        } catch (metaError) {
            if (!hasPanels) throw metaError; // meta only supplies the transcript when panels exist
        }
        images = resolveStripImages(meta, comicId, manifest);
        if (!images.length) {
            throw new Error('Comic has no art');
        }
        let first;
        try {
            first = await loadImage(assetUrl(images[0].path));
        } catch (imageError) {
            if (!hasPanels || !meta?.slices?.length) throw imageError;
            // Landscape panels failed to load: fall back to the old slices
            console.warn('Landscape panels failed; using fallback slices.', imageError);
            images = resolveStripImages(meta, comicId, null);
            first = await loadImage(assetUrl(images[0].path));
        }
        if (!images[0].width || !images[0].height) {
            images[0].width = first.naturalWidth;
            images[0].height = first.naturalHeight;
        }
    } catch (error) {
        console.warn('Comic unavailable, continuing without it.', error);
        hideComicCover();
        return;
    }

    column.innerHTML = '';
    transcript.innerHTML = '';
    setContinuePending(continueBtn, true);
    autoBtn.setAttribute('aria-pressed', 'false');
    autoBtn.classList.remove('is-on');
    pausedBadge.hidden = true;
    resetComicScroll(scroller);

    const sliceNodes = images.map((image, index) => {
        const img = document.createElement('img');
        img.className = 'comic-overlay__slice';
        img.alt = '';
        img.width = image.width || DEFAULT_PANEL.width;
        img.height = image.height || DEFAULT_PANEL.height;
        img.decoding = 'async';
        img.draggable = false;
        if (index === 0) {
            img.src = assetUrl(image.path);
        } else {
            img.dataset.src = assetUrl(image.path);
        }
        column.appendChild(img);
        return img;
    });

    if (Array.isArray(meta?.lines) && meta.lines.length) {
        const list = document.createElement('ol');
        meta.lines.forEach((line) => {
            const item = document.createElement('li');
            item.textContent = line;
            list.appendChild(item);
        });
        transcript.appendChild(list);
    }

    const previouslyFocused = document.activeElement;
    overlay.classList.remove('comic-overlay--loading');
    overlay.classList.toggle('comic-overlay--instant', reduceMotion);
    showCover(overlay);
    resetComicScroll(scroller);
    requestAnimationFrame(() => resetComicScroll(scroller));

    let reachedEnd = false;
    let autoOn = false;
    let paused = false;
    let autoRaf = 0;
    let autoPos = 0;
    let resumeAt = 0;         // auto waits until this timestamp after the reader touches the strip
    let pointerIsDown = false;

    const maxScroll = () => Math.max(0, scroller.scrollWidth - scroller.clientWidth);

    const revealNearby = () => {
        const viewRight = scroller.scrollLeft + scroller.clientWidth * 2.5;
        sliceNodes.forEach((img) => {
            if (!img.dataset.src) return;
            if (img.offsetLeft < viewRight) {
                img.src = img.dataset.src;
                delete img.dataset.src;
            }
        });
    };

    const refresh = () => {
        revealNearby();
        const max = maxScroll();
        if (max <= 4 || scroller.scrollLeft >= max - 28) reachedEnd = true;
        setContinuePending(continueBtn, !reachedEnd);
        prevBtn.disabled = scroller.scrollLeft <= 2;
        nextBtn.disabled = scroller.scrollLeft >= max - 2;
        updateProgress(scroller, progressBar);
    };

    const scrollByPage = (dir) => {
        scroller.scrollBy({ left: dir * scroller.clientWidth * 0.85, behavior: reduceMotion ? 'auto' : 'smooth' });
        resumeAt = performance.now() + AUTO_RESUME_MS;
    };

    // ---- auto-scroll -------------------------------------------------
    const stopAutoLoop = () => {
        if (autoRaf) cancelAnimationFrame(autoRaf);
        autoRaf = 0;
    };

    const startAutoLoop = () => {
        stopAutoLoop();
        let last = performance.now();
        autoPos = scroller.scrollLeft;
        const tick = (now) => {
            const dt = Math.min(64, now - last);
            last = now;
            if (!autoOn) { autoRaf = 0; return; }
            const max = maxScroll();
            if (!paused && !pointerIsDown && now >= resumeAt) {
                // follow the reader if they moved the strip themselves
                if (Math.abs(scroller.scrollLeft - autoPos) > 2) autoPos = scroller.scrollLeft;
                autoPos = Math.min(max, autoPos + (AUTO_SPEED_PX_S * dt) / 1000);
                scroller.scrollLeft = autoPos;
                if (autoPos >= max - 1) {
                    setAuto(false); // reached the end; Continue takes over
                    return;
                }
            } else {
                autoPos = scroller.scrollLeft;
            }
            autoRaf = requestAnimationFrame(tick);
        };
        autoRaf = requestAnimationFrame(tick);
    };

    function setPaused(next) {
        paused = next;
        pausedBadge.hidden = !(autoOn && paused);
    }

    function setAuto(on) {
        autoOn = on;
        autoBtn.setAttribute('aria-pressed', String(on));
        autoBtn.classList.toggle('is-on', on);
        paused = false;
        pausedBadge.hidden = true;
        if (on) startAutoLoop(); else stopAutoLoop();
    }

    const finished = new Promise((resolve) => {
        let settled = false;

        const finish = () => {
            if (settled) return;
            settled = true;
            cleanup();
            resolve();
        };

        const focusables = () => [skipBtn, autoBtn, prevBtn, nextBtn, scroller, continueBtn]
            .filter((el) => !el.classList.contains('is-pending') && !el.disabled);

        const onKeyDown = (event) => {
            if (event.key === 'Escape') {
                event.preventDefault();
                finish();
                return;
            }
            if (event.key === 'Tab') {
                const list = focusables();
                const first = list[0];
                const last = list[list.length - 1];
                if (event.shiftKey && document.activeElement === first) {
                    event.preventDefault();
                    last.focus();
                } else if (!event.shiftKey && document.activeElement === last) {
                    event.preventDefault();
                    first.focus();
                }
                return;
            }

            const onButton = event.target === continueBtn || event.target === skipBtn
                || event.target === autoBtn || event.target === prevBtn || event.target === nextBtn;
            const smooth = reduceMotion ? 'auto' : 'smooth';
            if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
                event.preventDefault();
                scroller.scrollBy({ left: 120, behavior: smooth });
                resumeAt = performance.now() + AUTO_RESUME_MS;
            } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
                event.preventDefault();
                scroller.scrollBy({ left: -120, behavior: smooth });
                resumeAt = performance.now() + AUTO_RESUME_MS;
            } else if (event.key === 'PageDown' || (event.key === ' ' && !onButton)) {
                event.preventDefault();
                scrollByPage(1);
            } else if (event.key === 'PageUp') {
                event.preventDefault();
                scrollByPage(-1);
            } else if (event.key === 'Home') {
                event.preventDefault();
                scroller.scrollTo({ left: 0, behavior: smooth });
            } else if (event.key === 'End') {
                event.preventDefault();
                scroller.scrollTo({ left: maxScroll(), behavior: smooth });
            }
        };

        // Pointer handling: tap (no drag) pauses/resumes auto-scroll; mouse can drag the strip.
        let downX = 0;
        let downY = 0;
        let startScroll = 0;
        let moved = false;
        let mouseDrag = false;
        const onPointerDown = (event) => {
            pointerIsDown = true;
            downX = event.clientX;
            downY = event.clientY;
            startScroll = scroller.scrollLeft;
            moved = false;
            mouseDrag = event.pointerType === 'mouse' && event.button === 0;
        };
        const onPointerMove = (event) => {
            if (!pointerIsDown) return;
            const dx = event.clientX - downX;
            if (!moved && Math.hypot(dx, event.clientY - downY) > TAP_SLOP_PX) {
                moved = true;
                if (mouseDrag) {
                    try { scroller.setPointerCapture(event.pointerId); } catch { /* ignore */ }
                    scroller.classList.add('is-dragging');
                }
            }
            if (moved && mouseDrag) scroller.scrollLeft = startScroll - dx;
            if (moved) resumeAt = performance.now() + AUTO_RESUME_MS;
        };
        const onPointerEnd = () => {
            if (!pointerIsDown) return;
            pointerIsDown = false;
            scroller.classList.remove('is-dragging');
            resumeAt = performance.now() + (moved ? AUTO_RESUME_MS : 0);
            if (!moved && autoOn) setPaused(!paused);
        };

        // Mouse wheel scrolls the strip sideways (desktop has no swipe)
        const onWheel = (event) => {
            const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
            if (!delta) return;
            event.preventDefault();
            scroller.scrollLeft += delta;
            resumeAt = performance.now() + AUTO_RESUME_MS;
        };

        const onScroll = () => refresh();
        const onSkip = () => finish();
        const onContinue = () => finish();
        const onAuto = () => setAuto(!autoOn);
        const onPrev = () => scrollByPage(-1);
        const onNext = () => scrollByPage(1);
        const onResize = () => refresh();

        function cleanup() {
            stopAutoLoop();
            skipBtn.removeEventListener('click', onSkip);
            continueBtn.removeEventListener('click', onContinue);
            autoBtn.removeEventListener('click', onAuto);
            prevBtn.removeEventListener('click', onPrev);
            nextBtn.removeEventListener('click', onNext);
            scroller.removeEventListener('scroll', onScroll);
            scroller.removeEventListener('pointerdown', onPointerDown);
            scroller.removeEventListener('pointermove', onPointerMove);
            scroller.removeEventListener('pointerup', onPointerEnd);
            scroller.removeEventListener('pointercancel', onPointerEnd);
            scroller.removeEventListener('wheel', onWheel);
            window.removeEventListener('resize', onResize);
            document.removeEventListener('keydown', onKeyDown, true);
        }

        skipBtn.addEventListener('click', onSkip);
        continueBtn.addEventListener('click', onContinue);
        autoBtn.addEventListener('click', onAuto);
        prevBtn.addEventListener('click', onPrev);
        nextBtn.addEventListener('click', onNext);
        scroller.addEventListener('scroll', onScroll, { passive: true });
        scroller.addEventListener('pointerdown', onPointerDown);
        scroller.addEventListener('pointermove', onPointerMove);
        scroller.addEventListener('pointerup', onPointerEnd);
        scroller.addEventListener('pointercancel', onPointerEnd);
        scroller.addEventListener('wheel', onWheel, { passive: false });
        window.addEventListener('resize', onResize);
        document.addEventListener('keydown', onKeyDown, true);
    });

    sliceNodes.forEach((img) => img.addEventListener('load', refresh));
    refresh();
    skipBtn.focus();

    if (!reduceMotion) {
        overlay.classList.add('comic-overlay--enter');
        await wait(20);
        overlay.classList.remove('comic-overlay--enter');
        await wait(FADE_MS);
    }

    await finished;

    if (typeof options.beforeClose === 'function') {
        options.beforeClose();
    }

    if (!reduceMotion) {
        overlay.classList.add('comic-overlay--enter');
        await wait(FADE_MS);
    }

    hideCover(overlay);

    if (previouslyFocused && typeof previouslyFocused.focus === 'function') {
        previouslyFocused.focus();
    }
}

export function isComicCoverVisible() {
    return coverVisible;
}

export function isComicOpen() {
    return Boolean(activePlayback);
}
