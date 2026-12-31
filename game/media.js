/**
 * Media Support System
 * Handles base-aware images, compressed mystery background music, shared athariq_audio_prefs,
 * and zero-dependency Web Audio SFX (eliminating missing /assets/sounds/* 404s).
 */

const PREFS_KEY = 'athariq_audio_prefs';

export function assetUrl(path) {
    if (!path) return '';
    if (/^(https?:|data:|blob:)/.test(path)) return path;
    const base = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '/');
    return base + path.replace(/^\/+/, '');
}

export const IMAGE_REGISTRY = {
    'room_grandHall': '/Grand Hall (Opening Scene).jpg',
    'room_study': '/The Study (Crime Scene).jpg',
    'room_kitchen': '/Kitchen (Poison Narrative Friendly).jpg',
    'room_servants': '/servants quarters.jpg',
    'room_corridor': '/upstairs corridor.jpg',
    'room_eleanorRoom': '/Eleanors_room.jpg',
    'room_marcusRoom': '/victors room.jpg',
    'room_garden': '/Garden_Tool Shed (Blunt Force Narrative).jpg',
    'room_gardenShed': '/Garden_Tool Shed (Blunt Force Narrative).jpg',
    'room_medicalRoom': '/Medical Room (Doctor Narrative).jpg',
    'portrait_eleanor': '/Eleanor Blackthorn (The Wife).jpg',
    'portrait_eleanor_calm': '/Eleanor Blackthorn (The Wife) Calm but guarded.jpg',
    'portrait_eleanor_defensive': '/Eleanor Blackthorn (The Wife) cold and defensive.jpg',
    'portrait_eleanor_shaken': '/Eleanor Blackthorn (The Wife) emotionally shaken.jpg',
    'portrait_victor': '/Victor Hale (Business Associate).jpg',
    'portrait_thomas': '/Thomas Reed (Gardener  Cleaner).jpg',
    'portrait_doctor': '/Dr. Adrian Whitlock (Doctor).jpg',
    'portrait_lydia': '/Lydia Crane.jpg',
    'evidence_letterOpener': '/letter_opener.jpg',
    'evidence_firePoker': '/fireplace_poker.jpg',
    'evidence_poisonVial': '/poison_vial.jpg',
    'evidence_scalpel': '/scalpel.jpg',
    'evidence_kitchenKnife': '/kitchen_knife.jpg',
    'evidence_kitchen_knife': '/kitchen_knife.jpg',
    'evidence_syringe': '/scalpel.jpg',
    'evidence_body': '/autopsy.jpg',
    'evidence_portrait': '/family portrait.jpg',
    'object_portrait': '/family portrait.jpg',
    'ending_success': '/successful_accusation.jpg',
    'ending_failure': '/failure_time_ran_out.jpg',
    'ending_timeout': '/failure_time_ran_out.jpg'
};

export const AUDIO_REGISTRY = {
    mystery_bg: '/mystery_background_music.mp3'
};

const MYSTERY_SOFT_FACTOR = 0.45;
const NORMAL_RATE = 1.0;
const URGENT_RATE = 1.3;
const URGENT_TIME_THRESHOLD = 10;

function loadSharedAudioPrefs() {
    try {
        const raw = localStorage.getItem(PREFS_KEY);
        if (raw) {
            const p = JSON.parse(raw);
            return {
                audioEnabled: !Boolean(p.muted),
                volume: typeof p.volume === 'number' && p.volume >= 0 && p.volume <= 1 ? p.volume : 0.55
            };
        }
    } catch { /* ignore */ }
    return { audioEnabled: true, volume: 0.55 };
}

function saveSharedAudioPrefs() {
    try {
        localStorage.setItem(PREFS_KEY, JSON.stringify({
            muted: !mediaState.audioEnabled,
            volume: mediaState.volume
        }));
    } catch { /* ignore */ }
}

const initialPrefs = loadSharedAudioPrefs();
const audioListeners = new Set();
let sfxCtx = null;

function notifyAudioListeners() {
    audioListeners.forEach((fn) => fn({
        enabled: mediaState.audioEnabled,
        volume: mediaState.volume
    }));
}

export function onAudioChange(fn) {
    audioListeners.add(fn);
    fn({ enabled: mediaState.audioEnabled, volume: mediaState.volume });
    return () => audioListeners.delete(fn);
}

const mediaState = {
    audioEnabled: initialPrefs.audioEnabled,
    mysteryMusic: null,
    musicUnlocked: false,
    gamePlaying: false,
    lastTimeRemaining: null,
    currentAmbient: null,
    currentRoomAudio: null,
    volume: initialPrefs.volume
};

function mysteryPlaybackVolume() {
    return Math.max(0, Math.min(1, mediaState.volume * MYSTERY_SOFT_FACTOR));
}

function applyVolumeToPlayingAudio() {
    if (mediaState.mysteryMusic) {
        mediaState.mysteryMusic.volume = mysteryPlaybackVolume();
    }
    if (mediaState.currentAmbient) {
        mediaState.currentAmbient.volume = mediaState.volume;
    }
    if (mediaState.currentRoomAudio) {
        mediaState.currentRoomAudio.volume = mediaState.volume * 0.7;
    }
}

export function isAudioSupported() {
    return typeof Audio !== 'undefined';
}

export function isMobile() {
    return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent) ||
           (window.innerWidth <= 768);
}

export function setAudioEnabled(enabled) {
    mediaState.audioEnabled = Boolean(enabled);
    saveSharedAudioPrefs();
    notifyAudioListeners();

    if (!mediaState.audioEnabled) {
        stopMysteryMusic(false);
        stopAllAudio();
    } else if (mediaState.gamePlaying && mediaState.musicUnlocked) {
        startMysteryMusic();
        if (mediaState.lastTimeRemaining != null) {
            syncMysteryMusicTempo(mediaState.lastTimeRemaining);
        }
    }
}

export function getVolume() {
    return mediaState.volume;
}

export function setVolume(volume) {
    mediaState.volume = Math.max(0, Math.min(1, Number(volume) || 0));
    saveSharedAudioPrefs();
    applyVolumeToPlayingAudio();
    notifyAudioListeners();
}

export function setGamePlaying(playing) {
    mediaState.gamePlaying = playing;
    if (!playing) {
        stopMysteryMusic(true);
    }
}

function ensureMysteryAudio() {
    if (!isAudioSupported()) return null;
    if (!mediaState.mysteryMusic) {
        const audio = new Audio(assetUrl(AUDIO_REGISTRY.mystery_bg));
        audio.loop = true;
        audio.preload = 'metadata';
        audio.volume = mysteryPlaybackVolume();
        mediaState.mysteryMusic = audio;
    }
    return mediaState.mysteryMusic;
}

export function startMysteryMusic() {
    if (!mediaState.audioEnabled || !mediaState.gamePlaying || !mediaState.musicUnlocked) return;
    const audio = ensureMysteryAudio();
    if (!audio) return;
    audio.volume = mysteryPlaybackVolume();
    audio.play().catch(() => {});
}

export function stopMysteryMusic(resetTime = false) {
    const audio = mediaState.mysteryMusic;
    if (!audio) return;
    audio.pause();
    if (resetTime) {
        try { audio.currentTime = 0; } catch { /* ignore */ }
    }
}

export function syncMysteryMusicTempo(timeRemaining) {
    mediaState.lastTimeRemaining = timeRemaining;
    const audio = mediaState.mysteryMusic;
    if (!audio) return;
    const targetRate = timeRemaining <= URGENT_TIME_THRESHOLD ? URGENT_RATE : NORMAL_RATE;
    if (audio.playbackRate !== targetRate) {
        audio.playbackRate = targetRate;
    }
}

export function unlockAndStartMysteryMusic() {
    mediaState.musicUnlocked = true;
    mediaState.gamePlaying = true;
    if (mediaState.audioEnabled) {
        startMysteryMusic();
    }
}

export function restartMysteryMusic(timeRemaining = 30) {
    mediaState.gamePlaying = true;
    stopMysteryMusic(true);
    mediaState.lastTimeRemaining = timeRemaining;
    if (mediaState.audioEnabled && mediaState.musicUnlocked) {
        startMysteryMusic();
        syncMysteryMusicTempo(timeRemaining);
    }
}

function getSfxContext() {
    if (sfxCtx) return sfxCtx;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    sfxCtx = new Ctx();
    return sfxCtx;
}

export function playAmbient(audioId) {
    if (audioId === 'mystery_bg' || audioId === 'ambient_storm' || audioId === 'ambient_manor') {
        startMysteryMusic();
    }
}

export function playRoomAudio() {
    // Handled cleanly by mystery_bg + Web Audio SFX without 404 requests
}

export function playSFX(sfxId) {
    if (!mediaState.audioEnabled) return;
    const ctx = getSfxContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});

    const now = ctx.currentTime;
    const vol = Math.max(0.06, mediaState.volume * 0.22);

    if (sfxId === 'sfx_door') {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(140, now);
        osc.frequency.exponentialRampToValueAtTime(62, now + 0.14);
        g.gain.setValueAtTime(vol, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.17);
    } else if (sfxId === 'sfx_paper') {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(620, now);
        osc.frequency.exponentialRampToValueAtTime(420, now + 0.08);
        g.gain.setValueAtTime(vol * 0.65, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.1);
    } else if (sfxId === 'sfx_thunder') {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(75, now);
        osc.frequency.exponentialRampToValueAtTime(34, now + 0.45);
        g.gain.setValueAtTime(vol * 0.5, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.5);
    }
}

export function stopAllAudio() {
    if (mediaState.currentAmbient) {
        mediaState.currentAmbient.pause();
        mediaState.currentAmbient = null;
    }
    if (mediaState.currentRoomAudio) {
        mediaState.currentRoomAudio.pause();
        mediaState.currentRoomAudio = null;
    }
    stopMysteryMusic(false);
}

/**
 * Landscape room backgrounds. One slot per room: drop the art in public/rooms/ and list it here
 * (see public/rooms/README.md). All ten rooms have panoramas; the registry image (room_<id> above) is the last fallback and the portrait layout's picture.
 * gardenShed has its own slot (the Garden keeps its older picture).
 */
export const ROOM_ART = {
    grandHall: { webp: '/rooms/grandHall.webp', jpg: '/rooms/grandHall.jpg' },
    study: { webp: '/rooms/study.webp', jpg: '/rooms/study.jpg' },
    kitchen: { webp: '/rooms/kitchen.webp', jpg: '/rooms/kitchen.jpg' },
    servants: { webp: '/rooms/servants.webp', jpg: '/rooms/servants.jpg' },
    corridor: { webp: '/rooms/corridor.webp', jpg: '/rooms/corridor.jpg' },
    eleanorRoom: { webp: '/rooms/eleanorRoom.webp', jpg: '/rooms/eleanorRoom.jpg' },
    marcusRoom: { webp: '/rooms/marcusRoom.webp', jpg: '/rooms/marcusRoom.jpg' },
    garden: { webp: '/rooms/garden.webp', jpg: '/rooms/garden.jpg' },
    gardenShed: { webp: '/rooms/gardenShed.webp', jpg: '/rooms/gardenShed.jpg' },
    medicalRoom: { webp: '/rooms/medicalRoom.webp', jpg: '/rooms/medicalRoom.jpg' }
};

/**
 * Background candidates for a room, best first. Landscape prefers the room-art slot
 * (webp, then jpg); everything falls back to the registry image.
 * @returns {string[]}
 */
export function getRoomBackgrounds(roomId, landscape = false) {
    const out = [];
    const art = ROOM_ART[roomId];
    if (landscape && art) {
        if (art.webp) out.push(assetUrl(art.webp));
        if (art.jpg) out.push(assetUrl(art.jpg));
    }
    const fallback = getImagePath(`room_${roomId}`);
    if (fallback) out.push(fallback);
    return out;
}

export function getImagePath(imageId) {
    const raw = IMAGE_REGISTRY[imageId];
    return raw ? assetUrl(raw) : null;
}

export function getAudioEnabled() {
    return mediaState.audioEnabled;
}
