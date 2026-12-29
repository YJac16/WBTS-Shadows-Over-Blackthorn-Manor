/**
 * Vertical-scroll comic cutscene player.
 *
 * Loads one comic at a time, after the triggering moment.
 * Failures resolve quietly so the game can continue.
 */

import { assetUrl } from './media.js';
import { comicMetaPath, comicSlicePath } from './comic-map.js';

const FADE_MS = 280;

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
            <button type="button" class="choice-button comic-overlay__skip" id="comic-skip-btn">Skip</button>
        </div>
        <div class="comic-overlay__scroller" id="comic-scroller" tabindex="0">
            <div class="comic-overlay__column" id="comic-column"></div>
            <div class="comic-overlay__end">
                <button type="button" class="choice-button comic-overlay__continue is-pending" id="comic-continue-btn" aria-hidden="true" tabindex="-1">Continue</button>
            </div>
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
    scroller.scrollTop = 0;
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
    const max = Math.max(1, scroller.scrollHeight - scroller.clientHeight);
    const ratio = Math.min(1, Math.max(0, scroller.scrollTop / max));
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
    const continueBtn = overlay.querySelector('#comic-continue-btn');
    const progressBar = overlay.querySelector('#comic-progress-bar');
    const transcript = overlay.querySelector('#comic-transcript');
    const reduceMotion = prefersReducedMotion();

    showComicCover();

    let meta;
    try {
        meta = await fetchJson(assetUrl(comicMetaPath(comicId)));
        if (!meta?.slices?.length) {
            throw new Error('Comic meta missing slices');
        }
        await loadImage(assetUrl(comicSlicePath(comicId, meta.slices[0].file)));
    } catch (error) {
        console.warn('Comic unavailable, continuing without it.', error);
        hideComicCover();
        return;
    }

    column.innerHTML = '';
    transcript.innerHTML = '';
    setContinuePending(continueBtn, true);
    resetComicScroll(scroller);

    const sliceNodes = meta.slices.map((slice, index) => {
        const img = document.createElement('img');
        img.className = 'comic-overlay__slice';
        img.alt = '';
        img.width = slice.width || meta.width || 1080;
        img.height = slice.height;
        img.decoding = 'async';
        img.draggable = false;
        if (index === 0) {
            img.src = assetUrl(comicSlicePath(comicId, slice.file));
        } else {
            img.dataset.src = assetUrl(comicSlicePath(comicId, slice.file));
        }
        column.appendChild(img);
        return img;
    });

    if (Array.isArray(meta.lines) && meta.lines.length) {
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
    const revealNearbySlices = () => {
        const viewBottom = scroller.scrollTop + scroller.clientHeight + 900;
        sliceNodes.forEach((img) => {
            if (!img.dataset.src) return;
            const top = img.offsetTop;
            if (top < viewBottom) {
                img.src = img.dataset.src;
                delete img.dataset.src;
            }
        });
        const atEnd = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 28;
        if (atEnd || scroller.scrollHeight <= scroller.clientHeight + 8) {
            reachedEnd = true;
        }
        setContinuePending(continueBtn, !reachedEnd);
        updateProgress(scroller, progressBar);
    };

    sliceNodes.forEach((img) => {
        img.addEventListener('load', revealNearbySlices);
    });
    const endMarker = overlay.querySelector('.comic-overlay__end');
    const endObserver = typeof IntersectionObserver === 'function'
        ? new IntersectionObserver(() => revealNearbySlices(), { root: scroller, threshold: 0.15 })
        : null;
    if (endObserver && endMarker) {
        endObserver.observe(endMarker);
    }

    const finished = new Promise((resolve) => {
        let settled = false;

        const finish = () => {
            if (settled) return;
            settled = true;
            cleanup();
            resolve();
        };

        const onKeyDown = (event) => {
            if (event.key === 'Escape') {
                event.preventDefault();
                finish();
                return;
            }
            if (event.key === 'Tab') {
                const focusables = [skipBtn, scroller, continueBtn].filter((el) => !el.classList.contains('is-pending'));
                const first = focusables[0];
                const last = focusables[focusables.length - 1];
                if (event.shiftKey && document.activeElement === first) {
                    event.preventDefault();
                    last.focus();
                } else if (!event.shiftKey && document.activeElement === last) {
                    event.preventDefault();
                    first.focus();
                }
                return;
            }

            const page = Math.max(120, scroller.clientHeight * 0.9);
            if (event.key === 'ArrowDown') {
                event.preventDefault();
                scroller.scrollBy({ top: 80, behavior: reduceMotion ? 'auto' : 'smooth' });
            } else if (event.key === 'ArrowUp') {
                event.preventDefault();
                scroller.scrollBy({ top: -80, behavior: reduceMotion ? 'auto' : 'smooth' });
            } else if (event.key === 'PageDown' || (event.key === ' ' && event.target !== continueBtn && event.target !== skipBtn)) {
                event.preventDefault();
                scroller.scrollBy({ top: page, behavior: reduceMotion ? 'auto' : 'smooth' });
            } else if (event.key === 'PageUp') {
                event.preventDefault();
                scroller.scrollBy({ top: -page, behavior: reduceMotion ? 'auto' : 'smooth' });
            } else if (event.key === 'Home') {
                event.preventDefault();
                scroller.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
            } else if (event.key === 'End') {
                event.preventDefault();
                scroller.scrollTo({ top: scroller.scrollHeight, behavior: reduceMotion ? 'auto' : 'smooth' });
            }
        };

        const onScroll = () => revealNearbySlices();
        const onSkip = () => finish();
        const onContinue = () => finish();

        function cleanup() {
            skipBtn.removeEventListener('click', onSkip);
            continueBtn.removeEventListener('click', onContinue);
            scroller.removeEventListener('scroll', onScroll);
            document.removeEventListener('keydown', onKeyDown, true);
            if (endObserver) endObserver.disconnect();
        }

        skipBtn.addEventListener('click', onSkip);
        continueBtn.addEventListener('click', onContinue);
        scroller.addEventListener('scroll', onScroll, { passive: true });
        document.addEventListener('keydown', onKeyDown, true);
    });

    revealNearbySlices();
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
