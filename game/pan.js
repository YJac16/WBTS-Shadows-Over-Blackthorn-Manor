/**
 * Horizontal scene pan (greybox step).
 *
 * Drag/swipe a wide "world" element left and right inside a fixed viewport.
 * - Works with touch, pen and mouse through Pointer Events.
 * - Inertia after release, hard-clamped to the world edges.
 * - A movement threshold separates a drag from a tap. Once a gesture has
 *   crossed the threshold, the click that follows it is swallowed, so a swipe
 *   can never trigger a hotspot, a room change or any other action.
 *
 * This module never touches game state. It only moves pixels and reports events.
 */

export const DRAG_THRESHOLD_PX = 10;
const FRICTION_TAU_MS = 325;     // velocity decays by 1/e every ~325ms
const MIN_VELOCITY = 0.02;       // px per ms; below this the glide stops
const MAX_VELOCITY = 4;          // px per ms; sanity cap for a flick
const KEY_STEP_PX = 90;

/**
 * @param {object} opts
 * @param {HTMLElement} opts.viewport    clipping element that receives the pointer events
 * @param {HTMLElement} opts.world       wide element that is translated inside the viewport
 * @param {number} [opts.zoom=1.6]       world width as a multiple of the viewport width
 * @param {number} [opts.aspect=4/3]     world width / height
 * @param {number} [opts.anchorY=0.45]   which part of the world's height stays in view (0 top, 1 bottom)
 * @param {(type:string, detail:object)=>void} [opts.onEvent]  debug/telemetry hook
 */
export function createPan({ viewport, world, zoom = 1.6, aspect = 4 / 3, anchorY = 0.45, onEvent = null } = {}) {
    let enabled = false;
    let x = 0;
    let minX = 0;
    let lo = 0;          // tightest allowed offsets (the world edges, or less when limits apply)
    let hi = 0;
    let limitFn = null;
    let startBias = 0.5; // where in the allowed range a fresh view opens: 0 = right-most view, 1 = left-most view
    let worldW = 0;
    let worldH = 0;

    // gesture state
    let pointerId = null;
    let startX = 0;
    let startY = 0;
    let lastX = 0;
    let lastT = 0;
    let velocity = 0;
    let dragging = false;
    let swallowClick = false;
    let glideRaf = 0;

    const emit = (type, detail = {}) => { if (onEvent) onEvent(type, { x, ...detail }); };
    const clamp = (value) => Math.min(hi, Math.max(lo, value));

    function apply() {
        world.style.transform = `translate3d(${Math.round(x * 100) / 100}px, 0, 0)`;
        viewport.dataset.panX = String(Math.round(x));
        viewport.dataset.panMin = String(Math.round(minX));
        viewport.dataset.panLo = String(Math.round(lo));
        viewport.dataset.panHi = String(Math.round(hi));
        emit('move');
    }

    function stopGlide() {
        if (glideRaf) cancelAnimationFrame(glideRaf);
        glideRaf = 0;
    }

    function layout({ keepPosition = true } = {}) {
        if (!enabled) return;
        const vw = viewport.clientWidth;
        const vh = viewport.clientHeight;
        if (!vw || !vh) return;
        const ratio = x / (minX || -1); // 0..1 progress, to keep the same view after a resize
        worldW = Math.max(vw, Math.round(vw * zoom));
        worldH = Math.round(worldW / aspect);
        if (worldH < vh) {              // extremely wide screens: cover instead
            worldH = vh;
            worldW = Math.round(vh * aspect);
        }
        minX = Math.min(0, vw - worldW);
        world.style.width = `${worldW}px`;
        world.style.height = `${worldH}px`;
        const ay = typeof anchorY === 'function' ? anchorY(worldH, vh) : anchorY;
        world.style.top = `${-Math.round((worldH - vh) * Math.min(1, Math.max(0, ay)))}px`;
        lo = minX;
        hi = 0;
        if (limitFn) {
            // e.g. keep the people in the room clear of the story panel and the room buttons
            const lim = limitFn({ vw, vh, worldW, worldH });
            if (lim) {
                const nlo = Math.max(minX, lim.min ?? minX);
                const nhi = Math.min(0, lim.max ?? 0);
                if (nlo <= nhi) { lo = nlo; hi = nhi; }
            }
        }
        x = keepPosition && minX !== 0 ? clamp(ratio * minX) : lo + (hi - lo) * startBias;
        apply();
    }

    function setAspect(next) {
        if (next && Math.abs(next - aspect) > 0.001) {
            aspect = next;
            layout({ keepPosition: true });
        }
    }

    function setAnchorY(next) {
        // a number (0 top .. 1 bottom) or a function (worldH, viewportH) => number
        if (typeof next === 'function') anchorY = next;
        else if (typeof next === 'number') anchorY = Math.min(1, Math.max(0, next));
    }

    /** fn({vw, vh, worldW, worldH}) => {min, max} offsets (px) or null for no extra limit. */
    function setLimits(fn) {
        limitFn = typeof fn === 'function' ? fn : null;
        layout({ keepPosition: true });
    }

    function setStartBias(b) {
        startBias = typeof b === 'number' ? Math.min(1, Math.max(0, b)) : 0.5;
    }

    function reset() {
        stopGlide();
        layout({ keepPosition: false });
    }

    function panBy(dx) {
        x = clamp(x + dx);
        apply();
    }

    function glide() {
        let last = performance.now();
        const step = (now) => {
            const dt = Math.min(48, now - last);
            last = now;
            const before = x;
            x = clamp(x + velocity * dt);
            velocity *= Math.exp(-dt / FRICTION_TAU_MS);
            apply();
            const hitEdge = x === lo || x === hi;
            if (Math.abs(velocity) < MIN_VELOCITY || (hitEdge && x === before)) {
                glideRaf = 0;
                emit('glide-end');
                return;
            }
            if (hitEdge) velocity = 0; // no bounce; stop cleanly on the edge
            glideRaf = requestAnimationFrame(step);
        };
        glideRaf = requestAnimationFrame(step);
    }

    let edgeGuard = 0;   // touches that start this close to a screen edge are left to the browser (iOS edge swipe back)
    let touchStart = null;
    function onPointerDown(e) {
        if (!enabled || pointerId !== null) return;
        if (e.pointerType === 'touch' && edgeGuard && (e.clientX < edgeGuard || e.clientX > window.innerWidth - edgeGuard)) return;
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        pointerId = e.pointerId;
        startX = lastX = e.clientX;
        startY = e.clientY;
        lastT = e.timeStamp;
        velocity = 0;
        dragging = false;
        swallowClick = false;
        stopGlide();
    }

    function onPointerMove(e) {
        if (e.pointerId !== pointerId) return;
        if (!dragging) {
            const dx = e.clientX - startX;
            const dy = e.clientY - startY;
            if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return; // still a potential tap
            dragging = true;
            swallowClick = true;
            try { viewport.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
            viewport.classList.add('is-panning');
            lastX = e.clientX; // start from here so the view doesn't jump by the threshold
            lastT = e.timeStamp;
            emit('drag-start');
            return;
        }
        const dt = Math.max(1, e.timeStamp - lastT);
        const dx = e.clientX - lastX;
        const inst = Math.max(-MAX_VELOCITY, Math.min(MAX_VELOCITY, dx / dt));
        velocity = velocity * 0.6 + inst * 0.4;
        lastX = e.clientX;
        lastT = e.timeStamp;
        panBy(dx);
    }

    function endGesture(e, cancelled = false) {
        if (e.pointerId !== pointerId) return;
        pointerId = null;
        viewport.classList.remove('is-panning');
        try { viewport.releasePointerCapture(e.pointerId); } catch { /* already released */ }
        if (dragging) {
            dragging = false;
            // A held-still finger before release means no flick
            if (e.timeStamp - lastT > 80) velocity = 0;
            emit('drag-end', { velocity, cancelled });
            if (Math.abs(velocity) >= MIN_VELOCITY && !cancelled) glide();
            // The click for this gesture fires right after pointerup; swallow it, then re-arm.
            // (A fresh pointerdown also re-arms it; the timer covers keyboard-driven clicks.)
            setTimeout(() => { swallowClick = false; }, 100);
        } else if (!cancelled) {
            emit('tap', { clientX: e.clientX, clientY: e.clientY });
        }
    }

    function onClickCapture(e) {
        if (swallowClick) {
            e.preventDefault();
            e.stopPropagation();
            emit('click-suppressed');
        }
    }

    function onWheel(e) {
        if (!enabled) return;
        const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
        if (!delta) return;
        e.preventDefault();
        stopGlide();
        panBy(-delta);
    }

    function onKeyDown(e) {
        if (!enabled || e.target !== viewport) return;
        if (e.key === 'ArrowLeft') { e.preventDefault(); panBy(KEY_STEP_PX); }
        else if (e.key === 'ArrowRight') { e.preventDefault(); panBy(-KEY_STEP_PX); }
    }

    // A sideways finger move that starts on the stage pans the picture and must never scroll or navigate the page
    const onTouchStart = (e) => {
        const t = e.touches[0];
        touchStart = t && enabled && !(edgeGuard && (t.clientX < edgeGuard || t.clientX > window.innerWidth - edgeGuard)) ? { x: t.clientX, y: t.clientY } : null;
    };
    const onTouchMove = (e) => {
        if (!touchStart || !enabled) return;
        const t = e.touches[0];
        if (!t) return;
        const dx = Math.abs(t.clientX - touchStart.x);
        const dy = Math.abs(t.clientY - touchStart.y);
        if (dx > 6 && dx > dy && e.cancelable) e.preventDefault();
    };
    viewport.addEventListener('touchstart', onTouchStart, { passive: true });
    viewport.addEventListener('touchmove', onTouchMove, { passive: false });
    const onPointerUp = (e) => endGesture(e, false);
    const onPointerCancel = (e) => endGesture(e, true);
    const onDragStart = (e) => e.preventDefault(); // stop the browser's native image drag
    // Mobile Safari moves its toolbars without always sending a timely resize, and reports the new height late:
    // re-measure on every signal (window, visualViewport, orientation, the frame's own size) and once more shortly after.
    let settleTimers = [];
    const relayout = () => layout({ keepPosition: true });
    const onResize = () => {
        relayout();
        requestAnimationFrame(relayout);
        settleTimers.forEach(clearTimeout);
        settleTimers = [120, 400].map((ms) => setTimeout(relayout, ms));
    };
    let resizeObserver = null;
    if (typeof ResizeObserver !== 'undefined') {
        resizeObserver = new ResizeObserver(() => relayout());
        resizeObserver.observe(viewport);
    }
    const vv = typeof window !== 'undefined' ? window.visualViewport : null;
    if (vv) vv.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);

    viewport.addEventListener('pointerdown', onPointerDown);
    viewport.addEventListener('pointermove', onPointerMove);
    viewport.addEventListener('pointerup', onPointerUp);
    viewport.addEventListener('pointercancel', onPointerCancel);
    viewport.addEventListener('click', onClickCapture, true);
    viewport.addEventListener('wheel', onWheel, { passive: false });
    viewport.addEventListener('keydown', onKeyDown);
    viewport.addEventListener('dragstart', onDragStart);
    window.addEventListener('resize', onResize);

    return {
        /** Turn panning on (landscape) or off (legacy layout). */
        setEnabled(on) {
            enabled = Boolean(on);
            stopGlide();
            if (enabled) {
                layout({ keepPosition: false });
            } else {
                world.style.transform = '';
                world.style.width = '';
                world.style.height = '';
                world.style.top = '';
                delete viewport.dataset.panX;
            }
        },
        layout,
        reset,
        setAnchorY,
        setAspect,
        setLimits,
        setStartBias,
        panBy,
        /** Jump the view to an offset (clamped to the allowed range). */
        setX(v) { x = clamp(v); apply(); },
        setEdgeGuard(px) { edgeGuard = Math.max(0, Number(px) || 0); },
        get x() { return x; },
        get min() { return minX; },
        get lo() { return lo; },
        get hi() { return hi; },
        get dragging() { return dragging; },
        destroy() {
            stopGlide();
            viewport.removeEventListener('pointerdown', onPointerDown);
            viewport.removeEventListener('pointermove', onPointerMove);
            viewport.removeEventListener('pointerup', onPointerUp);
            viewport.removeEventListener('pointercancel', onPointerCancel);
            viewport.removeEventListener('click', onClickCapture, true);
            viewport.removeEventListener('wheel', onWheel);
            viewport.removeEventListener('keydown', onKeyDown);
            viewport.removeEventListener('dragstart', onDragStart);
            window.removeEventListener('resize', onResize);
            window.removeEventListener('orientationchange', onResize);
            if (vv) vv.removeEventListener('resize', onResize);
            if (resizeObserver) resizeObserver.disconnect();
            settleTimers.forEach(clearTimeout);
        }
    };
}
