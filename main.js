/**
 * Main Entry Point
 *
 * Initializes the game and wires together all systems.
 */

import { gameState } from './game/state.js';
import { getCurrentScene, getAvailableActions, navigateToLocation, examineObject, interrogateSuspect, confrontSuspect, quickTravel, getAccusationData, processAccusation } from './game/logic.js';
import {
    initUI,
    updateStats,
    renderScene,
    renderChoices,
    updateJournal,
    renderEnding,
    renderAccusationInterface,
    showExaminationResult,
    showInterrogationResult,
    showConfrontPicker,
    captureResultPanelOpener,
    isResultPanelOpen,
    hideModal
} from './game/ui.js';
import { loadGame, saveGame, startNewGame, clearSave, hasSave } from './game/save.js';
import { unlockAndStartMysteryMusic, restartMysteryMusic, setGamePlaying, stopMysteryMusic, assetUrl, playSFX } from './game/media.js';
import { importSaveFromHash, maybeRenderHandoffBanner, bindSharedBar } from './game/ecosystem.js';
import { OPENING_COMIC_ID, resolveEndingComicId } from './game/comic-map.js';
import { playComic, isComicOpen, showComicCover, hideComicCover } from './game/comics.js';
import { initLandscape, syncLandscapeChoices, clearLandscapeScene } from './game/landscape.js';
import { initAccusationCue } from './game/scrollcue.js';

let uiEpoch = 0;
let comicSequenceActive = false;

/**
 * Initialize the game — restore save if present, otherwise new run
 */
async function initGame(forceNew = false) {
    document.body.classList.remove('ending-active');

    if (forceNew) {
        startNewGame();
    } else if (!loadGame()) {
        startNewGame();
        forceNew = true;
    }

    if (gameState.gameOver) {
        setGamePlaying(false);
        stopMysteryMusic(true);
    } else {
        setGamePlaying(true);
        restartMysteryMusic(gameState.timeRemaining);
    }

    if (forceNew && !gameState.gameOver) {
        showComicCover();
    }

    await updateUI();

    if (forceNew && !gameState.gameOver) {
        comicSequenceActive = true;
        try {
            await playComic(OPENING_COMIC_ID);
        } finally {
            comicSequenceActive = false;
            hideComicCover();
        }
    }
}

/**
 * Update all UI elements
 */
async function updateUI() {
    const epoch = ++uiEpoch;

    if (!gameState.activeScenario) {
        showLoadingState();
        return;
    }
    
    updateStats();
    updateJournal();
    
    if (gameState.gameOver && gameState.ending) {
        clearLandscapeScene();
        clearSave();
        const comicId = resolveEndingComicId({
            ending: gameState.ending,
            scenarioId: gameState.activeScenario?.id || null,
            autopsyUnlocked: Boolean(gameState.autopsyUnlocked),
            cause: gameState.endingCause || null
        });
        if (comicId) {
            comicSequenceActive = true;
            showComicCover();
            let endingRendered = false;
            try {
                await playComic(comicId, {
                    beforeClose: () => {
                        renderEnding(gameState.ending);
                        endingRendered = true;
                    }
                });
            } finally {
                comicSequenceActive = false;
            }
            if (epoch !== uiEpoch) {
                return;
            }
            if (!endingRendered) {
                hideComicCover();
                renderEnding(gameState.ending);
            }
            return;
        }
        renderEnding(gameState.ending);
        return;
    }
    
    document.body.classList.toggle('accusation-active', gameState.phase === 'accusation' && !gameState.gameOver);
    if (gameState.phase === 'accusation') {
        const accusationData = getAccusationData();
        clearLandscapeScene();
        renderAccusationInterface(accusationData, handleAccusation);
        return;
    }
    
    const sceneData = getCurrentScene();
    if (sceneData) {
        renderScene(sceneData);
    } else {
        renderScene({
            name: 'Grand Hall',
            description: 'You stand in the grand hall of Blackthorn Manor. The storm rages outside, and you know there is no escape until morning. Charles Blackthorn lies dead in his study. Someone in this house is the killer.'
        });
    }
    
    const actions = getAvailableActions() || [];
    renderChoices(actions, handleAction);
    syncLandscapeChoices(gameState.currentLocation || 'grandHall', actions, handleAction);
}

function showLoadingState() {
    const narrative = document.getElementById('scene-narrative');
    const choicesContainer = document.getElementById('choices-container');
    
    if (narrative) {
        narrative.innerHTML = `
            <h2>Initializing Investigation...</h2>
            <p style="color: var(--text-muted);">Preparing the scene...</p>
        `;
    }
    
    if (choicesContainer) {
        choicesContainer.innerHTML = '<p style="color: var(--text-muted);">Loading...</p>';
    }
}

document.addEventListener('map-travel', (e) => {
    const roomId = e.detail && e.detail.roomId;
    if (gameState.gameOver || isComicOpen() || comicSequenceActive || isResultPanelOpen()) return;
    playSFX('sfx_door');
    if (quickTravel(roomId)) {
        saveGame();
        updateUI();
    }
});

function handleAction(action, sourceButton = null) {
    if (gameState.gameOver || isComicOpen() || comicSequenceActive) {
        return;
    }
    // Background choices are inert while a result panel is open
    if (isResultPanelOpen()) {
        return;
    }
    if (action.type === 'examine' || action.type === 'interrogate' || action.type === 'confront') {
        captureResultPanelOpener(sourceButton);
    }
    
    switch (action.type) {
        case 'navigate':
            playSFX('sfx_door');
            navigateToLocation(action.target);
            saveGame();
            updateUI();
            break;
            
        case 'examine': {
            playSFX('sfx_paper');
            const examineResult = examineObject(action.target);
            updateStats();
            if (examineResult) {
                if (examineResult.error) {
                    showExaminationResult(examineResult);
                } else {
                    showExaminationResult(examineResult);
                    saveGame();
                    updateUI();
                }
            } else {
                saveGame();
                updateUI();
            }
            break;
        }
            
        case 'confront': {
            // free: no time and no suspicion just to reopen the conversation
            showConfrontPicker(action.target, {
                onConfront: (suspectId, clueId) => {
                    const outcome = confrontSuspect(suspectId, clueId);
                    updateStats();
                    saveGame();
                    updateUI();
                    return outcome;
                }
            });
            break;
        }

        case 'interrogate': {
            const interrogateResult = interrogateSuspect(action.target);
            updateStats();
            if (interrogateResult) {
                showInterrogationResult(interrogateResult, {
                    onConfront: (suspectId, clueId) => {
                        const outcome = confrontSuspect(suspectId, clueId);
                        updateStats();
                        saveGame();
                        updateUI();
                        return outcome;
                    }
                });
                saveGame();
                updateUI();
            } else {
                saveGame();
                updateUI();
            }
            break;
        }
            
        case 'accuse':
            gameState.phase = 'accusation';
            saveGame();
            updateUI();
            break;
            
        default:
            console.warn('Unknown action type:', action.type);
    }
}

function handleAccusation(suspectId, weaponId) {
    if (isComicOpen() || comicSequenceActive) {
        return;
    }
    processAccusation(suspectId, weaponId);
    clearSave();
    updateUI();
}

function hideTitleScreen() {
    const titleScreen = document.getElementById('title-screen');
    if (titleScreen) {
        titleScreen.classList.add('hidden');
    }
    document.body.classList.remove('title-active');
}

function showTitleScreen() {
    const titleScreen = document.getElementById('title-screen');
    const continueBtn = document.getElementById('title-continue-btn');

    hideModal();
    document.body.classList.add('title-active');
    document.body.classList.remove('ending-active');

    if (titleScreen) {
        titleScreen.classList.remove('hidden');
    }

    if (continueBtn) {
        continueBtn.classList.toggle('hidden', !hasSave());
    }
}

async function enterPlay(forceNew) {
    hideTitleScreen();
    if (forceNew) {
        showComicCover();
    }
    unlockAndStartMysteryMusic();
    await initGame(forceNew);
}

function wireTitleScreen() {
    const beginBtn = document.getElementById('title-begin-btn');
    const continueBtn = document.getElementById('title-continue-btn');

    const overwriteModal = document.getElementById('overwrite-modal');
    const overwriteCancel = document.getElementById('overwrite-cancel');
    const overwriteConfirm = document.getElementById('overwrite-confirm');

    const closeOverwrite = () => { if (overwriteModal) overwriteModal.hidden = true; };

    if (overwriteCancel) overwriteCancel.addEventListener('click', closeOverwrite);
    if (overwriteConfirm) {
        overwriteConfirm.addEventListener('click', () => {
            closeOverwrite();
            enterPlay(true);
        });
    }
    if (overwriteModal) {
        overwriteModal.addEventListener('click', (e) => {
            if (e.target === overwriteModal) closeOverwrite();
        });
    }
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && overwriteModal && !overwriteModal.hidden) {
            closeOverwrite();
        }
    });

    if (beginBtn) {
        beginBtn.addEventListener('click', () => {
            if (hasSave() && overwriteModal) {
                overwriteModal.hidden = false;
                overwriteCancel?.focus();
                return;
            }
            enterPlay(true);
        });
    }

    // Touch safety net: if a finger lifts on a title button and the browser never delivers the
    // click (some emulators/overlays swallow it), activate the button ourselves, exactly once.
    [beginBtn, continueBtn].forEach((btn) => {
        if (!btn) return;
        let pending = null;
        btn.addEventListener('click', () => { if (pending) { clearTimeout(pending); pending = null; } });
        btn.addEventListener('pointerup', (e) => {
            if (e.pointerType === 'mouse' || e.button > 0) return;
            const r = btn.getBoundingClientRect();
            if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return;
            if (pending) clearTimeout(pending);
            pending = setTimeout(() => {
                pending = null;
                if (!btn.classList.contains('hidden') && !document.getElementById('title-screen')?.classList.contains('hidden')) btn.click();
            }, 350);
        });
    });

    if (continueBtn) {
        continueBtn.addEventListener('click', () => enterPlay(false));
        continueBtn.classList.toggle('hidden', !hasSave());
    }
}

window.addEventListener('gameStateChanged', () => {
    saveGame();
    updateUI();
});

window.addEventListener('playAgain', () => {
    setGamePlaying(false);
    stopMysteryMusic(true);
    showTitleScreen();
});

function startGame() {
    const narrative = document.getElementById('scene-narrative');
    const choicesContainer = document.getElementById('choices-container');
    const titleScreen = document.getElementById('title-screen');
    
    if (!narrative || !choicesContainer || !titleScreen) {
        setTimeout(startGame, 100);
        return;
    }
    
    try {
        document.documentElement.style.setProperty('--title-backdrop-url', `url('${assetUrl('/Grand Hall (Opening Scene).jpg')}')`);
        importSaveFromHash();
        bindSharedBar();
        maybeRenderHandoffBanner();
        initUI();
        initLandscape();
        initAccusationCue();
        wireTitleScreen();
        showTitleScreen();
    } catch (error) {
        console.error(error);
        hideTitleScreen();
        if (narrative) {
            narrative.innerHTML = `
                <div class="location">Grand Hall</div>
                <p>You stand in the grand hall of Blackthorn Manor. The storm rages outside, and you know there is no escape until morning. Charles Blackthorn lies dead in his study. Someone in this house is the killer.</p>
            `;
        }
    }
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
        startGame();
    });
} else {
    startGame();
}

export { initGame, updateUI };
