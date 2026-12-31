/**
 * "Scroll for more" pill for the accusation screen. The accusation lists (suspects, weapons, the
 * final button) are longer than a phone screen, so a small pill shows while more is below the fold.
 * Presentation only.
 */
let pill = null;
let bound = false;

function scroller() {
    const panel = document.getElementById('scene-scroll');
    if (panel && panel.scrollHeight - panel.clientHeight > 2 && /(auto|scroll)/.test(getComputedStyle(panel).overflowY)) return panel;
    return document.scrollingElement || document.documentElement;
}

export function updateAccusationCue() {
    if (!pill) return;
    const active = document.body.classList.contains('accusation-active') && !document.body.classList.contains('ending-active');
    let more = false;
    if (active) {
        const el = scroller();
        more = el.scrollHeight - el.clientHeight - el.scrollTop > 8;
    }
    pill.classList.toggle('is-visible', more);
}

export function initAccusationCue() {
    if (bound) return;
    bound = true;
    pill = document.createElement('div');
    pill.id = 'accuse-more-cue';
    pill.className = 'accuse-more-cue';
    pill.setAttribute('aria-hidden', 'true');
    pill.textContent = 'Scroll for more \u2193';
    document.body.appendChild(pill);
    const update = () => requestAnimationFrame(updateAccusationCue);
    document.getElementById('scene-scroll')?.addEventListener('scroll', update, { passive: true });
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    const choices = document.getElementById('choices-container');
    if (choices) new MutationObserver(update).observe(choices, { childList: true, subtree: true });
    new MutationObserver(update).observe(document.body, { attributes: true, attributeFilter: ['class'] });
    update();
}
