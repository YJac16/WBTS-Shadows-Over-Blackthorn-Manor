/**
 * UI Rendering System
 * 
 * Mobile-first UI with collapsible navigation.
 * Handles scene rendering, choices, journal, character profiles, and endings.
 */

import { gameState, isWeaponConsistentWithAutopsy } from './state.js';
import { getEnding, suspects } from './scenes.js';
import { getCluesSupporting, getCluesContradicting } from './clues.js';
import { getConfrontableClues, getSuspectBoard } from './deduction.js';
import { buildMapModel } from './map.js';
import { QUICK_TRAVEL_COST } from './logic.js';
import { getRoomBackgrounds, getAudioEnabled, setAudioEnabled, getVolume, setVolume, getImagePath, syncMysteryMusicTempo, stopMysteryMusic, setGamePlaying } from './media.js';

// UI State
let currentPanel = null;

/**
 * Eleanor portrait by role in the active scenario
 */
function getEleanorPortraitPath() {
    const scenario = gameState.activeScenario;
    const isCulprit = scenario?.culprit === 'eleanor';
    const profile = gameState.knownCharacters.eleanor;
    const hasMotive = profile?.motives?.length > 0;

    if (isCulprit && (hasMotive || gameState.interrogatedSuspects.has('eleanor'))) {
        return getImagePath('portrait_eleanor_defensive');
    }
    if (scenario?.causeOfDeath === 'poison' && !isCulprit) {
        return getImagePath('portrait_eleanor_shaken');
    }
    if (hasMotive) {
        return getImagePath('portrait_eleanor_defensive');
    }
    return getImagePath('portrait_eleanor_calm');
}

/**
 * Initialize UI
 */
export function initUI() {
    document.addEventListener('open-map', () => showMobilePanel('map'));
    // rotating between portrait and landscape swaps between the 4:3 picture and the panorama
    document.addEventListener('layout-mode-change', () => {
        const stageImage = document.getElementById('room-stage-image');
        if (!stageImage || !gameState.activeScenario) return;
        const list = getRoomBackgrounds(gameState.currentLocation || 'grandHall', document.body.classList.contains('ls') || document.body.classList.contains('pp'));
        if (list[0] && !stageImage.src.endsWith(list[0].split('/').slice(-1)[0])) {
            let next = 1;
            stageImage.onerror = () => { if (next < list.length) stageImage.src = list[next++]; };
            stageImage.src = list[0];
        }
    });
    // Desktop settings and panel triggers (including bottom menu items)
    document.querySelectorAll('[data-panel]').forEach(button => {
        button.addEventListener('click', (e) => {
            const panel = e.currentTarget.dataset.panel;
            if (panel) {
                closeBottomMenu();
                showMobilePanel(panel);
            }
        });
    });

    const menuToggle = document.getElementById('bottom-menu-toggle');
    const menuPanel = document.getElementById('bottom-menu-panel');
    if (menuToggle && menuPanel) {
        menuToggle.addEventListener('click', (e) => {
            e.stopPropagation();
            const open = menuPanel.hasAttribute('hidden');
            if (open) {
                openBottomMenu();
            } else {
                closeBottomMenu();
            }
        });

        document.addEventListener('click', (e) => {
            const menu = document.querySelector('.bottom-menu');
            if (!menu || menu.contains(e.target)) {
                return;
            }
            closeBottomMenu();
        });

        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                if (resultPanel.open) return;
                closeBottomMenu();
                hideMobilePanel();
            }
        });
    }
    
    const panelClose = document.getElementById('panel-close');
    const panelOverlay = document.getElementById('mobile-panel-overlay');
    
    if (panelClose) {
        panelClose.addEventListener('click', () => {
            hideMobilePanel();
        });
    }
    
    if (panelOverlay) {
        panelOverlay.addEventListener('click', (e) => {
            if (e.target === panelOverlay) {
                hideMobilePanel();
            }
        });
    }
}

function openBottomMenu() {
    const menuToggle = document.getElementById('bottom-menu-toggle');
    const menuPanel = document.getElementById('bottom-menu-panel');
    if (!menuToggle || !menuPanel) {
        return;
    }
    menuPanel.removeAttribute('hidden');
    menuToggle.setAttribute('aria-expanded', 'true');
    menuToggle.classList.add('is-open');
}

function closeBottomMenu() {
    const menuToggle = document.getElementById('bottom-menu-toggle');
    const menuPanel = document.getElementById('bottom-menu-panel');
    if (!menuToggle || !menuPanel) {
        return;
    }
    menuPanel.setAttribute('hidden', '');
    menuToggle.setAttribute('aria-expanded', 'false');
    menuToggle.classList.remove('is-open');
}

/**
 * Update game stats display
 */
export function updateStats() {
    // Update mobile nav stats
    const timeElement = document.getElementById('time-value');
    const suspicionElement = document.getElementById('suspicion-value');
    
    // Update desktop stats
    const timeElementDesktop = document.getElementById('time-value-desktop');
    const suspicionElementDesktop = document.getElementById('suspicion-value-desktop');
    
    const updateTimeElement = (element) => {
        if (element) {
            element.textContent = gameState.timeRemaining;
            
            // Add warning classes based on time remaining
            element.classList.remove('warning', 'danger');
            if (gameState.timeRemaining <= 3) {
                element.classList.add('danger');
            } else if (gameState.timeRemaining <= 6) {
                element.classList.add('warning');
            }
        }
    };
    
    const updateSuspicionElement = (element) => {
        if (element) {
            element.textContent = gameState.suspicion;
            
            // Add warning class for high suspicion
            element.classList.remove('high');
            if (gameState.suspicion >= 50) {
                element.classList.add('high');
            }
        }
    };
    
    updateTimeElement(timeElement);
    updateTimeElement(timeElementDesktop);
    updateSuspicionElement(suspicionElement);
    updateSuspicionElement(suspicionElementDesktop);

    // Soft mystery music speeds up at time <= 10
    if (!gameState.gameOver) {
        syncMysteryMusicTempo(gameState.timeRemaining);
    }
}

/**
 * Render current scene
 * @param {object} sceneData - Scene data from getCurrentScene()
 */
export function renderScene(sceneData) {
    const roomStage = document.getElementById('room-stage');
    const stageImage = document.getElementById('room-stage-image');
    const stageName = document.getElementById('room-stage-name');
    const narrative = document.getElementById('scene-narrative');
    const choicesEl = document.getElementById('choices-container');

    const locationName = sceneData?.name
        || sceneData?.location?.name
        || 'Grand Hall';
    const description = sceneData?.description
        || 'You stand in the grand hall of Blackthorn Manor. The storm rages outside, and you know there is no escape until morning. Charles Blackthorn lies dead in his study. Someone in this house is the killer.';
    const roomId = gameState.currentLocation || 'grandHall';
    const backgrounds = getRoomBackgrounds(roomId, document.body.classList.contains('ls') || document.body.classList.contains('pp'));
    const roomImage = backgrounds[0] || null;

    if (narrative) {
        narrative.classList.remove('staging', 'ending-scene');
        narrative.innerHTML = `<p>${description}</p>`;
    }
    if (choicesEl) {
        choicesEl.classList.remove('ending-actions');
    }

    if (roomStage && stageImage && stageName) {
        if (roomImage) {
            roomStage.classList.remove('is-hidden');
            roomStage.setAttribute('aria-hidden', 'false');
            // try each candidate in turn (webp, jpg, then the older registry picture)
            let next = 1;
            stageImage.onerror = () => {
                if (next < backgrounds.length) stageImage.src = backgrounds[next++];
            };
            stageImage.src = roomImage;
            stageImage.alt = locationName;
            stageName.textContent = locationName;
        } else {
            roomStage.classList.add('is-hidden');
            roomStage.setAttribute('aria-hidden', 'true');
            stageImage.removeAttribute('src');
            stageName.textContent = locationName;
        }
    }

    // Every new scene opens at the top of the single mobile scroll column
    const sceneScroll = document.getElementById('scene-scroll');
    if (sceneScroll) {
        // While a result panel is open in the same room, keep the saved scene position
        if (resultPanel.open && resultPanel.room === gameState.currentLocation) {
            sceneScroll.scrollTop = resultPanel.sceneScrollTop;
        } else {
            sceneScroll.scrollTop = 0;
        }
        updateMoreBelowCue(sceneScroll);
    }
}

/**
 * Mobile: toggle the soft bottom fade while there is more content below the fold.
 */
export function updateMoreBelowCue(sceneScroll = document.getElementById('scene-scroll')) {
    if (!sceneScroll) return;
    const more = sceneScroll.scrollHeight - sceneScroll.clientHeight - sceneScroll.scrollTop > 2;
    sceneScroll.classList.toggle('has-more-below', more);
}

if (typeof window !== 'undefined') {
    const bindMoreBelowCue = () => {
        const sceneScroll = document.getElementById('scene-scroll');
        if (!sceneScroll || sceneScroll.dataset.moreBelowBound) return;
        sceneScroll.dataset.moreBelowBound = '1';
        const update = () => updateMoreBelowCue(sceneScroll);
        sceneScroll.addEventListener('scroll', update, { passive: true });
        window.addEventListener('resize', update);
        if (typeof ResizeObserver !== 'undefined') {
            const ro = new ResizeObserver(update);
            ro.observe(sceneScroll);
            for (const child of sceneScroll.children) ro.observe(child);
        }
        if (typeof MutationObserver !== 'undefined') {
            new MutationObserver(update).observe(sceneScroll, { childList: true, subtree: true, characterData: true });
        }
        update();
    };
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', bindMoreBelowCue);
    } else {
        bindMoreBelowCue();
    }
}

/**
 * Render available choices/actions
 * @param {array} actions - Array of action objects
 * @param {function} onActionClick - Callback when action is clicked
 */
export function renderChoices(actions, onActionClick) {
    const choicesContainer = document.getElementById('choices-container');
    if (!choicesContainer) {
        return;
    }
    
    choicesContainer.innerHTML = '';
    
    if (!actions || actions.length === 0) {
        choicesContainer.innerHTML = '<p class="text-center">No actions available.</p>';
        return;
    }
    
    actions.forEach(action => {
        const button = document.createElement('button');
        button.className = 'choice-button';
        button.textContent = action.text;
        button.dataset.actionId = action.id;
        button.dataset.actionType = action.type;
        
        if (action.type === 'accuse') {
            button.classList.add('danger');
        }
        
        button.addEventListener('click', () => {
            if (!button.disabled && onActionClick) {
                onActionClick(action, button);
            }
        });
        
        choicesContainer.appendChild(button);
    });
}

/**
 * Update character names in mobile nav
 * @deprecated Bottom nav opens profiles panel directly
 */
function updateNavCharacters() {
    // no-op — characters live in the profiles panel
}

/**
 * Update journal display
 */
export function updateJournal() {
    const journalContent = document.getElementById('journal-content');
    if (journalContent) {
        updateJournalContent(journalContent);
    }
    
    if (currentPanel === 'journal') {
        const panelContent = document.getElementById('panel-content');
        if (panelContent) {
            panelContent.innerHTML = '<h2>Clue Journal</h2>';
            const mobileJournal = document.createElement('div');
            mobileJournal.className = 'journal-content';
            updateJournalContent(mobileJournal);
            panelContent.appendChild(mobileJournal);
        }
    }
    
    const menuBadge = document.getElementById('menu-clue-badge');
    if (menuBadge) {
        const count = gameState.journalEntries.length;
        menuBadge.textContent = String(count);
        menuBadge.hidden = count === 0;
    }
    updateProfilesSidebar();
}

/**
 * Update journal content element
 * @param {HTMLElement} container - Container element
 */
function escapeHtml(text) {
    return String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

/**
 * Per-suspect leads: what you have found that points at each person, motive and opportunity.
 * Deliberately shows no targets and no verdict. Every suspect you have met is listed in the same
 * order, and cleared items are struck through, so the board never says who did it.
 */
function suspectBoardHTML() {
    const rows = Object.values(suspects).map((suspect) => {
        const board = getSuspectBoard(suspect.id);
        const met = gameState.knownCharacters[suspect.id]?.unlocked;
        const hasItems = board.motive.items.length + board.opportunity.items.length > 0;
        if (!hasItems && !met) return '';
        const list = (kind, label) => {
            const b = board[kind];
            const items = b.items.map((i) => `<li class="${i.cleared ? 'cleared' : ''}">${escapeHtml(i.text)}${i.cleared ? ' <em>(cleared)</em>' : ''}</li>`).join('');
            const n = b.count;
            return `<div class="board-kind"><span class="board-label">${label}</span> <span class="board-count">${n === 0 ? 'no leads yet' : n === 1 ? '1 lead' : `${n} leads`}</span>${items ? `<ul>${items}</ul>` : ''}</div>`;
        };
        return `<div class="board-row" data-board-suspect="${suspect.id}">
            <div class="board-name">${escapeHtml(suspect.name)}</div>
            ${list('motive', 'Motive')}${list('opportunity', 'Opportunity')}
        </div>`;
    }).filter(Boolean).join('');
    if (!rows) return '';
    return `<div class="suspect-board"><h3 class="board-title">Suspects</h3>${rows}</div><h3 class="board-title">Clues</h3>`;
}

function updateJournalContent(container) {
    container.innerHTML = '';
    const boardHTML = suspectBoardHTML();
    if (boardHTML) {
        const boardWrap = document.createElement('div');
        boardWrap.innerHTML = boardHTML;
        while (boardWrap.firstChild) container.appendChild(boardWrap.firstChild);
    }
    
    if (gameState.journalEntries.length === 0) {
        container.innerHTML = '<p style="color: var(--text-muted); font-size: 0.9rem;">No clues discovered yet.</p>';
        return;
    }
    
    gameState.journalEntries.forEach((entry, index) => {
        const clueEntry = document.createElement('div');
        clueEntry.className = 'clue-entry';
        
        // Mark as new if it's the last entry
        if (index === gameState.journalEntries.length - 1) {
            clueEntry.classList.add('new');
        }
        
        clueEntry.innerHTML = `
            <div class="clue-title">${entry.title}</div>
            <div class="clue-text">${entry.text}</div>
        `;
        
        container.appendChild(clueEntry);
    });
    
    // Scroll to bottom to show newest clue
    container.scrollTop = container.scrollHeight;
}

/**
 * Show mobile panel
 * @param {string} panelName - Panel name ('journal', 'profiles', 'settings')
 * @param {string} suspectId - Optional suspect ID to show specific profile
 */
function showMobilePanel(panelName, suspectId = null) {
    currentPanel = panelName;
    const panelOverlay = document.getElementById('mobile-panel-overlay');
    const panelContent = document.getElementById('panel-content');
    
    if (!panelOverlay || !panelContent) {
        return;
    }
    
    panelOverlay.classList.remove('hidden');
    
    switch (panelName) {
        case 'journal':
            renderJournalPanel(panelContent);
            break;
        case 'profiles':
            renderProfilesPanel(panelContent, suspectId);
            break;
        case 'settings':
            renderSettingsPanel(panelContent);
            break;
        case 'map':
            renderMapPanel(panelContent);
            break;
    }
}

/**
 * Hide mobile panel
 */
function hideMobilePanel() {
    currentPanel = null;
    const panelOverlay = document.getElementById('mobile-panel-overlay');
    if (panelOverlay) {
        panelOverlay.classList.add('hidden');
    }
}

/**
 * Manor floor plan: tap a visited room to travel there for a flat cost.
 */
function renderMapPanel(container) {
    container.innerHTML = '<h2>Manor Map</h2>';
    const note = document.createElement('p');
    note.className = 'map-note';
    note.textContent = `Tap a room you have already visited to go straight there (${QUICK_TRAVEL_COST} time, however far).`;
    container.appendChild(note);

    const grid = document.createElement('div');
    grid.className = 'manor-map';
    grid.setAttribute('role', 'group');
    grid.setAttribute('aria-label', 'Manor floor plan');
    buildMapModel(gameState).forEach((room) => {
        const cell = document.createElement('button');
        cell.type = 'button';
        cell.className = `map-room map-room--${room.status}`;
        cell.dataset.roomId = room.id;
        cell.style.gridColumn = `${room.col} / span ${room.colSpan}`;
        cell.style.gridRow = String(room.row);
        const name = room.status === 'unknown' ? 'Unexplored' : room.name;
        const tally = room.status === 'unknown' ? '' : `<span class="map-room__tally">${room.tally.done}/${room.tally.total} searched</span>`;
        const tag = room.status === 'here' ? '<span class="map-room__tag">You are here</span>' : '';
        cell.innerHTML = `<span class="map-room__name">${escapeHtml(name)}</span>${tag}${tally}`;
        if (room.status !== 'visited') {
            cell.disabled = true;
            cell.setAttribute('aria-disabled', 'true');
        } else {
            cell.setAttribute('aria-label', `Travel to ${room.name} (${QUICK_TRAVEL_COST} time)`);
            cell.addEventListener('click', () => {
                hideMobilePanel();
                document.dispatchEvent(new CustomEvent('map-travel', { detail: { roomId: room.id } }));
            });
        }
        grid.appendChild(cell);
    });
    container.appendChild(grid);
}

/**
 * Render journal panel
 * @param {HTMLElement} container - Container element
 */
function renderJournalPanel(container) {
    container.innerHTML = '<h2>Clue Journal</h2>';
    const journalDiv = document.createElement('div');
    journalDiv.className = 'journal-content';
    updateJournalContent(journalDiv);
    container.appendChild(journalDiv);
}

/**
 * Update character profiles in desktop sidebar
 */
function updateProfilesSidebar() {
    const profilesContent = document.getElementById('profiles-content');
    if (!profilesContent) {
        return;
    }
    
    profilesContent.innerHTML = '';
    
    let hasUnlockedProfiles = false;
    
    Object.values(suspects).forEach(suspect => {
        // Validation: Profiles must be hidden until interaction
        const profile = gameState.knownCharacters[suspect.id];
        if (!profile || !profile.unlocked) {
            return; // Don't show locked profiles
        }
        
        hasUnlockedProfiles = true;
        
        const profileDiv = document.createElement('div');
        profileDiv.className = 'character-profile';
        
        // Get supporting/contradicting clues
        const supportingClues = getCluesSupporting(suspect.id);
        const contradictingClues = getCluesContradicting(suspect.id);
        
        // Get character portrait - Eleanor has emotional states
        let portraitImage = null;
        if (suspect.id === 'eleanor') {
            portraitImage = getEleanorPortraitPath();
        } else {
            portraitImage = getImagePath(`portrait_${suspect.id}`);
        }
        
        let profileHTML = `
            <div class="profile-header">
                ${portraitImage ? `<img src="${portraitImage}" alt="${suspect.name}" class="character-portrait" />` : ''}
                <h3>${suspect.name}</h3>
                <div class="profile-title">${suspect.title}</div>
                <div class="profile-role">${suspect.role}</div>
            </div>
            <div class="profile-description">${suspect.description}</div>
        `;
        
        if (profile.facts && profile.facts.length > 0) {
            profileHTML += '<div class="profile-section"><h4>Known Facts</h4><ul>';
            profile.facts.forEach(fact => {
                profileHTML += `<li>${fact}</li>`;
            });
            profileHTML += '</ul></div>';
        }
        
        {
            const board = getSuspectBoard(suspect.id);
            [['motive', 'Motive'], ['opportunity', 'Opportunity']].forEach(([kind, label]) => {
                if (board[kind].items.length === 0) return;
                profileHTML += `<div class="profile-section"><h4>${label} (${board[kind].count} ${board[kind].count === 1 ? 'lead' : 'leads'})</h4><ul>`;
                board[kind].items.forEach((i) => {
                    profileHTML += `<li class="${i.cleared ? 'cleared' : ''}">${escapeHtml(i.text)}${i.cleared ? ' <em>(cleared)</em>' : ''}</li>`;
                });
                profileHTML += '</ul></div>';
            });
        }
        
        if (profile.suspicious && profile.suspicious.length > 0) {
            profileHTML += '<div class="profile-section suspicious"><h4>Suspicious Behavior</h4><ul>';
            profile.suspicious.forEach(behavior => {
                profileHTML += `<li>${behavior}</li>`;
            });
            profileHTML += '</ul></div>';
        }
        
        if (supportingClues.length > 0) {
            profileHTML += `<div class="profile-section"><h4>Supporting Evidence (${supportingClues.length})</h4><p>Clues point to this suspect.</p></div>`;
        }
        
        if (contradictingClues.length > 0) {
            profileHTML += `<div class="profile-section contradicting"><h4>Contradicting Evidence (${contradictingClues.length})</h4><p>Some clues contradict this suspect's involvement.</p></div>`;
        }
        
        // Desktop sidebar: Create accordion
        const profileHeader = document.createElement('div');
        profileHeader.className = 'profile-accordion-header';
        profileHeader.innerHTML = `<span>${suspect.name}</span><span class="accordion-arrow">▼</span>`;
        
        const profileContent = document.createElement('div');
        profileContent.className = 'profile-accordion-content';
        profileContent.innerHTML = profileHTML;
        
        profileHeader.addEventListener('click', () => {
            profileContent.classList.toggle('expanded');
            const arrow = profileHeader.querySelector('.accordion-arrow');
            arrow.textContent = profileContent.classList.contains('expanded') ? '▲' : '▼';
        });
        
        profileDiv.appendChild(profileHeader);
        profileDiv.appendChild(profileContent);
        profilesContent.appendChild(profileDiv);
    });
    
    // Show message if no profiles unlocked
    if (!hasUnlockedProfiles) {
        profilesContent.innerHTML = '<p style="color: var(--text-muted); font-size: 0.9rem;">Interrogate suspects and examine objects to unlock character profiles.</p>';
    }
}

/**
 * Render character profiles panel
 * @param {HTMLElement} container - Container element
 * @param {string} suspectId - Optional specific suspect ID to show
 */
function renderProfilesPanel(container, suspectId = null) {
    container.innerHTML = '<h2>Character Profiles</h2>';
    
    const suspectsToShow = suspectId 
        ? [suspects[suspectId]].filter(Boolean)
        : Object.values(suspects);
    
    suspectsToShow.forEach(suspect => {
        // Validation: Profiles must be hidden until interaction
        const profile = gameState.knownCharacters[suspect.id];
        if (!profile || !profile.unlocked) {
            return; // Don't show locked profiles
        }
        
        const profileDiv = document.createElement('div');
        profileDiv.className = 'character-profile';
        profileDiv.dataset.suspectId = suspect.id;
        
        // Get supporting/contradicting clues
        const supportingClues = getCluesSupporting(suspect.id);
        const contradictingClues = getCluesContradicting(suspect.id);
        
        // Get character portrait - Eleanor has emotional states
        let portraitImage = null;
        if (suspect.id === 'eleanor') {
            portraitImage = getEleanorPortraitPath();
        } else {
            portraitImage = getImagePath(`portrait_${suspect.id}`);
        }
        
        let profileHTML = `
            <div class="profile-header">
                ${portraitImage ? `<img src="${portraitImage}" alt="${suspect.name}" class="character-portrait" />` : ''}
                <h3>${suspect.name}</h3>
                <div class="profile-title">${suspect.title}</div>
                <div class="profile-role">${suspect.role}</div>
            </div>
            <div class="profile-description">${suspect.description}</div>
        `;
        
        if (profile.facts && profile.facts.length > 0) {
            profileHTML += '<div class="profile-section"><h4>Known Facts</h4><ul>';
            profile.facts.forEach(fact => {
                profileHTML += `<li>${fact}</li>`;
            });
            profileHTML += '</ul></div>';
        }
        
        {
            const board = getSuspectBoard(suspect.id);
            [['motive', 'Motive'], ['opportunity', 'Opportunity']].forEach(([kind, label]) => {
                if (board[kind].items.length === 0) return;
                profileHTML += `<div class="profile-section"><h4>${label} (${Math.min(board[kind].count, board[kind].needed)}/${board[kind].needed})</h4><ul>`;
                board[kind].items.forEach((i) => {
                    profileHTML += `<li class="${i.cleared ? 'cleared' : ''}">${escapeHtml(i.text)}${i.cleared ? ' <em>(cleared)</em>' : ''}</li>`;
                });
                profileHTML += '</ul></div>';
            });
        }
        
        if (profile.suspicious && profile.suspicious.length > 0) {
            profileHTML += '<div class="profile-section suspicious"><h4>Suspicious Behavior</h4><ul>';
            profile.suspicious.forEach(behavior => {
                profileHTML += `<li>${behavior}</li>`;
            });
            profileHTML += '</ul></div>';
        }
        
        if (supportingClues.length > 0) {
            profileHTML += `<div class="profile-section"><h4>Supporting Evidence (${supportingClues.length})</h4><p>Clues point to this suspect.</p></div>`;
        }
        
        if (contradictingClues.length > 0) {
            profileHTML += `<div class="profile-section contradicting"><h4>Contradicting Evidence (${contradictingClues.length})</h4><p>Some clues contradict this suspect's involvement.</p></div>`;
        }
        
        // Check if this is desktop sidebar (not mobile panel)
        const isDesktopSidebar = container.id === 'profiles-content';
        const isDesktop = window.innerWidth > 768;
        
        if (isDesktopSidebar && isDesktop) {
            // Desktop sidebar: Create accordion
            const profileHeader = document.createElement('div');
            profileHeader.className = 'profile-accordion-header';
            profileHeader.innerHTML = `<span>${suspect.name}</span><span class="accordion-arrow">▼</span>`;
            
            const profileContent = document.createElement('div');
            profileContent.className = 'profile-accordion-content';
            profileContent.innerHTML = profileHTML;
            
            profileHeader.addEventListener('click', () => {
                profileContent.classList.toggle('expanded');
                const arrow = profileHeader.querySelector('.accordion-arrow');
                arrow.textContent = profileContent.classList.contains('expanded') ? '▲' : '▼';
            });
            
            profileDiv.appendChild(profileHeader);
            profileDiv.appendChild(profileContent);
        } else {
            // Mobile panel or single profile: show directly
            profileDiv.innerHTML = profileHTML;
        }
        
        container.appendChild(profileDiv);
    });
    
    // Show message if no profiles unlocked
    if (container.children.length === 1) {
        container.innerHTML += '<p style="color: var(--text-muted); margin-top: 2rem;">Interrogate suspects and examine objects to unlock character profiles.</p>';
    }
}

/**
 * Render settings panel
 * @param {HTMLElement} container - Container element
 */
function renderSettingsPanel(container) {
    const audioEnabled = getAudioEnabled();
    const volumePct = Math.round(getVolume() * 100);
    
    container.innerHTML = `
        <h2>Settings</h2>
        <div class="settings-section">
            <label class="settings-toggle">
                <input type="checkbox" id="audio-toggle" ${audioEnabled ? 'checked' : ''}>
                <span>Enable Audio</span>
            </label>
            <p class="settings-note">Turn sound off completely, or adjust volume below.</p>
        </div>
        <div class="settings-section">
            <label class="settings-volume" for="volume-slider">
                <span>Volume</span>
                <span id="volume-value">${volumePct}%</span>
            </label>
            <input type="range" id="volume-slider" min="0" max="100" value="${volumePct}" ${audioEnabled ? '' : 'disabled'}>
        </div>
    `;
    
    const audioToggle = document.getElementById('audio-toggle');
    const volumeSlider = document.getElementById('volume-slider');
    const volumeValue = document.getElementById('volume-value');

    if (audioToggle) {
        audioToggle.addEventListener('change', (e) => {
            setAudioEnabled(e.target.checked);
            if (volumeSlider) {
                volumeSlider.disabled = !e.target.checked;
            }
        });
    }

    if (volumeSlider) {
        volumeSlider.addEventListener('input', (e) => {
            const pct = Number(e.target.value);
            setVolume(pct / 100);
            if (volumeValue) {
                volumeValue.textContent = `${pct}%`;
            }
        });
    }
}

/* ===== Result panel (examination + conversation) ===== */

const resultPanel = {
    open: false,
    sceneScrollTop: 0,
    windowScrollY: 0,
    room: null,
    opener: null,
    openerActionId: null,
    openerActionType: null,
    inertSaved: []
};
let pendingOpener = null;
let resultPanelListenersBound = false;

export function isResultPanelOpen() {
    return resultPanel.open;
}

/**
 * Remember the choice button that opened the next result panel, plus scroll positions.
 * Called before the game action runs (updateUI re-renders and resets scroll afterwards).
 */
export function captureResultPanelOpener(button = null) {
    if (resultPanel.open) return;
    const sceneScroll = document.getElementById('scene-scroll');
    pendingOpener = {
        button,
        actionId: button?.dataset?.actionId ?? null,
        actionType: button?.dataset?.actionType ?? null,
        sceneScrollTop: sceneScroll ? sceneScroll.scrollTop : 0,
        windowScrollY: window.scrollY,
        room: gameState.currentLocation
    };
}

function currentRoomName() {
    const name = document.getElementById('room-stage-name')?.textContent?.trim();
    return name || '';
}

function setBackgroundInert(on) {
    const overlay = document.getElementById('modal-overlay');
    if (!overlay) return;
    if (on) {
        resultPanel.inertSaved = [];
        let node = overlay;
        while (node && node !== document.body && node.parentElement) {
            const parent = node.parentElement;
            for (const sib of Array.from(parent.children)) {
                if (sib === node || sib.tagName === 'SCRIPT') continue;
                resultPanel.inertSaved.push({
                    el: sib,
                    inert: sib.hasAttribute('inert'),
                    ariaHidden: sib.getAttribute('aria-hidden')
                });
                if (sib.contains(document.activeElement) && typeof document.activeElement.blur === 'function') {
                    document.activeElement.blur(); // aria-hidden must not land on a focused element
                }
                sib.setAttribute('inert', '');
                sib.setAttribute('aria-hidden', 'true');
            }
            node = parent;
        }
    } else {
        for (const saved of resultPanel.inertSaved) {
            if (!saved.inert) saved.el.removeAttribute('inert');
            if (saved.ariaHidden === null) saved.el.removeAttribute('aria-hidden');
            else saved.el.setAttribute('aria-hidden', saved.ariaHidden);
        }
        resultPanel.inertSaved = [];
    }
}

function updatePanelMoreCue() {
    const content = document.getElementById('modal-content');
    const text = document.getElementById('modal-text');
    if (!content || !text) return;
    const more = resultPanel.open && text.scrollHeight - text.clientHeight - text.scrollTop > 2;
    content.classList.toggle('has-more', more);
}

function updatePanelMetrics() {
    const overlay = document.getElementById('modal-overlay');
    if (!overlay || !resultPanel.open) return;
    if (!window.matchMedia('(max-width: 768px)').matches) return;
    const bar = document.querySelector('.athariq-bar');
    const stage = document.getElementById('room-stage');
    const hud = document.querySelector('.mobile-bottom-bar');
    const barBottom = bar ? bar.getBoundingClientRect().bottom : 44;
    let top = barBottom;
    if (stage && !stage.classList.contains('is-hidden') && getComputedStyle(stage).display !== 'none') {
        top = Math.max(top, stage.getBoundingClientRect().bottom);
    }
    const hudVisible = hud && getComputedStyle(hud).display !== 'none';
    const bottomSpace = hudVisible ? Math.max(0, window.innerHeight - hud.getBoundingClientRect().top) : 0;
    overlay.style.setProperty('--xp-top-px', `${Math.round(top + 8)}px`);
    overlay.style.setProperty('--xp-bottom-px', `${Math.round(bottomSpace + 10)}px`);
    updatePanelMoreCue();
}

function panelFocusables() {
    const content = document.getElementById('modal-content');
    if (!content) return [];
    return Array.from(content.querySelectorAll('button, [href], [tabindex]:not([tabindex="-1"]), input, select, textarea'))
        .filter(el => !el.disabled && el.offsetParent !== null);
}

function bindResultPanelListeners() {
    if (resultPanelListenersBound) return;
    resultPanelListenersBound = true;
    const overlay = document.getElementById('modal-overlay');
    const text = document.getElementById('modal-text');

    text?.addEventListener('scroll', updatePanelMoreCue, { passive: true });
    text?.addEventListener('load', updatePanelMoreCue, true);
    text?.addEventListener('error', updatePanelMoreCue, true);
    if (typeof ResizeObserver !== 'undefined' && text) {
        const ro = new ResizeObserver(() => updatePanelMoreCue());
        ro.observe(text);
        for (const child of Array.from(text.children)) ro.observe(child);
    }
    window.addEventListener('resize', updatePanelMetrics);
    window.addEventListener('orientationchange', updatePanelMetrics);

    const blockBackgroundScroll = (e) => {
        if (!resultPanel.open) return;
        if (e.type === 'touchmove' && e.touches && e.touches.length > 1) return; // keep pinch zoom
        const t = e.target;
        if (text && (t === text || text.contains(t))) return;
        if (e.cancelable) e.preventDefault();
    };
    document.addEventListener('wheel', blockBackgroundScroll, { passive: false });
    document.addEventListener('touchmove', blockBackgroundScroll, { passive: false });

    // Backdrop taps never close the panel
    overlay?.addEventListener('click', (e) => {
        if (resultPanel.open && e.target === overlay) e.stopPropagation();
    });

    document.addEventListener('keydown', (e) => {
        if (!resultPanel.open) return;
        if (e.key === 'Escape') {
            e.preventDefault();
            e.stopImmediatePropagation();
            return;
        }
        if (e.key !== 'Tab') return;
        const items = panelFocusables();
        const content = document.getElementById('modal-content');
        if (items.length === 0) {
            e.preventDefault();
            content?.focus({ preventScroll: true });
            return;
        }
        const first = items[0];
        const last = items[items.length - 1];
        const active = document.activeElement;
        if (e.shiftKey && (active === first || active === content || !content.contains(active))) {
            e.preventDefault();
            last.focus({ preventScroll: true });
        } else if (!e.shiftKey && (active === last || !content.contains(active))) {
            e.preventDefault();
            first.focus({ preventScroll: true });
        }
    }, true);

    document.addEventListener('focusin', (e) => {
        if (!resultPanel.open) return;
        const content = document.getElementById('modal-content');
        if (content && !content.contains(e.target)) {
            content.focus({ preventScroll: true });
        }
    });

    const sceneScroll = document.getElementById('scene-scroll');
    sceneScroll?.addEventListener('scroll', () => {
        if (resultPanel.open && resultPanel.room === gameState.currentLocation &&
            sceneScroll.scrollTop !== resultPanel.sceneScrollTop) {
            sceneScroll.scrollTop = resultPanel.sceneScrollTop;
        }
    }, { passive: true });
}

function resetPanelScroll() {
    const content = document.getElementById('modal-content');
    const text = document.getElementById('modal-text');
    if (text) text.scrollTop = 0;
    if (content) content.scrollTop = 0;
}

/**
 * Open the shared result panel.
 * @param {object} opts
 * @param {'examination'|'conversation'} opts.kind
 * @param {string|null} opts.image
 * @param {string} opts.alt
 * @param {string} opts.title - header label ("Examination" / "Conversation")
 * @param {string} opts.heading - object heading or speaker name
 * @param {Array<{heading?: string, text: string, italic?: boolean}>} opts.sections
 * @param {string} opts.continueText
 */
export function showResultPanel({ kind = 'examination', image = null, alt = '', heading = '', sections = [], continueText = 'Continue', extraActions = [], choices = [] } = {}) {
    const overlay = document.getElementById('modal-overlay');
    const content = document.getElementById('modal-content');
    const text = document.getElementById('modal-text');
    const actions = document.getElementById('modal-actions');
    const titleEl = document.getElementById('modal-title');
    const roomEl = document.getElementById('modal-room');
    if (!overlay || !content || !text || !actions) return;

    bindResultPanelListeners();

    const alreadyOpen = resultPanel.open;
    if (!alreadyOpen) {
        const snap = pendingOpener || {};
        const sceneScroll = document.getElementById('scene-scroll');
        resultPanel.sceneScrollTop = snap.sceneScrollTop ?? (sceneScroll ? sceneScroll.scrollTop : 0);
        resultPanel.windowScrollY = snap.windowScrollY ?? window.scrollY;
        resultPanel.room = snap.room ?? gameState.currentLocation;
        resultPanel.opener = snap.button || (document.activeElement !== document.body ? document.activeElement : null);
        resultPanel.openerActionId = snap.actionId ?? resultPanel.opener?.dataset?.actionId ?? null;
        resultPanel.openerActionType = snap.actionType ?? resultPanel.opener?.dataset?.actionType ?? null;
    }
    pendingOpener = null;

    // Reset any state left by a previous panel
    content.classList.remove('has-more', 'examination-result', 'conversation-result');
    content.classList.add(`${kind}-result`);
    text.replaceChildren();

    if (titleEl) titleEl.textContent = kind === 'conversation' ? 'Conversation' : 'Examination';
    if (roomEl) roomEl.textContent = currentRoomName();

    const makeSection = (section) => {
        const wrap = document.createElement('div');
        wrap.className = 'examination-section';
        if (section.heading) {
            const h = document.createElement('div');
            h.className = kind === 'conversation' ? 'dialogue-speaker' : 'examination-heading';
            h.textContent = section.heading;
            wrap.appendChild(h);
        }
        const p = document.createElement('div');
        p.className = kind === 'conversation' ? 'dialogue-text' : 'examination-text';
        p.textContent = section.text || '';
        wrap.appendChild(p);
        return wrap;
    };

    const rest = [...sections];
    if (image || heading) {
        const intro = document.createElement('div');
        intro.className = 'result-intro';
        if (image) {
            const img = document.createElement('img');
            img.src = image;
            img.alt = alt || heading || '';
            img.className = kind === 'conversation' ? 'character-portrait-modal' : 'examination-image';
            img.addEventListener('load', updatePanelMoreCue);
            img.addEventListener('error', () => {
                img.remove();
                updatePanelMoreCue();
            });
            intro.appendChild(img);
        }
        const first = rest.shift();
        const titleWrap = document.createElement('div');
        titleWrap.className = 'result-intro-text';
        if (heading) {
            const h = document.createElement('div');
            h.className = 'result-title';
            h.textContent = heading;
            titleWrap.appendChild(h);
        }
        if (first) {
            const p = document.createElement('div');
            p.className = kind === 'conversation' ? 'dialogue-text' : 'examination-text';
            p.textContent = first.text || '';
            titleWrap.appendChild(p);
        }
        intro.appendChild(titleWrap);
        text.appendChild(intro);
        if (first?.heading && first.heading !== heading) {
            // keep a distinct section heading if it differs from the intro heading
        }
    } else if (rest.length > 0 && heading) {
        rest[0] = { ...rest[0], heading: rest[0].heading || heading };
    }
    for (const section of rest) {
        if (kind === 'conversation' && !section.heading) {
            const p = document.createElement('div');
            p.className = 'dialogue-text';
            p.textContent = section.text || '';
            text.appendChild(p);
        } else {
            text.appendChild(makeSection(section));
        }
    }

    if (choices.length > 0) {
        const list = document.createElement('div');
        list.className = 'result-choices';
        choices.forEach((c) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'choice-button result-choice';
            b.textContent = c.label;
            b.addEventListener('click', c.onClick);
            list.appendChild(b);
        });
        text.appendChild(list);
    }

    actions.replaceChildren();
    extraActions.forEach((a) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'choice-button result-extra';
        b.textContent = a.label;
        b.addEventListener('click', a.onClick);
        actions.appendChild(b);
    });
    const continueButton = document.createElement('button');
    continueButton.type = 'button';
    continueButton.className = 'choice-button result-continue';
    continueButton.textContent = continueText;
    continueButton.addEventListener('click', () => hideModal());
    actions.appendChild(continueButton);

    content.setAttribute('role', 'dialog');
    content.setAttribute('aria-modal', 'true');
    content.setAttribute('aria-labelledby', 'modal-title');
    content.setAttribute('aria-describedby', 'modal-text');
    content.setAttribute('tabindex', '-1');
    text.setAttribute('role', 'region');
    text.setAttribute('tabindex', '0');
    text.setAttribute('aria-label', 'Panel text');

    overlay.classList.add('result-open');
    overlay.classList.remove('hidden');
    resultPanel.open = true;
    document.body.classList.add('result-panel-locked');
    if (!alreadyOpen) setBackgroundInert(true);

    resetPanelScroll();
    updatePanelMetrics();
    content.focus({ preventScroll: true });
    requestAnimationFrame(() => {
        if (!resultPanel.open) return;
        resetPanelScroll();
        updatePanelMetrics();
    });
}

/**
 * Show modal dialog (compatibility wrapper around the shared result panel).
 */
export function showModal(text, actions = []) {
    const label = actions[0]?.text || 'Continue';
    showResultPanel({
        kind: 'examination',
        heading: '',
        sections: [{ text: typeof text === 'string' ? text.replace(/<[^>]*>/g, '') : String(text ?? '') }],
        continueText: label === 'Understood' ? 'Continue' : label
    });
    // Preserve custom callbacks by wrapping Continue
    const btn = document.querySelector('#modal-actions .result-continue');
    const cb = actions[0]?.onClick;
    if (btn && cb) btn.addEventListener('click', () => cb());
}

function findChoiceButton(actionId, actionType) {
    if (!actionId) return null;
    const matches = Array.from(document.querySelectorAll('#choices-container .choice-button, #hotspot-layer .hotspot, #room-nav .choice-button')).filter(btn =>
        btn.dataset.actionId === actionId && (!actionType || btn.dataset.actionType === actionType));
    // Prefer one that is actually shown (a hotspot-covered choice button is hidden in landscape)
    return matches.find(btn => btn.offsetParent !== null) || matches[0] || null;
}

/**
 * Hide modal dialog / result panel (idempotent)
 */
export function hideModal() {
    const overlay = document.getElementById('modal-overlay');
    if (!overlay) return;
    const wasOpen = resultPanel.open;
    overlay.classList.add('hidden');
    overlay.classList.remove('result-open');
    document.getElementById('modal-content')?.classList.remove('has-more');
    document.body.classList.remove('result-panel-locked');
    if (!wasOpen) return;

    resultPanel.open = false;
    setBackgroundInert(false);

    const sceneScroll = document.getElementById('scene-scroll');
    const sameRoom = resultPanel.room === gameState.currentLocation;
    const replaced = gameState.gameOver || document.body.classList.contains('ending-active') ||
        document.body.classList.contains('title-active');

    if (!replaced && sameRoom && sceneScroll) {
        sceneScroll.scrollTop = resultPanel.sceneScrollTop;
        window.scrollTo(0, resultPanel.windowScrollY);
    }

    let target = null;
    if (replaced) {
        target = document.querySelector('.play-again-button') || document.getElementById('title-begin-btn');
    } else {
        if (resultPanel.opener && resultPanel.opener.isConnected && resultPanel.opener.closest('#choices-container, #hotspot-layer, #room-nav')) {
            target = resultPanel.opener;
        }
        if (!target) target = findChoiceButton(resultPanel.openerActionId, resultPanel.openerActionType);
        if (!target) target = document.querySelector('#choices-container .choice-button:not(.is-hotspot-covered), #room-nav .choice-button');
    }
    target?.focus({ preventScroll: true });

    if (!replaced && sameRoom && sceneScroll) {
        sceneScroll.scrollTop = resultPanel.sceneScrollTop;
    }
    resultPanel.opener = null;
}

/**
 * Ending text is stored with **bold** markers; show them as bold, wording untouched.
 */
function formatEndingText(text) {
    return String(text).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
}

/**
 * Show a cue while the ending text has more below the fold.
 */
let endingCueResizeBound = false;
function bindEndingMoreCue(narrative) {
    const update = () => {
        const more = narrative.scrollHeight - narrative.clientHeight - narrative.scrollTop > 4;
        narrative.classList.toggle('has-more-below', more);
    };
    narrative.onscroll = update;
    // the layout can settle after a resize or rotation: re-measure whenever the box or its text changes size
    if (typeof ResizeObserver !== 'undefined') {
        if (narrative._endingCueObserver) narrative._endingCueObserver.disconnect();
        narrative._endingCueObserver = new ResizeObserver(update);
        narrative._endingCueObserver.observe(narrative);
        const body = narrative.querySelector('.ending-text');
        if (body) narrative._endingCueObserver.observe(body);
    }
    narrative.querySelectorAll('img').forEach((img) => img.addEventListener('load', update));
    if (!endingCueResizeBound) {
        endingCueResizeBound = true;
        window.addEventListener('resize', () => {
            const el = document.querySelector('#scene-narrative.ending-scene');
            if (el && typeof el.onscroll === 'function') el.onscroll();
        });
    }
    requestAnimationFrame(update);
    setTimeout(update, 300);
}

/**
 * Render ending
 * @param {string} endingId - ID of the ending
 */
export function renderEnding(endingId) {
    let ending = getEnding(endingId);
    if (endingId === 'timeout' && gameState.endingCause === 'suspicion') {
        // same ending slot (and comic) as running out of time, but the message says what happened
        ending = {
            title: 'Too Many Questions',
            text: `You have pried into every corner of Blackthorn Manor, and someone has noticed. A step sounds behind you in the dark hallway, too soft to be the storm.

You turn too late. The killer will not let you carry the truth out of this house.

The storm rages on, and Blackthorn Manor keeps its secrets.

**GAME OVER: Noticed**`
        };
    }
    if (!ending) {
        return;
    }

    setGamePlaying(false);
    stopMysteryMusic(true);
    document.body.classList.add('ending-active');
    hideModal();
    
    const roomStage = document.getElementById('room-stage');
    const narrative = document.getElementById('scene-narrative');
    const choicesContainer = document.getElementById('choices-container');
    
    let endingImage = null;
    if (endingId === 'true') {
        endingImage = getImagePath('ending_success');
    } else if (endingId === 'timeout' || endingId === 'false' || endingId === 'partial' || endingId === 'false_weapon_type') {
        endingImage = getImagePath('ending_failure');
    }

    if (roomStage) {
        roomStage.classList.add('is-hidden');
    }
    
    if (narrative) {
        narrative.classList.remove('staging');
        narrative.classList.add('ending-scene');
        narrative.innerHTML = `
            ${endingImage ? `<img src="${endingImage}" alt="${ending.title}" class="ending-image" />` : ''}
            <h2>${ending.title}</h2>
            <div class="ending-text" style="white-space: pre-line; line-height: 1.8;">${formatEndingText(ending.text)}</div>
            <div class="ending-more-cue" aria-hidden="true">Scroll for more \u2193</div>
        `;
        narrative.scrollTop = 0;
        bindEndingMoreCue(narrative);
    }
    
    if (choicesContainer) {
        const playAgainButton = document.createElement('button');
        playAgainButton.className = 'choice-button play-again-button';
        playAgainButton.textContent = 'Play Again';
        playAgainButton.addEventListener('click', () => {
            document.body.classList.remove('ending-active');
            window.dispatchEvent(new CustomEvent('playAgain'));
        });
        choicesContainer.innerHTML = '';
        choicesContainer.classList.add('ending-actions');
        choicesContainer.appendChild(playAgainButton);
    }
    
    // Ending chrome is handled via body.ending-active in CSS (avoids inline display fights)
}

/**
 * Render accusation interface
 * @param {object} accusationData - Data from getAccusationData()
 * @param {function} onAccuse - Callback when accusation is made
 */
export function renderAccusationInterface(accusationData, onAccuse) {
    const roomStage = document.getElementById('room-stage');
    const narrative = document.getElementById('scene-narrative');
    const choicesContainer = document.getElementById('choices-container');
    
    if (!narrative || !choicesContainer) {
        return;
    }

    if (roomStage) {
        roomStage.classList.add('is-hidden');
    }
    
    narrative.classList.remove('staging');
    narrative.innerHTML = `
        <h2>Make Your Accusation</h2>
        <p>The time has come. You must name the killer and the weapon they used.</p>
        <p style="color: var(--text-muted); font-style: italic;">Choose carefully. There are no second chances.</p>
    `;
    
    choicesContainer.innerHTML = '';
    
    // Create suspect selection
    const suspectSection = document.createElement('div');
    suspectSection.className = 'accuse-options';
    suspectSection.innerHTML = '<h3 style="margin-bottom: 1rem; font-size: 1.1rem;">Who is the murderer?</h3>';
    
    accusationData.suspects.forEach(suspect => {
        const button = document.createElement('button');
        button.className = 'choice-button';
        button.textContent = `${suspect.name} - ${suspect.title}`;
        button.dataset.suspectId = suspect.id;
        button.addEventListener('click', () => {
            // Remove previous selection
            document.querySelectorAll('[data-suspect-id]').forEach(btn => {
                btn.classList.remove('selected');
            });
            button.classList.add('selected');
            gameState.accusation.suspect = suspect.id;
            checkAccusationReady(onAccuse);
        });
        suspectSection.appendChild(button);
    });
    
    choicesContainer.appendChild(suspectSection);
    
    // Create weapon selection
    const weaponSection = document.createElement('div');
    weaponSection.className = 'accuse-options';
    weaponSection.innerHTML = '<h3 style="margin: 1.5rem 0 1rem 0; font-size: 1.1rem;">What was the murder weapon?</h3>';
    
    if (accusationData.weapons.length === 0) {
        weaponSection.innerHTML += '<p style="color: var(--text-muted); font-style: italic; margin-bottom: 1rem;">You have not discovered any weapons yet. Continue investigating to find evidence of the murder weapon.</p>';
    } else {
        accusationData.weapons.forEach(weapon => {
            const button = document.createElement('button');
            button.className = 'choice-button';
            
            // Check if weapon is consistent with autopsy (if autopsy is unlocked)
            let weaponText = `${weapon.name} - ${weapon.description}`;
            let isInconsistent = false;
            
            if (gameState.autopsyUnlocked) {
                const consistent = isWeaponConsistentWithAutopsy(weapon.id);
                if (!consistent) {
                    weaponText += ' ⚠️ INCONSISTENT WITH AUTOPSY';
                    isInconsistent = true;
                    button.classList.add('danger');
                }
            }
            
            button.textContent = weaponText;
            button.dataset.weaponId = weapon.id;
            button.addEventListener('click', () => {
                // Remove previous selection
                document.querySelectorAll('[data-weapon-id]').forEach(btn => {
                    btn.classList.remove('selected');
                });
                button.classList.add('selected');
                gameState.accusation.weapon = weapon.id;
                
                // Show warning if inconsistent
                if (isInconsistent) {
                    const warning = document.createElement('p');
                    warning.style.color = 'var(--danger-subtle)';
                    warning.style.fontStyle = 'italic';
                    warning.style.marginTop = '0.5rem';
                    warning.textContent = 'Warning: This weapon does not match the autopsy report. Your accusation will fail.';
                    weaponSection.appendChild(warning);
                    setTimeout(() => warning.remove(), 5000);
                }
                
                checkAccusationReady(onAccuse);
            });
            weaponSection.appendChild(button);
        });
    }
    
    choicesContainer.appendChild(weaponSection);
    
    // Final accusation button (initially disabled)
    const finalButton = document.createElement('button');
    finalButton.className = 'choice-button danger';
    finalButton.textContent = 'Make Final Accusation';
    finalButton.id = 'final-accusation-btn';
    finalButton.disabled = true;
    finalButton.style.marginTop = '1.5rem';
    finalButton.addEventListener('click', () => {
        if (gameState.accusation.suspect && gameState.accusation.weapon) {
            // Show confirmation if weapon is inconsistent with autopsy
            if (gameState.autopsyUnlocked && !isWeaponConsistentWithAutopsy(gameState.accusation.weapon)) {
                const confirm = window.confirm(
                    'WARNING: This weapon is inconsistent with the autopsy report. Your accusation will fail.\n\n' +
                    'Are you sure you want to proceed?'
                );
                if (!confirm) {
                    return;
                }
            }
            
            onAccuse(gameState.accusation.suspect, gameState.accusation.weapon);
        }
    });
    choicesContainer.appendChild(finalButton);
    
    // Go Back button
    const goBackButton = document.createElement('button');
    goBackButton.className = 'choice-button';
    goBackButton.textContent = 'Go Back to Investigation';
    goBackButton.style.marginTop = '1rem';
    goBackButton.addEventListener('click', () => {
        // Reset accusation phase and selections
        gameState.phase = 'investigation';
        gameState.accusation.suspect = null;
        gameState.accusation.weapon = null;
        // Trigger UI update by dispatching a custom event
        window.dispatchEvent(new CustomEvent('gameStateChanged'));
    });
    choicesContainer.appendChild(goBackButton);
}

/**
 * Check if accusation is ready and enable final button
 * @param {function} onAccuse - Callback function
 */
function checkAccusationReady(onAccuse) {
    const finalButton = document.getElementById('final-accusation-btn');
    if (finalButton && gameState.accusation.suspect && gameState.accusation.weapon) {
        finalButton.disabled = false;
    }
}

/**
 * Show examination result
 * @param {object} result - Result from examineObject()
 */
/** Journal sections for clues found by this search (shown in the dialog as well as the Journal). */
function newClueSections(result) {
    const out = [];
    const clue = result.clue;
    if (clue && result.clueIsNew && clue.id !== 'body_examination') {
        out.push({ heading: `Journal: ${clue.title}`, text: clue.text });
    }
    (result.extraClues || []).forEach((c) => out.push({ heading: `Journal: ${c.title}`, text: c.text }));
    return out;
}

export function showExaminationResult(result) {
    if (!result) return;
    if (result.error) {
        showResultPanel({
            kind: 'examination',
            heading: '',
            sections: [{ text: result.error }],
            continueText: 'Continue'
        });
        return;
    }

    const objectId = result.objectId || null;
    const name = result.name || '';
    const isBody = objectId ? objectId === 'body'
        : (name === "Charles Blackthorn's Body" || name.toLowerCase().includes('body'));
    const isPortrait = objectId ? objectId === 'portrait'
        : (name === 'Family Portrait' || name.toLowerCase().includes('portrait'));

    // Body first: the body never presents a weapon
    if (isBody) {
        const autopsy = result.autopsyText || result.clue?.text || '';
        const sections = [{ text: result.description || '' }];
        if (autopsy) sections.push({ heading: 'Autopsy Report', text: autopsy });
        showResultPanel({
            kind: 'examination',
            image: getImagePath('evidence_body') || null,
            alt: 'Autopsy Report',
            heading: 'Body Examination',
            sections
        });
        return;
    }

    if (result.foundWeapon) {
        const weaponId = result.foundWeapon.id;
        const imageKeyMap = {
            letter_opener: 'evidence_letterOpener',
            fireplace_poker: 'evidence_firePoker',
            poison_vial: 'evidence_poisonVial',
            scalpel: 'evidence_scalpel',
            kitchen_knife: 'evidence_kitchenKnife'
        };
        const imageKey = imageKeyMap[weaponId] || `evidence_${weaponId}`;
        const sections = [{ text: result.foundWeapon.description }];
        if (result.description && result.description !== result.foundWeapon.description) {
            sections.push({ text: result.description });
        }
        sections.push(...newClueSections(result));
        showResultPanel({
            kind: 'examination',
            image: getImagePath(imageKey) || null,
            alt: result.foundWeapon.name,
            heading: `Found: ${result.foundWeapon.name}`,
            sections
        });
        return;
    }

    if (isPortrait) {
        showResultPanel({
            kind: 'examination',
            image: getImagePath('object_portrait') || null,
            alt: 'Family Portrait',
            heading: name,
            sections: [{ text: result.description }, ...newClueSections(result)]
        });
        return;
    }

    const sections = [{ text: result.description }, ...newClueSections(result)];
    showResultPanel({
        kind: 'examination',
        heading: name,
        sections
    });
}

/**
 * Show interrogation result with character image
 * @param {object} result - Result from interrogateSuspect()
 */
export function showInterrogationResult(result, handlers = {}) {
    if (!result) {
        return;
    }

    const suspect = result.suspect || {};
    const dialogue = result.dialogue || { text: '...' };
    const suspectId = suspect.id;

    let portraitImage = null;
    if (suspectId === 'eleanor') {
        portraitImage = getEleanorPortraitPath();
    } else if (suspectId) {
        portraitImage = getImagePath(`portrait_${suspectId}`);
    }

    const sections = [{ text: `"${dialogue.text}"` }];
    (result.newEvidence || []).forEach((e) => sections.push({ heading: `Journal: ${e.title}`, text: e.text }));
    presentConversation({ suspect, portraitImage, sections, handlers });
}

function presentConversation({ suspect, portraitImage, sections, handlers }) {
    const clues = getConfrontableClues();
    const extraActions = [];
    if (handlers.onConfront && clues.length > 0) {
        extraActions.push({ label: 'Confront with evidence', onClick: () => presentConfrontPicker({ suspect, portraitImage, handlers }) });
    }
    showResultPanel({
        kind: 'conversation',
        image: portraitImage || null,
        alt: suspect.name || '',
        heading: suspect.name || '',
        sections,
        extraActions
    });
}

/** Open the confront picker straight from the room (free: no time, no suspicion). */
export function showConfrontPicker(suspectId, handlers) {
    const suspect = suspects[suspectId];
    if (!suspect) return;
    const portraitImage = suspectId === 'eleanor' ? getEleanorPortraitPath() : getImagePath(`portrait_${suspectId}`);
    presentConfrontPicker({ suspect, portraitImage, handlers });
}

function presentConfrontPicker({ suspect, portraitImage, handlers }) {
    const clues = getConfrontableClues();
    showResultPanel({
        kind: 'conversation',
        image: portraitImage || null,
        alt: suspect.name || '',
        heading: `Confront ${suspect.name || ''}`,
        sections: [{ text: 'Present a clue from your journal that contradicts what they have said. Evidence that does not fit gets a warning the first time; pushing it again raises suspicion.' }],
        choices: clues.map((c) => ({
            label: c.title,
            onClick: () => {
                const outcome = handlers.onConfront(suspect.id, c.id);
                if (!outcome) return;
                const sections = [{ text: outcome.reply }];
                outcome.newClues.forEach((n) => sections.push({ heading: `Journal: ${n.title}`, text: n.text }));
                presentConversation({ suspect, portraitImage, sections, handlers });
            }
        })),
        extraActions: [{ label: 'Back', onClick: () => presentConversation({ suspect, portraitImage, sections: [{ text: 'You hold your tongue for now.' }], handlers }) }]
    });
}

