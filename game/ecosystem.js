/**
 * Athariq ecosystem integration for Shadows Over Blackthorn Manor:
 * - #import=<base64url> save migration
 * - Standalone *.vercel.app handoff banner
 * - Shared Return-to-Hub Bar mute toggle wired to media.js
 */
import { getAudioEnabled, setAudioEnabled, onAudioChange } from './media.js';

const SAVE_KEY = 'wbts_blackthorn_save_v1';
const HUB_GAME_URL = 'https://www.athariqgames.com/play/blackthorn/';

function toBase64Url(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    bytes.forEach((b) => { bin += String.fromCharCode(b); });
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(b64) {
    const padded = b64.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64.length + 3) % 4);
    const bin = atob(padded);
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return new TextDecoder().decode(bytes);
}

export function importSaveFromHash() {
    const hash = window.location.hash || '';
    if (!hash.startsWith('#import=')) return false;
    const payload = hash.slice('#import='.length);
    try {
        const json = fromBase64Url(payload);
        const parsed = JSON.parse(json);
        if (parsed && typeof parsed === 'object') {
            localStorage.setItem(SAVE_KEY, JSON.stringify(parsed));
            history.replaceState(null, '', window.location.pathname + window.location.search);
            return true;
        }
    } catch { /* ignore */ }
    history.replaceState(null, '', window.location.pathname + window.location.search);
    return false;
}

export function maybeRenderHandoffBanner() {
    const host = window.location.hostname;
    const isOldStandalone = host === 'shadows-over-blackthorn-manor.vercel.app' && !window.location.pathname.startsWith('/play/');
    if (!isOldStandalone) return;
    let raw = null;
    try { raw = localStorage.getItem(SAVE_KEY); } catch { /* ignore */ }
    if (!raw) return;

    const banner = document.createElement('div');
    banner.className = 'athariq-handoff';
    banner.setAttribute('role', 'region');
    banner.setAttribute('aria-label', 'Move save to Athariq Games');
    const href = HUB_GAME_URL + '#import=' + toBase64Url(raw);
    banner.innerHTML = `
        <span>Playing on an older link?</span>
        <a href="${href}" class="athariq-handoff__link">Move my save to Athariq Games →</a>
        <button type="button" class="athariq-handoff__close" aria-label="Dismiss">×</button>
    `;
    banner.querySelector('.athariq-handoff__close')?.addEventListener('click', () => banner.remove());
    document.body.prepend(banner);
}

export function bindSharedBar() {
    const muteBtn = document.getElementById('athariq-mute-btn');
    if (!muteBtn) return;
    const render = (state) => {
        const enabled = state ? state.enabled : getAudioEnabled();
        muteBtn.setAttribute('aria-pressed', String(!enabled));
        muteBtn.setAttribute('aria-label', enabled ? 'Mute audio' : 'Unmute audio');
        muteBtn.textContent = enabled ? '🔊 Audio' : '🔇 Muted';
    };
    onAudioChange(render);
    muteBtn.addEventListener('click', () => {
        setAudioEnabled(!getAudioEnabled());
    });
}
