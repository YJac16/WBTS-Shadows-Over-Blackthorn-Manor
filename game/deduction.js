/**
 * Deduction system: motive and opportunity are WORKED OUT, not handed over.
 *
 * - The culprit of the active scenario has six pieces of evidence (three motive, three
 *   opportunity). They are spread across rooms: object searches, statements from other
 *   people (whoever is standing in whatever room), and one "confront" piece that only
 *   opens up when the player presents the right journal clue to the culprit.
 *   The player needs TWO motive pieces and TWO opportunity pieces to have a case.
 * - Every innocent suspect has a red herring: an apparent motive and an apparent
 *   opportunity. Each can be cleared by evidence found in the manor, or by confronting
 *   the suspect with it. A cleared item no longer counts.
 *
 * All state is derived from gameState.discoveredClues (every piece is a journal clue), so
 * saves need no new fields. Culprit selection and scenarios are untouched.
 */

import { gameState } from './state.js';

/** Confrontation misses already warned about (suspect|clue). The first miss is a free hint. */
export const failedConfronts = new Set();

/** How many hints each suspect has given, so their wording varies. Reset with a new game. */
export const hintCounts = new Map();

export const NEEDED_MOTIVE = 2;
export const NEEDED_OPPORTUNITY = 2;

/**
 * Culprit evidence. via:
 *   { clue }            a clue that already exists (found by searching an object)
 *   { talk, title, text }      a statement: unlocked by talking to that person
 *   { confront, title, text, reply }   unlocked by presenting clue `confront` to the culprit
 */
export const CULPRIT_PIECES = {
    wife_poison: [
        { id: 'new_will', kind: 'motive', via: { clue: 'new_will' } },
        { id: 'emotional_neglect', kind: 'motive', via: { clue: 'emotional_neglect' } },
        {
            id: 'eleanor_saw_will', kind: 'motive',
            via: {
                confront: 'new_will',
                title: 'Eleanor Admits She Saw the Will',
                text: 'Confronted with the draft, Eleanor admitted she had read it days before Charles died, and knew it left her with nothing.',
                reply: '"He never told me," Eleanor says — then her voice thins. "I found the draft in his desk myself. Yes. I knew exactly what it meant for me."'
            }
        },
        { id: 'poison_trace', kind: 'opportunity', via: { clue: 'poison_trace' } },
        {
            id: 'thomas_saw_drink', kind: 'opportunity',
            via: { talk: 'thomas', title: 'Statement: Thomas Reed', text: 'Thomas saw Eleanor prepare Charles\'s evening drink herself that night, which she never normally did.' }
        },
        {
            id: 'lydia_saw_tray', kind: 'opportunity',
            via: { talk: 'lydia', title: 'Statement: Lydia Crane', text: 'Lydia saw Eleanor carry a tray toward the study before the storm worsened.' }
        }
    ],
    victor_sharp: [
        { id: 'embezzlement_evidence', kind: 'motive', via: { clue: 'embezzlement_evidence' } },
        { id: 'business_documents', kind: 'motive', via: { clue: 'business_documents' } },
        {
            id: 'victor_cut_off', kind: 'motive',
            via: {
                confront: 'embezzlement_evidence',
                title: 'Victor Admits the Accounts Were Doctored',
                text: 'Confronted with the discrepancies, Victor admitted Charles had given him until morning to put the money back, or be reported.',
                reply: 'Victor\'s composure cracks. "Charles gave me until morning. One more day — that is all I asked for. He would not give it."'
            }
        },
        { id: 'letter_opener_missing', kind: 'opportunity', via: { clue: 'letter_opener_missing' } },
        {
            id: 'thomas_heard_scrape', kind: 'opportunity',
            via: { talk: 'thomas', title: 'Statement: Thomas Reed', text: 'Thomas heard shouting from the study, then silence, and something metal scraping across wood.' }
        },
        {
            id: 'eleanor_saw_victor', kind: 'opportunity',
            via: { talk: 'eleanor', title: 'Statement: Eleanor Blackthorn', text: 'Eleanor saw Victor leave the study red-faced after a furious argument over the accounts.' }
        }
    ],
    gardener_blunt: [
        { id: 'staff_cuts_memo', kind: 'motive', via: { clue: 'staff_cuts_memo' } },
        {
            id: 'eleanor_staff_cuts', kind: 'motive',
            via: { talk: 'eleanor', title: 'Statement: Eleanor Blackthorn', text: 'Eleanor says Charles meant to restructure the staff, and that Thomas knew his position was the least secure.' }
        },
        {
            id: 'thomas_feared_replacement', kind: 'motive',
            via: {
                confront: 'staff_cuts_memo',
                title: 'Thomas Admits He Feared Replacement',
                text: 'Confronted with the staff memo, Thomas admitted he had overheard the plans and knew his name was on it.',
                reply: 'Thomas stares at the memo. "I heard them talking in the hall. My name. After thirty years." He looks away. "I went to talk to him. That is all."'
            }
        },
        { id: 'fire_poker_evidence', kind: 'opportunity', via: { clue: 'fire_poker_evidence' } },
        {
            id: 'victor_saw_thomas', kind: 'opportunity',
            via: { talk: 'victor', title: 'Statement: Victor Hale', text: 'Victor says Thomas was hovering near the study all evening with something dark in his grip.' }
        },
        {
            id: 'lydia_saw_thomas', kind: 'opportunity',
            via: { talk: 'lydia', title: 'Statement: Lydia Crane', text: 'Lydia saw Thomas standing outside the study holding something long and dark.' }
        }
    ],
    doctor_precision: [
        { id: 'malpractice_letter', kind: 'motive', via: { clue: 'malpractice_letter' } },
        {
            id: 'victor_malpractice', kind: 'motive',
            via: { talk: 'victor', title: 'Statement: Victor Hale', text: 'Victor says there were malpractice rumours about Dr. Whitlock, and Charles swore he would not protect him this time.' }
        },
        {
            id: 'doctor_threatened', kind: 'motive',
            via: {
                confront: 'malpractice_letter',
                title: 'Dr. Whitlock Admits the Threat',
                text: 'Confronted with the letter, Dr. Whitlock admitted Charles had threatened to report him unless he resigned.',
                reply: 'Whitlock goes very still. "Resign, or be reported. Charles was never one for empty threats." He straightens his cuffs. "I did what a man in my position had to consider."'
            }
        },
        { id: 'scalpel_missing', kind: 'opportunity', via: { clue: 'scalpel_missing' } },
        {
            id: 'thomas_doctor_alone', kind: 'opportunity',
            via: { talk: 'thomas', title: 'Statement: Thomas Reed', text: 'Thomas says the doctor stayed alone with Charles after everyone else left the study.' }
        },
        {
            id: 'lydia_doctor_calm', kind: 'opportunity',
            via: { talk: 'lydia', title: 'Statement: Lydia Crane', text: 'Lydia says Dr. Whitlock arrived early with his bag, strangely calm, as if on a routine call.' }
        }
    ],
    maid_knife: [
        { id: 'lydia_theft_note', kind: 'motive', via: { clue: 'lydia_theft_note' } },
        {
            id: 'eleanor_dismissal', kind: 'motive',
            via: { talk: 'eleanor', title: 'Statement: Eleanor Blackthorn', text: 'Eleanor says Charles meant to dismiss Lydia over vanishing household items, and would no longer protect her.' }
        },
        {
            id: 'lydia_needed_post', kind: 'motive',
            via: {
                confront: 'lydia_theft_note',
                title: 'Lydia Admits What Dismissal Meant',
                text: 'Confronted with the note, Lydia admitted Charles had found out about the missing silver, and that losing her post would ruin her.',
                reply: 'Lydia\'s hands tremble around the note. "He knew about the silver. If he spoke, I would never work again — not anywhere. I begged him to wait."'
            }
        },
        { id: 'missing_knife', kind: 'opportunity', via: { clue: 'missing_knife' } },
        {
            id: 'thomas_saw_lydia', kind: 'opportunity',
            via: { talk: 'thomas', title: 'Statement: Thomas Reed', text: 'Thomas saw Lydia leave the kitchen late, wiping her hands, eyes wet, and she would not meet his gaze.' }
        },
        {
            id: 'doctor_domestic_cuts', kind: 'opportunity',
            via: { talk: 'doctor', title: 'Statement: Dr. Whitlock', text: 'Dr. Whitlock says the cuts look domestic — a household blade used in haste — so ask who works the kitchen.' }
        }
    ]
};

/**
 * Red herrings. Each innocent has one apparent motive and one apparent opportunity.
 * `source.object` is where it is found. It is cleared when its `clear` clue is found (an
 * object search) or when the player confronts the suspect with it (`explain`).
 */
export const HERRINGS = {
    eleanor: {
        motive: {
            id: 'eleanor_bitter_letter',
            source: { object: 'letter' },
            title: 'Eleanor\'s Bitter Letter',
            text: 'An unsent letter in Eleanor\'s hand: she swears she will "see Charles ruined" for years of neglect.',
            clear: {
                object: 'bookshelf',
                title: 'Eleanor\'s Marriage Settlement',
                text: 'A solicitor\'s note tucked in a law book: Eleanor\'s marriage settlement guarantees her an income whatever Charles\'s will says. She had nothing to gain by his death.'
            },
            explain: '"I wrote that in a temper and never sent it," Eleanor says. "Ask Charles\'s solicitor — my settlement was never in his gift. I did not need him dead."'
        },
        opportunity: {
            id: 'eleanor_teacup',
            source: { object: 'kettle' },
            title: 'Eleanor\'s Teacup',
            text: 'A cup beside the kettle bears Eleanor\'s monogram. She made the household\'s tea that evening.',
            explainNote: 'Eleanor says she makes the household\'s tea every night, a habit Lydia can confirm. The monogrammed cup proves nothing.',
            explain: '"I make tea for everyone, every night," Eleanor says wearily. "Ask Lydia. It was the one thing I could still do in this house."'
        }
    },
    victor: {
        motive: {
            id: 'victor_iou',
            source: { object: 'briefcase' },
            title: 'Victor\'s IOU',
            text: 'An IOU in Victor\'s briefcase: he owes Charles a considerable sum.',
            clear: {
                object: 'papers',
                title: 'Receipt Marked Paid',
                text: 'Among the business papers, a receipt in Charles\'s hand: Victor\'s debt was paid in full last month. The IOU is a dead letter.'
            },
            explain: '"A debt, settled weeks ago," Victor says, tight-lipped. "Charles stamped the receipt himself. Look in my papers."'
        },
        opportunity: {
            id: 'victor_cigar',
            source: { object: 'fireplace' },
            title: 'A Cigar Stub',
            text: 'A cigar stub in the study fireplace, the same brand Victor smokes.',
            explainNote: 'Victor says he smoked that cigar at nine and was in the library with Dr. Whitlock until well past ten, so the stub in the study fireplace proves nothing.',
            explain: '"I smoked that at nine, before the study went quiet," Victor says. "I was in the library with Whitlock until well past ten."'
        }
    },
    thomas: {
        motive: {
            id: 'thomas_pay_slip',
            source: { object: 'tools' },
            title: 'Thomas\'s Pay Slip',
            text: 'A pay slip in the shed marked "final": Thomas appears to be owed his notice.',
            clear: {
                object: 'cabinet',
                title: 'Housekeeping Ledger',
                text: 'The kitchen ledger confirms the staff cuts were for the second footman. Thomas\'s position is secure, and Charles forgave his loan last month.'
            },
            explain: '"That slip is for the lad who left at Michaelmas," Thomas says. "My place was safe. The master told me so himself."'
        },
        opportunity: {
            id: 'thomas_boot_prints',
            source: { object: 'window' },
            title: 'Muddy Boot Prints',
            text: 'Muddy prints below the servants\' window lead toward the house, the same hobnailed boots Thomas wears.',
            explainNote: 'Thomas says he came in to dry off when the storm broke and never went near the study. The muddy prints prove nothing.',
            explain: '"I came in to dry off when the storm broke," Thomas says. "I never went near the study. Ask anyone who was in the kitchen."'
        }
    },
    doctor: {
        motive: {
            id: 'doctor_settlement',
            source: { object: 'medical_supplies' },
            title: 'Unpaid Settlement Notice',
            text: 'A notice among the supplies: a patient\'s family is pressing Dr. Whitlock for an unpaid settlement.',
            clear: {
                object: 'portrait',
                title: 'A Family\'s Thanks',
                text: 'A framed note beside the portrait, signed by the patient\'s family: they thank Dr. Whitlock and withdraw their claim.'
            },
            explain: '"Settled and withdrawn," Whitlock says. "The family wrote to thank me. It hangs where Charles could see it."'
        },
        opportunity: {
            id: 'doctor_bookplate',
            source: { object: 'bookshelf' },
            title: 'The Doctor\'s Book',
            text: 'A medical text with Dr. Whitlock\'s bookplate lies open in the study, as if read there that evening.',
            explainNote: 'Dr. Whitlock says Charles lent him the book a week ago and he returned it at dinner. He was in the library until he was called. The book proves nothing.',
            explain: '"Charles lent it to me last week and I returned it at dinner," Whitlock says. "I was in the library until they called for me."'
        }
    },
    lydia: {
        motive: {
            id: 'lydia_wages',
            source: { object: 'chest' },
            title: 'Docked Wages',
            text: 'A wage book in Lydia\'s drawers: Charles docked her pay for broken china three months running.',
            clear: {
                object: 'window',
                title: 'Pay Restored',
                text: 'A note pinned inside the window frame, in Charles\'s hand: the docked wages are restored with an apology to Lydia.'
            },
            explain: '"He put it right the week after," Lydia says. "Back pay and an apology. He was a hard man, but a fair one."'
        },
        opportunity: {
            id: 'lydia_tray',
            source: { object: 'desk' },
            title: 'A Serving Tray',
            text: 'A serving tray with two cups sits beside the study desk, the kind Lydia carries.',
            explainNote: 'Lydia says she left the tray at nine and went straight back to the kitchen, and that Eleanor will say the same. The tray proves nothing.',
            explain: '"I left it there at nine and went straight back to the kitchen," Lydia says. "Eleanor will tell you the same."'
        }
    }
};

function scenario() {
    return gameState.activeScenario || gameState.solution || null;
}

function discovered(id) {
    return gameState.discoveredClues.has(id);
}

/** Culprit pieces of the active scenario. */
export function culpritPieces() {
    const s = scenario();
    return s ? (CULPRIT_PIECES[s.id] || []) : [];
}

/** Herrings active in this case (everyone except the culprit). */
export function activeHerrings() {
    const s = scenario();
    if (!s) return [];
    const out = [];
    Object.entries(HERRINGS).forEach(([suspectId, h]) => {
        if (suspectId === s.culprit) return;
        out.push({ suspectId, kind: 'motive', ...h.motive });
        out.push({ suspectId, kind: 'opportunity', ...h.opportunity });
    });
    return out;
}

export function clearClueId(herring) {
    return `${herring.id}_clear`;
}

function pieceTitle(piece) {
    return piece.via.title || null;
}

/**
 * Clue entries an object search adds on top of the object's own clue:
 * red-herring evidence and clearing evidence for the innocents of this case.
 */
export function getObjectEvidence(objectId) {
    const out = [];
    activeHerrings().forEach((h) => {
        if (h.source.object === objectId) {
            out.push({ id: h.id, title: h.title, text: h.text });
        }
        if (h.clear && h.clear.object === objectId) {
            out.push({ id: clearClueId(h), title: h.clear.title, text: h.clear.text });
        }
    });
    return out;
}

/**
 * Statements (and any other talk-unlocked evidence) revealed by speaking to `speakerId`.
 */
export function getTalkEvidence(speakerId) {
    return culpritPieces()
        .filter((p) => p.via.talk === speakerId)
        .map((p) => ({ id: p.id, title: pieceTitle(p), text: p.via.text }));
}

/**
 * Present a journal clue to a suspect.
 * @returns {{outcome:'contradiction'|'explained'|'nothing'|'repeat', reply:string, newClues:object[]}}
 */
export function confront(suspectId, clueId) {
    const s = scenario();
    const newClues = [];
    if (!s || !discovered(clueId)) {
        return { outcome: 'nothing', reply: 'You have nothing to show.', newClues };
    }

    if (suspectId === s.culprit) {
        const piece = culpritPieces().find((p) => p.via.confront === clueId);
        if (piece) {
            if (discovered(piece.id)) {
                return { outcome: 'repeat', reply: 'They have said all they are going to say about that.', newClues };
            }
            newClues.push({ id: piece.id, title: piece.via.title, text: piece.via.text });
            return { outcome: 'contradiction', reply: piece.via.reply, newClues };
        }
    } else {
        const entry = HERRINGS[suspectId];
        const herring = entry && [entry.motive, entry.opportunity].find((h) => h.id === clueId);
        if (herring) {
            const clearId = clearClueId(herring);
            if (discovered(clearId)) {
                return { outcome: 'repeat', reply: 'They have already explained that.', newClues };
            }
            const text = herring.clear ? herring.clear.text : herring.explainNote;
            newClues.push({
                id: clearId,
                title: herring.clear ? herring.clear.title : `Explained: ${herring.title}`,
                text
            });
            return { outcome: 'explained', reply: herring.explain, newClues };
        }
    }

    // Logically valid evidence that does not unlock anything new
    const valid = validEvidence(suspectId, clueId, s);
    if (valid) return { outcome: 'valid', reply: valid.reply, newClues: valid.newClues };

    return {
        outcome: 'nothing',
        reply: '"I don\'t see what that has to do with me," they say, unmoved.',
        newClues
    };
}

/**
 * Evidence that is logically sound against something a suspect said, even when it does not
 * open a motive or opportunity piece. The autopsy kills any "accident" or "he fell" story; a
 * found weapon that matches the wounds shuts down "it could not have been a weapon".
 */
const STORY_CLAIMS = {
    gardener_blunt: {
        thomas: {
            clue: 'body_examination',
            id: 'thomas_fall_story',
            title: 'Thomas Drops the "Fall" Story',
            text: 'Shown the autopsy, Thomas stopped insisting that Charles fell. A fall does not do that to a skull, and he knows it.',
            reply: 'Thomas looks at the report for a long moment. "Then it was no fall," he says quietly. "I only repeated what I heard."'
        }
    }
};

const AUTOPSY_IDS = ['body_examination', 'autopsy'];
export const isAutopsyClue = (id) => AUTOPSY_IDS.includes(id);

const AUTOPSY_REPLIES = {
    eleanor: '"I will not argue with the doctor\'s findings," Eleanor says stiffly. "I only wish I knew more than you do."',
    victor: '"Clinical," Victor mutters, scanning the report. "It tells you how he died. It does not tell you who."',
    thomas: 'Thomas reads it slowly, lips moving. "So that is what it was," he says. "I was told otherwise."',
    doctor: '"That is my own report," Dr. Whitlock says. "Every word of it stands. I stand by it."',
    lydia: 'Lydia looks away from the page. "I cannot read that. Please, I will take your word for what it says."'
};

function validEvidence(suspectId, clueId, scenarioObj) {
    const claim = STORY_CLAIMS[scenarioObj.id] && STORY_CLAIMS[scenarioObj.id][suspectId];
    if (claim && isAutopsyClue(clueId) && claim.clue === 'body_examination') clueId = 'body_examination';
    if (claim && claim.clue === clueId) {
        if (discovered(claim.id)) return { reply: 'He has already given up that story.', newClues: [] };
        return { reply: claim.reply, newClues: [{ id: claim.id, title: claim.title, text: claim.text }] };
    }
    if (isAutopsyClue(clueId)) {
        return { reply: AUTOPSY_REPLIES[suspectId] || '"I will not argue with a physician\'s report," they say.', newClues: [] };
    }
    if (/^weapon_/.test(clueId)) {
        return { reply: 'They study the weapon and give nothing away. "Plenty of things in this house could do that," they say.', newClues: [] };
    }
    return null;
}

const HERRING_NAMES = {
    eleanor: 'Eleanor', victor: 'Victor', thomas: 'Thomas', doctor: 'Dr. Whitlock', lydia: 'Lydia'
};


/**
 * Journal board for one suspect.
 * Counts only what still stands: real pieces if they are the culprit, uncleared herrings if not.
 * @returns {{motive:object, opportunity:object, caseReady:boolean}}
 */
export function getSuspectBoard(suspectId) {
    const s = scenario();
    const board = {
        motive: { items: [], count: 0, needed: NEEDED_MOTIVE },
        opportunity: { items: [], count: 0, needed: NEEDED_OPPORTUNITY }
    };
    if (!s) return { ...board, caseReady: false };

    const legacy = suspectId === s.culprit;
    if (suspectId === s.culprit) {
        culpritPieces().forEach((p) => {
            if (!discovered(p.id)) return;
            const bucket = board[p.kind];
            const entry = gameState.journalEntries.find((e) => e.id === p.id);
            bucket.items.push({ id: p.id, text: entry?.text || p.via.text || clueText(p.via.clue), cleared: false });
            bucket.count += 1;
        });
        // Old saves (made before evidence was spread out) keep the credit they had.
        ['motive', 'opportunity'].forEach((kind) => {
            [1, 2].forEach((n) => {
                if (legacy && discovered(`legacy_${kind}_${n}`)) {
                    board[kind].items.push({ id: `legacy_${kind}_${n}`, text: 'Established earlier in the investigation.', cleared: false });
                    board[kind].count += 1;
                }
            });
        });
    } else if (HERRINGS[suspectId]) {
        ['motive', 'opportunity'].forEach((kind) => {
            const h = HERRINGS[suspectId][kind];
            if (!discovered(h.id)) return;
            const cleared = discovered(clearClueId(h));
            board[kind].items.push({ id: h.id, text: h.text, cleared });
            if (!cleared) board[kind].count += 1;
        });
    }

    const caseReady = board.motive.count >= NEEDED_MOTIVE && board.opportunity.count >= NEEDED_OPPORTUNITY;
    return { ...board, caseReady };
}

function clueText(clueId) {
    const entry = gameState.journalEntries.find((e) => e.id === clueId);
    return entry ? entry.text : '';
}

/** Used by the ending rules: does the player have a real case against this suspect? */
export function hasCase(suspectId) {
    return getSuspectBoard(suspectId).caseReady;
}

/**
 * Old saves: carry across the credit the previous system gave the culprit automatically.
 * Safe to call repeatedly.
 */
export function migrateLegacyEvidence(known, culprit) {
    const profile = known && known[culprit];
    if (!profile) return [];
    const ids = [];
    if (profile.motives && profile.motives.length > 0) ids.push('legacy_motive_1', 'legacy_motive_2');
    if (profile.opportunities && profile.opportunities.length > 0) ids.push('legacy_opportunity_1', 'legacy_opportunity_2');
    return ids;
}

/** Clues a player can present: everything in the journal except weapon finds and the autopsy. */
export function getConfrontableClues() {
    return gameState.journalEntries.filter((e) => !/^legacy_/.test(e.id));
}


// ---------------------------------------------------------------------------
// Hints after a confrontation that did not land
// ---------------------------------------------------------------------------

const KIND_PHRASES = {
    paper: ['a document or a paper trail', 'something written down, with a name or a date on it', 'a letter, a ledger or a signed page'],
    statement: ['what someone else saw or heard that night', 'a witness who can put them somewhere', 'another person\'s account of the evening'],
    physical: ['something physical found in the house', 'an object that was out of place', 'a trace left behind at the scene'],
    story: ['something that clashes with what they have already told you', 'a detail that does not fit their own account', 'a point where their story and the evidence part ways']
};

function clueKind(clueId) {
    const entry = (gameState.journalEntries || []).find((e) => e.id === clueId);
    const t = `${clueId} ${entry ? entry.title + ' ' + entry.text : ''}`.toLowerCase();
    if (/statement|saw |heard /.test(t)) return 'statement';
    if (/will|document|letter|ledger|memo|accounts|paper|record|contract|embezzl|invoice/.test(t)) return 'paper';
    if (/trace|print|cigar|cup|tray|vial|knife|blade|poker|scalpel|bag|boot|stain|residue/.test(t)) return 'physical';
    return 'story';
}

const HINT_STYLES = {
    eleanor: [(k) => `Eleanor lifts an eyebrow. "That tells me nothing. If you mean to press me, bring ${k}."`, (k) => `"You will have to do better than that," Eleanor says coolly. "${k[0].toUpperCase() + k.slice(1)}, perhaps."`, (k) => `Eleanor folds her hands. "Come back with ${k}, and we may talk."`],
    victor: [(k) => `Victor snorts. "Is that all? I deal in proof. Bring me ${k}."`, (k) => `"Irrelevant," Victor says. "${k[0].toUpperCase() + k.slice(1)}, now that would interest me."`, (k) => `Victor checks his watch. "Find ${k} or stop wasting my evening."`],
    thomas: [(k) => `Thomas scratches his neck. "I don't follow, sir. Maybe ${k}? Then I'd know what you're after."`, (k) => `"That's not mine to answer," Thomas mumbles. "Something like ${k}, maybe."`, (k) => `Thomas shifts his feet. "I can't say to that. ${k[0].toUpperCase() + k.slice(1)}, maybe, and I'd have to think."`],
    doctor: [(k) => `Dr. Whitlock shakes his head. "Hardly conclusive. I would want ${k}."`, (k) => `"A physician needs evidence, not insinuation," the doctor says. "${k[0].toUpperCase() + k.slice(1)}."`, (k) => `The doctor tilts his head. "Show me ${k}, and I will take it seriously."`],
    lydia: [(k) => `Lydia twists her apron. "I don't understand what that has to do with me. Is there ${k}?"`, (k) => `"I... that doesn't mean anything to me," Lydia says. "Maybe ${k}?"`, (k) => `Lydia shakes her head. "I can't answer that. Not unless you have ${k}."`]
};

/**
 * A hint, after a confrontation that did not land, about the kind of evidence worth presenting.
 * It reads the same for everyone: it points at an unresolved lead for that person, or says to look
 * elsewhere, and never says whether they are the culprit.
 */
export function confrontHint(suspectId, presentedId) {
    const s = scenario();
    let needed = null;
    if (s) {
        if (suspectId === s.culprit) {
            const open = culpritPieces().filter((p) => p.via.confront && !discovered(p.id));
            if (open.length) needed = open[0].via.confront;
        } else {
            const entry = HERRINGS[suspectId];
            const open = entry && [entry.motive, entry.opportunity].filter((h) => !discovered(clearClueId(h)));
            if (open && open.length) needed = open[0].id;
        }
    }
    const n = hintCounts.get(suspectId) || 0;
    hintCounts.set(suspectId, n + 1);
    const styles = HINT_STYLES[suspectId] || HINT_STYLES.lydia;
    if (!needed) {
        return `${(['They', 'They', 'They'])[n % 3]} have nothing more to say on that. Press someone else, or look for new evidence before you come back.`;
    }
    const kind = clueKind(needed);
    const phrases = KIND_PHRASES[kind];
    const phrase = phrases[n % phrases.length];
    return styles[n % styles.length](phrase);
}
