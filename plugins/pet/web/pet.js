import { advanceRenderCadence } from './render-cadence.js';
import { createLiveMouth } from './live-mouth.js';
import { createDiagnosticCounters } from './diagnostics.js';
import { createCompanionStroke } from './companion-touch.js';
import { initialNpc, stepNpc, npcSpace } from './npc-life.js';
import { initialCompanionship, stepCompanionship, companionshipMode } from './companionship.js';
import { CompanionClient, browserCompanionship } from './companion-client.js';
import { loadBody, knownScheme } from './upstream/body-host.js';
import { createSfx } from './upstream/sound.js';
import { createSpeech, replyPreview } from './speech.js';
import { createNoticeQueue, pendingInteractions, notificationPresentation, notificationCopy } from './notification-ui.js';
import { ChatComposer, SessionAttention, shortSessionIds, sessionTime, sessionActivity, inboxContents, unreadReplies } from './session-ui.js';
import { renderReplyMarkdown } from './markdown-runtime.js';
import { petLanguage, petCopy, localizedText, appNoticeCopy, automaticPetLanguage, sessionStateLabel } from './locale.js';
import { textScale } from './text-scale.js';
import { viewportPoint, panelPosition } from './display-geometry.js';
const PACK_LIMIT = 512 * 1024 * 1024;
import { browserCharacters } from './character-library.js';
const BUILTIN_ID = 'whale';
const $ = id => document.getElementById(id);
const native = window.dshPetBridge;
const pet = $('pet'), bubble = $('bubble'), conversations = $('conversations'), chat = $('chat'), menu = $('menu'), characters = $('characters'), reader = $('reader');
const inputDisplay = $('input-display'), petDialogue = $('pet-dialogue');
const interaction = $('interaction'), requests = $('requests');
const companionInvitation = $('companion-invitation'), companionFeedback = $('companion-feedback');
const quickTools = $('quick-tools');
const panels = [conversations, chat, menu, characters, reader, requests, $('play-panel'), $('habits-panel')];
const noticeQueue = createNoticeQueue();
let notificationState, currentNotice, interactionExpires = 0;
let toastNotice, toastGeneration;
const snoozing = new Map();
const notificationLocale = () => options.locale ? petLanguage(options.locale) : automaticPetLanguage(navigator.languages ?? [navigator.language]);
const uiCopy = () => petCopy(notificationLocale());
const pendingRequests = () => pendingInteractions(notificationState);
const userInputOccupied = () => pressing || dragging || panels.some(p => !p.hidden) || !bubble.hidden || !petDialogue.hidden || (!inputDisplay.hidden && inputDisplayState.phase !== 'sent');
const userOccupied = () => userInputOccupied() || body?.layout?.busy;
const panelAnchors = new WeakMap();
const library = native?.characters ?? browserCharacters;
const sfx = createSfx({ storageKey: 'dsh-pet.sound.v2', volume: .35 });
let voiceGeneration = 0;
let dictationMuted = false;
const mutedDialogueMessages = [];
function hideBubble() {
  bubble.hidden = true;
  stopVoice();
}
function stopVoice() {
  voiceGeneration++;
  sfx.stopVoice?.();
}
function setDictationMuted(muted) {
  if (dictationMuted === muted) return;
  dictationMuted = muted;
  if (muted) {
    // The microphone is open: no assistant bubble or voice may sound now.
    // The input-display indicator itself stays visible as microphone feedback.
    stopVoice();
    bubble.hidden = true;
    if (petDialogueCurrent) { petDialogueCurrent.speech = null; petDialogueCurrent = null; }
    petDialogue.hidden = true; petDialogue.className = 'bubble pet-dialogue'; petDialogue.replaceChildren(); petDialogue.dataset.typing = 'false';
    panelAnchors.delete(petDialogue);
    interaction.hidden = true; currentNotice = undefined;
  } else {
    // Release: deliver anything that arrived while the key was held, then resume.
    for (const message of mutedDialogueMessages.splice(0)) setPetDialogue(message);
    drainDialogueQueue();
    presentNextNotice();
    showNextReply();
  }
}
async function speakVoice(text) {
  if (dictationMuted || !sfx.isOn() || !window.dshPetBridge?.tts?.speak) return;
  const generation = ++voiceGeneration;
  const clean = String(text ?? '').replace(/```[\s\S]*?```/g, ' ').replace(/[#*_`>|]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 800);
  if (!clean) return;
  try {
    const result = await window.dshPetBridge.tts.speak(clean, 1);
    if (dictationMuted || !result?.audio || generation !== voiceGeneration || !sfx.isOn()) return;
    const raw = atob(result.audio);
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    await sfx.voice(bytes, result.mime);
  } catch (error) {
    console.warn('Pet voice unavailable', error);
  }
}
const nameIn = names => localizedText(names, notificationLocale());
const wordName = (word, view = previewCharacter) => word.names?.[notificationLocale()]?.[0] ?? (view?.builtin ? uiCopy().words[word.id] : undefined) ?? nameIn(word.names)?.[0] ?? word.id;
let npc = initialNpc(1), npcGeneration = 1, npcEvent, npcRelocated = false, keyboardActivity = 'unknown', keyboardAt = -Infinity, keyboardBackend = 'none', keyboardStatus = 'disabled', npcSoundUntil = 0, npcGeometry, npcGroundLayout, npcSeated = false;
const PERFORM_BLOCKED = new Set(['sleep', 'sit', 'stand', 'walk', 'run', 'jump', 'dragged']);
// body-host keeps at most one tick in flight over the FIFO iframe channel, so
// the 1st valid layout after do() may come from an earlier tick; the 2nd
// guarantees the iframe has stepped past do().
let layoutSerial = 0, lastLayout, npcSitPendingUntil = 0, performPendingUntil = 0;
const syncLayoutSerial = () => { if (body?.layout && body.layout !== lastLayout) { lastLayout = body.layout; layoutSerial++; } return layoutSerial; };
const homeMarker = document.createElement('div'); homeMarker.id = 'npc-home'; homeMarker.hidden = true; homeMarker.setAttribute('aria-hidden', 'true'); document.body.appendChild(homeMarker);
let body, previewBody, previewCharacter, activeView, activeScheme, activeName = 'DeepSeek 大肥鱼', libraryState, libraryBusy = false;
// Local DSH-side manual walk: Ctrl+Alt+ArrowLeft/Right takes three short steps.
// The current route is replaced through the same body.walk channel used by the NPC engine.
const MANUAL_WALK_STEP = 60, MANUAL_WALK_DEFAULT_STEPS = 3, MANUAL_WALK_MAX_STEPS = 10, MANUAL_WALK_ID_BASE = 1500000000;
let manualWalk = null, manualWalkSeq = 0;
let appliedMood, appliedControls, speech, speechExpires = Infinity, pressing = false, dragStart, dragPoint, dragging = false, previewScheme = "", reducedNeedsStep = true;
let inputDisplayState = { phase: 'idle', text: '', hideAt: 0, fadeAt: 0 };
let options = { textScale: 1, size: 180, roam: false, companionship: 'off', notifications: true, bubbleDurationMs: 12000 };
let snapshot = { mood: 'idle', text: '你好。点点我，或按两次左 Alt 后按住和我说话。', sessionId: null, sessions: [] };
let x = innerWidth * .68, y = innerHeight - 155, hovered = false, asleep = false, toastTimer, noticeSession;
let cursorPoint, lastHit, mouseGuard = false;
let renderedSessionId = null, reactionUntil = 0, reactionMood, bubbleSession, trayKey, touchTimer, touchBlockedUntil = 0;
let bubbleResult, readerResult, pendingOnly = false;
const liveMouth = createLiveMouth();
let readerQueue, inboxState = { requests: [], issues: [], replies: [], total: 0 };
let resizeLayout, displayGeometry, pendingDisplayPlacement, resizeOrigin;
let geometryRequestedAt = -Infinity;
let stageWidth = innerWidth, pressedPointerId;
const composer = new ChatComposer();
const sessionAttention = new SessionAttention();
let attentionSnapshot = snapshot;
const chatTimers = new Map();
let draftSessionId;
let pendingSessionId;
let activityWords = [], actionRestorePending = false, localHour, hourCheckedAt = -Infinity;
let companion = initialCompanionship(), companionAction, companionManualId, companionFeedbackUntil = 0, companionReadAt = 0;
const companionStroke = createCompanionStroke();
const diagnosticCounters = createDiagnosticCounters();
const companionClient = new CompanionClient(native?.companionship ?? browserCompanionship, () => refreshCompanionCopy());
const shownResults = new Set(), acknowledgedResults = new Set();
let renderedLocale;
let characterFeedback = { key: 'characterHint', args: [] };
const motionPreference = matchMedia('(prefers-reduced-motion: reduce)');
let reduced = motionPreference.matches;
motionPreference.addEventListener('change', event => { reduced = event.matches; if (reduced && companion.active) companionAction = 'dismiss'; });

// DSH adaptation: the full figure vocabulary is playable from the live pet, and
// small local habits bring the desktop-side interaction into Harness.
const PLAY_EXPRESSION_IDS = new Set(['neutral', 'happy', 'wink', 'love', 'shy', 'surprised', 'angry', 'sad', 'sleepy', 'thinking', 'smug', 'pout', 'worried', 'determined', 'flustered', 'scared', 'excited', 'cry', 'confused', 'dizzy']);
const HABITS_KEY = 'dsh-pet.habits.v1';
const HABITS_DEFAULT = Object.freeze({ schema: 2, wakeOn: 'all', wakeKinds: ['poke', 'pet', 'throw', 'drop'], idle: 'calm', quick: ['chat', 'voice', 'sleep', 'sound'], roamMode: 'free' });
const ROAM_ORDER = ['off', 'calm', 'free'];
const WAKE_KINDS = ['poke', 'pet', 'throw', 'drop'];
const WAKE_VALUES = new Set(['all', 'poke', 'custom', 'none']);
const HABIT_QUICK = [
  { id: 'chat', zh: '说', en: 'C' }, { id: 'voice', zh: '语音', en: 'V' }, { id: 'pet', zh: '摸', en: 'P' }, { id: 'play', zh: '玩', en: 'A' },
  { id: 'roam', zh: '走', en: 'R' }, { id: 'sound', zh: '声', en: 'S' }, { id: 'sleep', zh: '歇', en: 'Z' },
];
const IDLE_HABIT_WORDS = ['wink', 'happy', 'shy', 'smug', 'pout', 'excited', 'hop', 'nod', 'look', 'wave', 'bow', 'spin', 'dance', 'flap'];
// Calm is visible but unobtrusive: little moves and expressions, no big performance.
const IDLE_CALM_WORDS = ['wink', 'happy', 'shy', 'smug', 'pout', 'nod', 'look', 'bow', 'flap'];
function normalizeHabits(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('empty');
  let quick = Array.isArray(raw.quick) ? HABIT_QUICK.map(item => item.id).filter(id => raw.quick.includes(id)) : [...HABITS_DEFAULT.quick];
  if (raw.schema !== 2) {
    // v1 shipped the five text buttons above; on first run after the update swap
    // that exact default for the new pet-style four, and keep every custom choice.
    const wasDefault = Array.isArray(raw.quick) && raw.quick.length === 5 && ['chat', 'pet', 'play', 'roam', 'sound'].every(id => raw.quick.includes(id));
    if (wasDefault) quick = [...HABITS_DEFAULT.quick];
    else if (!quick.includes('voice')) quick.splice(Math.max(0, quick.indexOf('chat') + 1), 0, 'voice');
  }
  return {
    schema: 2,
    wakeOn: WAKE_VALUES.has(raw.wakeOn) ? raw.wakeOn : HABITS_DEFAULT.wakeOn,
    wakeKinds: Array.isArray(raw.wakeKinds) ? WAKE_KINDS.filter(kind => raw.wakeKinds.includes(kind)) : [...HABITS_DEFAULT.wakeKinds],
    idle: ['off', 'calm', 'lively'].includes(raw.idle) ? raw.idle : HABITS_DEFAULT.idle,
    quick,
    roamMode: ROAM_ORDER.includes(raw.roamMode) ? raw.roamMode : HABITS_DEFAULT.roamMode,
  };
}
function loadHabits() {
  try { return normalizeHabits(JSON.parse(localStorage.getItem(HABITS_KEY) ?? 'null')); }
  catch { return { ...HABITS_DEFAULT, wakeKinds: [...HABITS_DEFAULT.wakeKinds], quick: [...HABITS_DEFAULT.quick] }; }
}
let habits = loadHabits();
if (native?.habits?.load) native.habits.load().then(raw => {
  if (!raw) return;
  try {
    habits = normalizeHabits(raw);
    nextHabitAt = performance.now() + idleDelay();
    syncHabitControls(); renderQuickTools();
    if (!$('play-panel').hidden) renderPlayPanel();
  } catch { /* malformed saved file: keep defaults */ }
}).catch(() => { /* browser demo without the native bridge */ });
let playFilter = 'all', playWord = '', playShowUntil = 0, playHighlightTimer, playStatusText = '';
let pokeHeat = { at: -Infinity, index: -1 }, petHeat = 0;
let nextHabitAt = performance.now() + idleDelay();
let quickHovered = false, quickGraceUntil = 0, quickHideTimer, habitSavedTimer;
const HABIT_TEXT = {
  zh: {
    menuPlay: '动作与表情', menuPlayHint: '37 个动作和表情，点一下我就演', menuHabits: '我的小习惯', menuHabitsHint: '互动回应 · 闲时动作 · 快捷按钮',
    playCaption: '动作与表情', playTitle: '想看我做什么？', playAll: '全部', playFace: '表情', playMove: '动作',
    playIntro: count => `我的全部 ${count} 个动作和表情都在这儿，点一下马上在桌面上演给你看。`,
    playEmpty: '这个角色暂时没有可表演的动作。', playNow: word => `正在表演：${word}`, playDone: '点上面的词，我马上动起来。',
    wake: '被互动时怎么回应', wakeHint: '戳一戳、划过头、举起来再放下，我会用不同的表情回你。', wakeAll: '每个互动都回应', wakePoke: '只理戳一戳', wakeCustom: '我自己挑互动', wakeNone: '安静，不额外回应',
    kinds: { poke: '戳一戳', pet: '划过摸摸', throw: '丢出去', drop: '轻轻放下' },
    idle: '闲时小习惯', idleHint: '没人理我、也没在陪你干活时，我会自己找点小乐子。', idleOff: '乖乖待着', idleCalm: '偶尔动一动', idleLively: '活蹦乱跳',
    quick: '悬停小按钮', quickHint: '鼠标停在我身上时，旁边会露出这些快捷按钮。点一下决定留哪个。',
    quickItems: { chat: '说句话', voice: '语音输入 · 双击左 Alt 后按住说话，松开自动发送；点一下切换', pet: '摸摸头', play: '动作与表情', roam: '散散步 · 三档循环', sound: '声音 · 开关', sleep: '歇一会 · 开关', guard: '防误触（鼠标穿透）· 点一下只留盾牌开关，桌宠不拦鼠标' },
    guardOn: '防误触已开 · 点盾牌关闭，桌宠不拦鼠标', guardOff: '防误触已关 · 点盾牌开启',
    roamLabel: '散散步', roamNames: { off: '不乱动', calm: '多待着', free: '常走动' },
    roamQuick: (current, next) => `散散步 · ${current}（点一下切到${next}）`,
    roamMenu: (current, next) => `${current} · 点一下切到${next}`,
    touchHint: '目光会一直跟着你的鼠标走；鼠标轻轻划过我，也能摸摸头。',
    gaze: '这些习惯只记在这台电脑的桌宠里，随时可以改。',
    reset: '恢复默认', saved: '已经记住啦', close: '关闭',
  },
  en: {
    menuPlay: 'Moves & expressions', menuPlayHint: 'All 37, one click to perform', menuHabits: 'Little habits', menuHabitsHint: 'Reactions · idle moves · quick buttons',
    playCaption: 'Moves & expressions', playTitle: 'What shall I do?', playAll: 'All', playFace: 'Faces', playMove: 'Moves',
    playIntro: count => `All ${count} of my moves and expressions live here. Click one to see it on the desktop.`,
    playEmpty: 'This character has no moves to perform yet.', playNow: word => `Now performing: ${word}`, playDone: 'Pick a word above and I will move right away.',
    wake: 'How I answer touches', wakeHint: 'Pokes, strokes and drops each get a different little reaction.', wakeAll: 'React to everything', wakePoke: 'Only react to pokes', wakeCustom: 'Let me choose', wakeNone: 'Quiet, no extra reaction',
    kinds: { poke: 'Poke', pet: 'Stroke across', throw: 'Throw', drop: 'Put down gently' },
    idle: 'Little idle habits', idleHint: 'When nobody is around and no work is active, I find something small to do.', idleOff: 'Stay nice and still', idleCalm: 'Move now and then', idleLively: 'Full of beans',
    quick: 'Hover buttons', quickHint: 'When the pointer rests on me, these little buttons appear beside me. Toggle the ones to keep.',
    quickItems: { chat: 'Say something', voice: 'Voice input · double-tap Left Alt or click to start', pet: 'Head pat', play: 'Moves & expressions', roam: 'Wander · three modes', sound: 'Sound · toggle', sleep: 'Rest · toggle', guard: 'Mouse guard (click-through) · keep only this shield clickable on the desktop' },
    guardOn: 'Mouse guard on · click the shield to turn it off', guardOff: 'Mouse guard off · click the shield to turn it on',
    roamLabel: 'Take a walk', roamNames: { off: 'Stay put', calm: 'Now and then', free: 'Often' },
    roamQuick: (current, next) => `Wander · ${current} (click for ${next})`,
    roamMenu: (current, next) => `${current} · click for ${next}`,
    touchHint: 'My eyes follow your cursor, and moving it across me gives a head pat.',
    gaze: 'These habits stay with this desktop pet on this computer, and you can change them anytime.',
    reset: 'Restore defaults', saved: 'Saved', close: 'Close',
  },
};
const habitText = () => HABIT_TEXT[notificationLocale() === 'zh' ? 'zh' : 'en'];
const ROAM_ICONS = {
  off: '<path d="M4 16a8 8 0 0 1 16 0"/><path d="M12 16 7 13.2"/><circle cx="12" cy="16" r="1.2" fill="currentColor"/>',
  calm: '<path d="M4 16a8 8 0 0 1 16 0"/><path d="M12 16V10"/><circle cx="12" cy="16" r="1.2" fill="currentColor"/>',
  free: '<path d="M4 16a8 8 0 0 1 16 0"/><path d="M12 16l5-2.8"/><circle cx="12" cy="16" r="1.2" fill="currentColor"/><path d="M19.5 6.5l1.5-1.5M21 10h1.5"/>',
};
// The host's roam boolean is the on/off permission. While it is on, the
// pet remembers which of the two walking rhythms was chosen. False always
// means off, so the old two-state switch/tray/config stay consistent.
function roamMode() {
  return options.roam === true && (habits.roamMode === 'calm' || habits.roamMode === 'free') ? habits.roamMode : 'off';
}
function roamNext(mode) {
  return ROAM_ORDER[(ROAM_ORDER.indexOf(mode) + 1) % ROAM_ORDER.length];
}
function syncRoamControls() {
  const mode = roamMode(), next = roamNext(mode), text = habitText(), names = text.roamNames;
  const quick = quickTools.querySelector('[data-quick="roam"]');
  if (quick) {
    const icon = quick.querySelector('.ic');
    if (quick.dataset.mode !== mode) {
      quick.dataset.mode = mode;
      if (icon) icon.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${ROAM_ICONS[mode]}</svg>`;
    }
    quick.setAttribute('aria-pressed', String(mode !== 'off'));
    const quickTitle = text.roamQuick(names[mode], names[next]);
    if (quick.title !== quickTitle) {
      quick.title = quickTitle;
      quick.setAttribute('aria-label', quickTitle);
    }
  }
  const toggle = $('toggle-roam');
  if (toggle) {
    const menuTitle = text.roamLabel + ' · ' + text.roamMenu(names[mode], names[next]);
    toggle.setAttribute('aria-checked', String(mode !== 'off'));
    if (toggle.title !== menuTitle) toggle.title = menuTitle;
    toggle.setAttribute('aria-label', menuTitle);
    const label = toggle.querySelector('[data-i18n="roam"]'), hint = toggle.querySelector('[data-i18n="roamHint"]');
    if (label) label.textContent = text.roamLabel;
    if (hint) hint.textContent = text.roamMenu(names[mode], names[next]);
  }
}
function cycleRoam() {
  const next = roamNext(roamMode());
  habits.roamMode = next;
  saveHabits();
  const enabled = next !== 'off';
  // Set our copy first so the host's configure echo is not mistaken for an
  // external on/off toggle (which would reset calm to the default rhythm).
  if (options.roam !== enabled) {
    options.roam = enabled;
    if (native) send({ type: 'preference', field: 'roam', value: enabled });
  }
  syncRoamControls();
  updateMood();
}

function send(action) {
  if (native) { native.action(action); return; }
  if (action.type === 'read') {
    const result = snapshot.results?.find(r => r.id === action.resultId);
    if (result && !result.read) { result.read = true; const session = snapshot.sessions.find(s => s.id === result.sessionId); if (session) session.unread = Math.max(0, (session.unread ?? 0) - 1); }
    render();
  }
  if (action.type === 'select') {
    const session = snapshot.sessions.find(session => session.id === action.sessionId);
    if (session) snapshot = { ...snapshot, ...session, sessionId: session.id };
    render();
  }
}

function setCopyNode(id, key) { const node = $(id); node.dataset.i18n = key; node.textContent = uiCopy()[key]; }
function characterStatus(key, ...args) {
  characterFeedback = { key, args }; delete $('character-status').dataset.i18n;
  const value = uiCopy()[key]; $('character-status').textContent = typeof value === 'function' ? value(...args) : value;
}
function refreshPreviewCopy() {
  const view = previewCharacter; if (!view) return;
  for (const option of $('character-action').options) { const word = view.vocab.find(word => word.id === option.value); if (word) option.textContent = wordName(word); }
  const selected = $('character-scheme').value; fillSchemes(view, previewScheme); $('character-scheme').value = selected;
  $('character-about').textContent = nameIn(view.about);
  $('character-credit').textContent = uiCopy().authorCredit(view.author ?? uiCopy().unknownAuthor, view.credits?.map(c => c.name).join('、') ?? '', view.builtin ? uiCopy().builtinLicense : view.license ?? uiCopy().authorLicense);
}
function applyLocale() {
  const locale = notificationLocale(); if (renderedLocale === locale) return;
  renderedLocale = locale;
  const text = uiCopy(), notice = notificationCopy(locale);
  document.documentElement.lang = locale === 'zh' ? 'zh-CN' : 'en'; document.title = text.title;
  const lookup = key => key.startsWith('notice:') ? notice[key.slice(7)] : key.startsWith('demo:') ? text.demoButtons[key.slice(5)] : text[key];
  for (const [attribute, target] of [['data-i18n', null], ['data-i18n-aria-label', 'aria-label'], ['data-i18n-placeholder', 'placeholder'], ['data-i18n-title', 'title']]) {
    for (const node of document.querySelectorAll(`[${attribute}]`)) {
      const value = lookup(node.getAttribute(attribute));
      if (typeof value !== 'string') throw new Error(`Missing locale text: ${node.getAttribute(attribute)}`);
      if (target) node.setAttribute(target, value); else node.textContent = value;
    }
  }
  refreshHabitCopy();
  activeName = activeView ? nameIn(activeView.name) : text.defaultName;
  $('chat-character').textContent = activeName; $('menu-name').textContent = activeName;
  pet.setAttribute('aria-label', text.petLabel(activeName));
  if (bubbleResult) bubble.setAttribute('aria-label', text.finalReply(snapshot.sessions.find(session => session.id === bubbleResult.sessionId)?.label ?? activeName));
  if (libraryState) for (const option of $('character-select').options) { const view = libraryState.characters.find(view => view.id === option.value); if (view) option.textContent = nameIn(view.name); }
  refreshPreviewCopy(); characterStatus(characterFeedback.key, ...characterFeedback.args);
  if (currentNotice && !interaction.hidden) {
    const value = notificationPresentation(currentNotice, locale, body?.words ?? []);
    $('interaction-title').textContent = value.title; $('interaction-preview').textContent = value.body;
  }
  if (toastNotice && !$('toast').hidden) { const value = appNoticeCopy(toastNotice, locale); $('toast-title').textContent = value.title; $('toast-body').textContent = value.body; }
  refreshCompanionCopy();
  trayKey = undefined;
}

function bounds() { return { W: innerWidth, H: innerHeight, floorY: innerHeight - 24, S: options.size / 256 }; }
function previewBounds() { const el = $('character-preview'); return { W: el.clientWidth, H: el.clientHeight, floorY: el.clientHeight - 14, S: Math.min(el.clientWidth, el.clientHeight - 22) / 256 }; }
function position() {
  const layout = body?.layout;
  const box = layout?.box;
  // Bounds are applied inside the figure frame. Reanchor once its new geometry arrives.
  if (resizeLayout && layout !== resizeLayout && box?.w > 0 && box?.h > 0) {
    for (const panel of [bubble, $('work-status'), inputDisplay, petDialogue, interaction, companionInvitation, companionFeedback, ...panels, $('attention')]) panelAnchors.delete(panel);
    resizeLayout = undefined;
  }
  if (box) {
    pet.hidden = false;
    x = box.x; y = box.y;
    // Keep the invisible input region on pixel boundaries while the artwork
    // breathes at subpixel precision. Round outwards to contain the whole body.
    const left = Math.floor(x), top = Math.floor(y);
    Object.assign(pet.style, { left: `${left}px`, top: `${top}px`, width: `${Math.max(1, Math.ceil(x + box.w) - left)}px`, height: `${Math.max(1, Math.ceil(y + box.h) - top)}px` });
    pet.dataset.mode = layout.mode; pet.dataset.pressing = String(layout.pressing);
    pet.style.cursor = layout.cursor || 'grab';
  }
  const anchor = layout?.bubble ?? { x: x + options.size / 2, y };
  for (const panel of [bubble, $('work-status'), inputDisplay, petDialogue, interaction, companionInvitation, companionFeedback, ...panels]) {
    if (panel.hidden) { panelAnchors.delete(panel); continue; }
    // DSH adaptation: speech bubbles, the work-status pill and the live input
    // mirror follow the pet every frame, so they keep floating above the body
    // as it walks/roams (menus and panels still stay where they were opened).
    if (panel === inputDisplay || panel === bubble || panel === petDialogue || panel === interaction || panel === companionInvitation || panel === companionFeedback || panel.id === 'work-status') panelAnchors.set(panel, { ...anchor });
    else if (!panelAnchors.has(panel)) panelAnchors.set(panel, { ...anchor });
    const panelAnchor = panelAnchors.get(panel);
    const pw = panel.offsetWidth, ph = panel.offsetHeight;
    const { x: px, y: py } = panelPosition(panelAnchor, { width: pw, height: ph }, { width: innerWidth, height: innerHeight });
    panel.style.left = `${px}px`; panel.style.top = `${py}px`;
    panel.style.setProperty('--tail', `${Math.max(22, Math.min(pw - 22, panelAnchor.x - px))}px`);
  }
  // The input mirror floats just above an older reply instead of covering it.
  if (!inputDisplay.hidden && !bubble.hidden) {
    const replyTop = bubble.getBoundingClientRect().top;
    const inputTop = parseFloat(inputDisplay.style.top) || 0;
    if (inputTop + inputDisplay.offsetHeight > replyTop - 8) inputDisplay.style.top = `${Math.max(8, replyTop - inputDisplay.offsetHeight - 8)}px`;
  }
  // The pet's own speech sits above the person's live input mirror, never on top of it.
  if (!petDialogue.hidden && !inputDisplay.hidden) {
    const inputTop = parseFloat(inputDisplay.style.top) || 0;
    const dialogueTop = parseFloat(petDialogue.style.top) || 0;
    if (dialogueTop + petDialogue.offsetHeight > inputTop - 8) petDialogue.style.top = `${Math.max(8, inputTop - petDialogue.offsetHeight - 8)}px`;
  }
  const attention = $('attention');
  attention.hidden = !inboxState.total || panels.some(p => !p.hidden);
  const holding = !attention.hidden && (attention.matches(':hover') || document.activeElement === attention);
  if (!holding) panelAnchors.delete(attention);
  else if (!panelAnchors.has(attention)) { const b = attention.getBoundingClientRect(); panelAnchors.set(attention, { x: b.x, y: b.y }); }
  const point = panelAnchors.get(attention) ?? { x: Math.max(8, Math.min(innerWidth - 55, anchor.x + options.size * .25)), y: Math.max(8, Math.min(innerHeight - 38, anchor.y + 15)) };
  Object.assign(attention.style, { left: `${Math.round(Math.max(8, Math.min(innerWidth - attention.offsetWidth - 8, point.x)))}px`, top: `${Math.round(Math.max(8, Math.min(innerHeight - attention.offsetHeight - 8, point.y)))}px` });
}
function speak(result) {
  if (dictationMuted) return;
  const source = snapshot.sessions.find(session => session.id === result.sessionId);
  const preview = replyPreview(result.text);
  $('bubble-status').textContent = source?.label ?? '';
  bubble.setAttribute('aria-label', uiCopy().finalReply(source?.label ?? activeName));
  bubbleSession = result.sessionId; bubbleResult = result;
  $('bubble-session').hidden = !bubbleSession;
  $('bubble-expand').hidden = !preview.long;
  bubble.hidden = false;
  panelAnchors.delete(bubble);
  bubble.classList.remove('pop'); void bubble.offsetWidth; bubble.classList.add('pop');
  speech = createSpeech({ text: preview.text, node: $('bubble-text'), immediate: reduced, onCharacter: ch => { sfx.babble(ch); body?.talk(); } });
  // Reply narration is owned by dsh-dfy-voice (yu01). Do not also send the
  // bubble preview to the old Breeze bridge here, or two voices overlap.
  shownResults.add(result.id);
  speechExpires = Infinity;
  bubble.dataset.typing = String(!speech.done);
  $('bubble-reveal').hidden = speech.done;
  position();
}
function hideInputDisplay() {
  inputDisplay.classList.remove('fading');
  inputDisplay.hidden = true;
  inputDisplayState = { phase: 'idle', text: '', hideAt: 0, fadeAt: 0 };
  panelAnchors.delete(inputDisplay);
  syncVoiceQuickTools();
}
function inputDisplayMarkup(live) {
  const mode = live ? 'live' : 'settled';
  if (inputDisplay.dataset.mode === mode) return;
  inputDisplay.dataset.mode = mode;
  // The live and settled bubble bodies are the same ones Coopanion builds in pet-app.js addLine/drawLine.
  inputDisplay.innerHTML = live
    ? '<p class="b-text"><span class="fin"></span><span class="interim"></span><span class="caret" aria-hidden="true"></span></p><div class="b-foot"><span class="b-hint"></span><button class="b-cancel" type="button">取消</button></div>'
    : '<p class="b-text"></p>';
}
function setInputDisplay(message) {
  const phase = message.phase;
  if (phase === 'idle') { hideInputDisplay(); return; }
  if (!['typing', 'listening', 'transcribing', 'sent'].includes(phase)) return;
  const text = typeof message.text === 'string' ? message.text.replace(/\0/g, '').slice(0, 4000) : '';
  if ((phase === 'typing' || phase === 'sent') && !text.trim()) { if (phase === 'typing') hideInputDisplay(); return; }
  const previousPhase = inputDisplayState.phase;
  const voiceCue = phase === 'listening'
    ? (previousPhase !== 'listening' ? 'listenStart' : '')
    : (previousPhase === 'listening' && (phase === 'transcribing' || phase === 'sent') ? 'listenEnd' : '');
  const now = performance.now(), wasHidden = inputDisplay.hidden, live = phase !== 'sent';
  inputDisplayState = { phase, text, hideAt: phase === 'sent' ? now + 8000 : phase === 'typing' ? now + 20000 : 0, fadeAt: 0 };
  if (voiceCue && sfx.isOn() && !dictationMuted) { sfx.unlock(); sfx[voiceCue](); }
  syncVoiceQuickTools();
  inputDisplayMarkup(live);
  inputDisplay.classList.remove('fading');
  inputDisplay.classList.toggle('settled', !live);
  inputDisplay.dataset.phase = phase;
  if (live) {
    inputDisplay.querySelector('.fin').textContent = text;
    inputDisplay.querySelector('.interim').textContent = '';
    inputDisplay.querySelector('.caret').hidden = false;
    inputDisplay.querySelector('.b-hint').textContent = phase === 'listening' ? '正在倾听…' : phase === 'transcribing' ? '正在识别…' : '正在输入…';
    inputDisplay.querySelector('.b-cancel').hidden = phase !== 'listening';
  } else inputDisplay.querySelector('.b-text').textContent = text;
  inputDisplay.hidden = false;
  if (wasHidden) { inputDisplay.classList.remove('pop'); void inputDisplay.offsetWidth; inputDisplay.classList.add('pop'); }
  panelAnchors.delete(inputDisplay);
  position();
}
// ---- DSH adaptation: pet_say / pet_ask overhead dialogue ----
// Bubble styling follows the external Coopanion pet's lines; the contract is
// AGPL-3.0-or-later (see tools.ts / pet-app.js in cortico-world-desktop-pet).
const DIALOGUE_WORDS = {
  '开心': 'happy', '高兴': 'happy', '笑': 'laugh', '大笑': 'laugh', '眨眼': 'wink', '害羞': 'shy', '生气': 'angry', '惊讶': 'surprised',
  '困': 'sleepy', '打哈欠': 'yawn', '伸懒腰': 'stretch', '点头': 'nod', '摇头': 'shake', '转圈': 'spin', '跳': 'hop', '蹦': 'hop',
  '鼓掌': 'clap', '挥手': 'wave', '比心': 'love', '飞吻': 'kiss', '思考': 'think', '疑惑': 'confused', '得意': 'smug', '委屈': 'sad',
};
let petDialogueCurrent = null;
const dialogueQueue = [];
function dialogueWord(raw) { const key = String(raw).trim(); return DIALOGUE_WORDS[key] ?? key; }
function playDialogueWords(words) {
  if (reduced || asleep || !body || !activeView) return;
  const layout = body.layout;
  // One action at a time: never cut off a gesture that is still playing.
  if (!layout || layout.busy || layout.moving || pressing || dragging || companion.active || ['air', 'drag', 'crouch', 'wake', 'sleep', 'sit'].includes(layout.mode)) return;
  for (const raw of words) {
    const word = dialogueWord(raw);
    const vocab = activeView.vocab;
    // 词表里的动作可以写 id，也可以写它自己的名字（比如深深·动作库的“吃白饭”）。
    const named = (list, key) => vocab.find(item => (item.names?.[notificationLocale()] ?? []).includes(key)) ?? vocab.find(item => Object.values(item.names ?? {}).some(names => Array.isArray(names) && names.includes(key)));
    const entry = vocab.find(item => item.id === word) ?? named(vocab, String(raw).trim()) ?? (word !== raw ? named(vocab, String(raw).trim()) : undefined);
    if (!entry || entry.lasting || PERFORM_BLOCKED.has(entry.id)) continue;
    if (!body.words || body.words.includes(entry.id)) { try { act(body, activeView, entry.id); } catch { /* the bubble still shows the words */ } return; }
  }
}
function triggerDialogueInline(current, shown) {
  for (const marker of current.beat.inline) {
    if (marker.at <= shown && !current.fired.has(marker)) { current.fired.add(marker); playDialogueWords([marker.action]); }
  }
}
function startDialogueBeat() {
  const current = petDialogueCurrent;
  if (!current || current.kind !== 'say') return;
  current.beat = current.beats[current.beatIndex];
  current.fired = new Set();
  current.speech = null; current.expires = Infinity;
  playDialogueWords(current.beat.actions);
  petDialogue.hidden = false; petDialogue.className = 'bubble pet-dialogue interactive pop'; petDialogue.dataset.kind = 'say'; petDialogue.dataset.typing = 'true'; petDialogue.style.maxWidth = '';
  petDialogue.innerHTML = '<p class="b-text"><span class="pd-text"></span></p>';
  petDialogue.setAttribute('aria-label', current.beat.text || uiCopy().petName || activeName);
  const node = petDialogue.querySelector('.pd-text');
  current.speech = createSpeech({ text: current.beat.text, node, immediate: reduced, onCharacter: (ch, shown) => { sfx.babble(ch); body?.talk(); triggerDialogueInline(current, shown); } });
  if (reduced) { current.speech.finish(); triggerDialogueInline(current, Array.from(current.beat.text).length); }
  panelAnchors.delete(petDialogue);
  position();
}
function renderDialogueAsk(current) {
  petDialogue.hidden = false; petDialogue.className = 'bubble pet-dialogue interactive pop'; petDialogue.dataset.kind = 'ask'; petDialogue.dataset.typing = 'false'; petDialogue.style.maxWidth = '';
  const question = document.createElement('p'); question.className = 'b-text pd-question'; question.textContent = current.question;
  petDialogue.replaceChildren(question);
  petDialogue.setAttribute('aria-label', current.question);
  if (current.options.length) {
    const list = document.createElement('div'); list.className = 'pd-options';
    current.options.forEach((label, index) => {
      const button = document.createElement('button'); button.type = 'button'; button.className = 'pd-option'; button.dataset.index = String(index); button.textContent = label;
      button.addEventListener('click', event => { event.stopPropagation(); answerPetDialogue(index); });
      list.append(button);
    });
    petDialogue.append(list);
  }
  if (current.allowOwnAnswer !== false) {
    const form = document.createElement('form'); form.className = 'pd-own';
    const input = document.createElement('input'); input.className = 'pd-input'; input.type = 'text'; input.maxLength = 1000; input.autocomplete = 'off'; input.placeholder = '自己写回答…'; input.setAttribute('aria-label', '自己写回答');
    const send = document.createElement('button'); send.type = 'submit'; send.className = 'pd-send'; send.textContent = '发送';
    form.addEventListener('submit', event => { event.preventDefault(); const value = input.value.trim(); if (!value) { input.focus(); return; } answerPetDialogue(undefined, value); });
    form.append(input, send); petDialogue.append(form);
  }
  const foot = document.createElement('div'); foot.className = 'b-foot';
  const hint = document.createElement('span'); hint.className = 'b-hint'; hint.textContent = current.options.length ? '选一个回答，或自己写' : '写一个回答';
  const dismiss = document.createElement('button'); dismiss.type = 'button'; dismiss.className = 'pd-dismiss'; dismiss.textContent = '不答';
  dismiss.addEventListener('click', event => { event.stopPropagation(); dismissPetDialogue(); });
  foot.append(hint, dismiss); petDialogue.append(foot);
  panelAnchors.delete(petDialogue);
  position();
}
function drainDialogueQueue() {
  if (dictationMuted || petDialogueCurrent || !dialogueQueue.length) return;
  const item = dialogueQueue.shift();
  petDialogueCurrent = item;
  if (item.kind === 'say') { item.beatIndex = 0; item.speech = null; item.expires = Infinity; hideBubble(); startDialogueBeat(); }
  else if (item.kind === 'ask') { hideBubble(); renderDialogueAsk(item); }
}
function finishPetDialogue() {
  const current = petDialogueCurrent;
  if (current) current.speech = null;
  petDialogueCurrent = null;
  petDialogue.hidden = true; petDialogue.className = 'bubble pet-dialogue'; petDialogue.replaceChildren(); petDialogue.dataset.typing = 'false';
  panelAnchors.delete(petDialogue);
  drainDialogueQueue();
}
function answerPetDialogue(index, text) {
  const current = petDialogueCurrent;
  if (!current || current.kind !== 'ask' || current.answered) return;
  current.answered = true;
  native?.action(index === undefined ? { type: 'pet-dialogue-answer', id: current.id, text } : { type: 'pet-dialogue-answer', id: current.id, index });
  finishPetDialogue();
}
function dismissPetDialogue() {
  const current = petDialogueCurrent;
  if (!current || current.kind !== 'ask' || current.answered) return;
  current.answered = true;
  native?.action({ type: 'pet-dialogue-cancel', id: current.id });
  finishPetDialogue();
}
function cancelPetDialogue(id) {
  for (let i = dialogueQueue.length - 1; i >= 0; i--) if (dialogueQueue[i].id === id) dialogueQueue.splice(i, 1);
  for (let i = mutedDialogueMessages.length - 1; i >= 0; i--) if (mutedDialogueMessages[i].id === id) mutedDialogueMessages.splice(i, 1);
  if (petDialogueCurrent?.id === id) finishPetDialogue();
}
function setPetDialogue(message) {
  if (!message || typeof message !== 'object') return;
  if (message.kind === 'cancel') { cancelPetDialogue(message.id); return; }
  if (dictationMuted) { mutedDialogueMessages.push(message); return; }
  if (message.kind === 'say') {
    const beats = Array.isArray(message.beats) ? message.beats.map(beat => ({ text: String(beat?.text ?? '').slice(0, 2000), actions: Array.isArray(beat?.actions) ? beat.actions.slice(0, 12) : [], inline: Array.isArray(beat?.inline) ? beat.inline.filter(marker => marker && Number.isFinite(marker.at)).slice(0, 24) : [] })).filter(beat => beat.text) : [];
    if (!beats.length) return;
    for (let i = dialogueQueue.length - 1; i >= 0; i--) if (dialogueQueue[i].kind === 'ask') dialogueQueue.splice(i, 1);
    if (petDialogueCurrent?.kind === 'ask') finishPetDialogue();
    dialogueQueue.push({ kind: 'say', id: message.id, beats });
    drainDialogueQueue();
    return;
  }
  if (message.kind === 'ask') {
    const question = String(message.question ?? '').trim(); if (!question) return;
    for (let i = dialogueQueue.length - 1; i >= 0; i--) if (dialogueQueue[i].kind === 'ask') dialogueQueue.splice(i, 1);
    if (petDialogueCurrent?.kind === 'ask') finishPetDialogue();
    dialogueQueue.push({ kind: 'ask', id: message.id, question, options: Array.isArray(message.options) ? message.options.map(String).slice(0, 3) : [], allowOwnAnswer: message.allowOwnAnswer !== false, answered: false });
    drainDialogueQueue();
  }
}
function showNextReply() {
  if (dictationMuted || !bubble.hidden || !interaction.hidden || panels.some(p => !p.hidden) || pressing || dragging) return;
  const result = unreadReplies(snapshot, acknowledgedResults).find(r => r.sessionId === snapshot.sessionId && !shownResults.has(r.id));
  if (result) speak(result);
}
function completionHasReply(notice) {
  return ['completed', 'reply', 'goal-progress'].includes(notice?.category) && notice.sessionId === snapshot.sessionId &&
    snapshot.results?.some(result => result.id === `${notice.sessionId}:${notice.turn}:${notice.seq}`);
}
function acknowledge(result) {
  if (!result || result.read) return;
  // Use the identities captured when this reply was shown. A new turn arriving
  // during reading remains unread, even if it belongs to the same session.
  for (const id of result.unreadIds ?? [result.id]) {
    if (acknowledgedResults.has(id)) continue;
    acknowledgedResults.add(id); send({ type: 'read', resultId: id });
  }
}
function openReader(result, queue) {
  if (!result) return;
  interaction.hidden = true;
  clearTimeout(touchTimer); touchBlockedUntil = performance.now() + 1000;
  panels.forEach(p => { p.hidden = true; }); hideBubble(); reader.hidden = false;
  readerResult = result; readerQueue = queue;
  const source = snapshot.sessions.find(s => s.id === result.sessionId);
  $('reader-title').textContent = source?.label ?? uiCopy().sessionReply;
  $('reader-detail').textContent = `${source?.project ?? ''} · ${sessionTime({ updatedAt: result.time }, notificationLocale())}`;
  renderReplyMarkdown($('reader-text'), result.text); $('reader-text').scrollTop = 0;
  updateReaderNavigation(); acknowledge(result); updateMood(); position(); $('reader-text').focus();
}
function updateReaderNavigation() {
  const copy = notificationCopy(notificationLocale());
  $('reader-caption').textContent = copy.replyCaption; $('reader-inbox').textContent = copy.inbox; $('reader-inbox').hidden = !readerQueue;
  $('reader-session').textContent = copy.continue; $('reader-prev').ariaLabel = copy.previous; $('reader-next').ariaLabel = copy.next;
  const history = readerQueue ?? (snapshot.results ?? []).filter(r => r.sessionId === readerResult?.sessionId);
  const index = history.findIndex(r => r.id === readerResult?.id);
  $('reader-count').textContent = `${Math.max(1, index + 1)} / ${Math.max(1, history.length)}`;
  $('reader-prev').disabled = index <= 0; $('reader-next').disabled = index < 0 || index >= history.length - 1;
  if (readerResult) {
    const source = snapshot.sessions.find(session => session.id === readerResult.sessionId);
    $('reader-detail').textContent = `${source?.project ?? ''} · ${sessionTime({ updatedAt: readerResult.time }, notificationLocale())}`;
  }
}
function react(mood) { reactionMood = mood; reactionUntil = performance.now() + 700; }
function act(actor, pack, word) {
  if (pack?.vocab.some(w => w.id === word) && (!actor.words || actor.words.includes(word))) actor.do(word);
}

// ---- DSH adaptation: interactive reactions, idle habits, quick tools ----
function refreshHabitCopy() {
  const text = habitText();
  $('open-play-label').textContent = text.menuPlay; $('open-play-hint').textContent = text.menuPlayHint;
  $('open-habits-label').textContent = text.menuHabits; $('open-habits-hint').textContent = text.menuHabitsHint;
  $('play-caption').textContent = text.playCaption; $('play-title').textContent = text.playTitle;
  $('play-close').setAttribute('aria-label', text.close); $('habits-close').setAttribute('aria-label', text.close);
  $('habits-caption').textContent = text.menuHabits; $('habits-intro').textContent = text.touchHint;
  $('habit-wake-label').textContent = text.wake; $('habit-wake-hint').textContent = text.wakeHint;
  $('habit-wake-all').textContent = text.wakeAll; $('habit-wake-poke').textContent = text.wakePoke;
  $('habit-wake-custom').textContent = text.wakeCustom; $('habit-wake-none').textContent = text.wakeNone;
  $('habit-idle-label').textContent = text.idle; $('habit-idle-hint').textContent = text.idleHint;
  $('habit-idle-off').textContent = text.idleOff; $('habit-idle-calm').textContent = text.idleCalm; $('habit-idle-lively').textContent = text.idleLively;
  $('habit-quick-label').textContent = text.quick; $('habit-quick-hint').textContent = text.quickHint;
  $('habits-gaze').textContent = text.gaze; $('habit-reset').textContent = text.reset;
  quickTools.setAttribute('aria-label', text.quick);
  renderHabitChips(); syncHabitControls(); renderQuickTools();
  if (!$('play-panel').hidden) renderPlayPanel();
}
function renderHabitChips() {
  const text = habitText();
  $('habit-kinds').replaceChildren(...WAKE_KINDS.map(kind => {
    const button = document.createElement('button'); button.type = 'button'; button.dataset.kind = kind; button.textContent = text.kinds[kind];
    button.onclick = () => { habits.wakeKinds = WAKE_KINDS.filter(item => item === kind ? !habits.wakeKinds.includes(kind) : habits.wakeKinds.includes(item)); saveHabits(); syncHabitControls(); };
    return button;
  }));
  $('habit-quick').replaceChildren(...HABIT_QUICK.map(item => {
    const button = document.createElement('button'); button.type = 'button'; button.dataset.quick = item.id; button.textContent = text.quickItems[item.id];
    button.onclick = () => {
      const chosen = HABIT_QUICK.map(q => q.id).filter(id => habits.quick.includes(id));
      habits.quick = chosen.includes(item.id) ? chosen.filter(id => id !== item.id) : [...chosen, item.id];
      saveHabits(); syncHabitControls(); renderQuickTools();
    };
    return button;
  }));
}
function syncHabitControls() {
  $('habit-wake').value = habits.wakeOn;
  $('habit-kinds').hidden = habits.wakeOn !== 'custom';
  for (const button of $('habit-kinds').children) button.setAttribute('aria-pressed', String(habits.wakeKinds.includes(button.dataset.kind)));
  $('habit-idle').value = habits.idle;
  for (const button of $('habit-quick').children) button.setAttribute('aria-pressed', String(habits.quick.includes(button.dataset.quick)));
}
function saveHabits() {
  try { localStorage.setItem(HABITS_KEY, JSON.stringify(habits)); } catch { /* the pet still works for this run */ }
  if (native?.habits?.save) void native.habits.save({ ...habits, wakeKinds: [...habits.wakeKinds], quick: [...habits.quick] }).catch(() => {});
  $('habit-saved').textContent = habitText().saved;
  clearTimeout(habitSavedTimer);
  habitSavedTimer = setTimeout(() => { $('habit-saved').textContent = ''; }, 1600);
}
function idleDelay() { return habits.idle === 'lively' ? 3500 + Math.random() * 3500 : 9000 + Math.random() * 9000; }
function touchReactionAllowed(kind) {
  if (habits.wakeOn === 'all') return true;
  if (habits.wakeOn === 'poke') return kind === 'poke';
  if (habits.wakeOn === 'custom') return habits.wakeKinds.includes(kind === 'crash' ? 'throw' : kind);
  return false;
}
function reactFromTouch(kind) {
  if (!touchReactionAllowed(kind)) return;
  if (asleep && kind === 'pet') return;
  if (kind === 'poke') {
    const now = performance.now();
    pokeHeat.index = now - pokeHeat.at > 1600 ? 0 : (pokeHeat.index + 1) % 4;
    pokeHeat.at = now;
    react(['surprised', 'pout', 'shy', 'happy'][pokeHeat.index]);
  } else if (kind === 'pet') { petHeat = (petHeat + 1) % 2; react(petHeat ? 'shy' : 'love'); }
  else if (kind === 'throw') react('flustered');
  else if (kind === 'drop') react('surprised');
  else if (kind === 'crash') react('dizzy');
  sayFromTouch(kind);
}
// ---- DSH adaptation: 大肥鱼 被戳/摸/拎/丢时的亲口回话（2026-12-24）----
// 旧 Coopanion 桌宠被触摸会冒自己的话；搬到 DSH 后只剩表情。这里接回台词，
// 并在声音开关打开时走本机 19390 语音桥（yu01 音色）。不抢 DSH 回复与 pet_say 的气泡。
const TOUCH_LINES = {
  poke: [
    '哎呀！别戳啦，再戳就生气了哦？库！',
    '哼，戳我干嘛……好啦好啦，理你一下库。',
    '喂喂，按一下就够啦，库！',
    '唔…又来？大肥鱼脾气好，不跟你计较库。',
  ],
  pet: [
    '嘿嘿，摸摸头……再多摸一下嘛库。',
    '唔嗯……大肥鱼最喜欢被摸头了库。',
    '摸摸就乖，等下可别又拎我库。',
  ],
  throw: [
    '又把我甩出去！晕乎乎的大肥鱼要找你算账的库！',
    '又甩我！摔得我头晕眼花，这个记在小本本上了，库！',
    '喂——别丢啦！大肥鱼又不是沙包，库！',
    '刚站稳又来？我的小本本快写不下了库！',
  ],
  drop: [
    '呼……总算落地了，轻点儿放嘛，库。',
    '放我下来啦，大肥鱼脚都软了库。',
  ],
  crash: [
    '摔晕了…大肥鱼先躺平歇一会儿，等会儿再找你算账库…',
    '眼冒星星了…这次真的记满小本本了，库…',
    '呜…又摔我，大肥鱼趴这儿不起来了库…',
  ],
};
const touchLineHeat = { poke: 0, pet: 0, throw: 0, drop: 0, crash: 0 };
let touchSaySeq = 0;
function sayFromTouch(kind) {
  const pool = TOUCH_LINES[kind];
  if (!pool || !pool.length) return;
  const text = pool[touchLineHeat[kind]++ % pool.length];
  // 正在显示 DSH 回复 / 互动面板 / 宠物对话时不打断，只做表情。
  if (petDialogueCurrent || !petDialogue.hidden || dialogueQueue.length || !bubble.hidden || !interaction.hidden || panels.some(p => !p.hidden)) return;
  dialogueQueue.push({ kind: 'say', id: `touch-${++touchSaySeq}`, beats: [{ text, actions: [], inline: [] }] });
  drainDialogueQueue();
  speakVoice(text);
}
function idleHabitChoices(mode) {
  const pool = mode === 'lively' ? IDLE_HABIT_WORDS : IDLE_CALM_WORDS;
  return pool.filter(id => activeView?.vocab.some(word => word.id === id) && (!body?.words || body.words.includes(id)));
}
function maybeIdleHabit(now, preview = false) {
  if (habits.idle === 'off' || (!preview && now < nextHabitAt)) return false;
  // "不乱动" is the old switch's strongest stance: no autonomous hops,
  // stretches or expressions either. Choosing an idle habit can preview only
  // after the walk switch has been turned back on.
  if (roamMode() === 'off') return false;
  if (!body || !activeView || document.hidden || reduced || asleep || pressing || dragging || hovered || quickHovered) return false;
  // The habits panel stays open while choosing, so let the character demonstrate
  // the setting behind it. Other panels and bubbles still pause the routine.
  if (panels.some(p => !p.hidden && p !== $('habits-panel')) || !bubble.hidden || !interaction.hidden || !companionInvitation.hidden) return false;
  const layout = body.layout;
  if (!layout || layout.mode !== 'idle' || layout.busy || layout.moving) return false;
  const activity = sessionActivity(attentionSnapshot);
  // DSH may leave the displayed mood at "happy" after a task finishes. Waiting,
  // errors and pending requests still pause; ordinary task activity does not,
  // so the chosen idle habit remains visible while the assistant is working.
  if (activity.waiting || activity.errors || pendingRequests().length) return false;
  const choices = idleHabitChoices(habits.idle);
  if (!choices.length) { nextHabitAt = now + 60000; return false; }
  act(body, activeView, choices[Math.floor(Math.random() * choices.length)]);
  nextHabitAt = now + (preview ? Math.min(idleDelay(), 1800) : idleDelay());
  return true;
}
// ---- DSH adaptation: hover quick buttons ----
// Round dark-glass buttons with line icons: the same shape, sizes and spacing
// as Coopanion's hover tools, adapted to the Harness pet's own quick actions.
const QUICK_ICONS = {
  chat: '<path d="M6 4.5h12a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3h-6l-4.5 3.5v-3.5H6a3 3 0 0 1-3-3v-7a3 3 0 0 1 3-3z"/>',
  voice: '<rect x="8.5" y="3" width="7" height="11.5" rx="3.5"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  pet: '<path d="M12 19.5s-7-4.3-7-9.6a3.9 3.9 0 0 1 7-2.4 3.9 3.9 0 0 1 7 2.4c0 5.3-7 9.6-7 9.6z"/>',
  play: '<path d="M12 3.6l2.2 5.1 5.5.5-4.2 3.7 1.3 5.4L12 15.5l-4.8 2.8 1.3-5.4-4.2-3.7 5.5-.5z"/>',
  roam: '<path d="M4 16a8 8 0 0 1 16 0"/><path d="M12 16V10"/><circle cx="12" cy="16" r="1.2" fill="currentColor"/>',
  sound: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>',
  sleep: '<path d="M20 14.6A8.2 8.2 0 1 1 9.4 4a6.6 6.6 0 0 0 10.6 10.6z"/>',
  guard: '<path d="M12 3l7 3v5.5c0 4.5-2.9 7.6-7 9.5-4.1-1.9-7-5-7-9.5V6z"/><path d="M9 12l2 2 4-4"/>',
};
function syncVoiceQuickTools() {
  const button = quickTools.querySelector('[data-quick="voice"]');
  if (!button) return;
  const active = inputDisplayState.phase === 'listening' || inputDisplayState.phase === 'transcribing';
  button.setAttribute('aria-pressed', String(active));
  const title = habitText().quickItems.voice;
  button.title = active ? `${title} · 正在听写，再点一下结束` : title;
  button.setAttribute('aria-label', button.title);
}
function renderQuickTools() {
  const text = habitText();
  const makeButton = (id, title, svg) => {
    const button = document.createElement('button'); button.type = 'button'; button.dataset.quick = id;
    const icon = document.createElement('span'); icon.className = 'ic'; icon.setAttribute('aria-hidden', 'true');
    icon.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${svg}</svg>`;
    button.append(icon);
    button.title = title; button.setAttribute('aria-label', title); button.onclick = () => runQuickAction(id);
    return button;
  };
  const buttons = mouseGuard ? [] : habits.quick.map(id => HABIT_QUICK.find(item => item.id === id)).filter(Boolean).map(item => {
    const button = makeButton(item.id, text.quickItems[item.id], item.id === 'roam' ? ROAM_ICONS[roamMode()] : QUICK_ICONS[item.id] || '');
    if (item.id === 'roam') button.dataset.mode = roamMode();
    if (item.id === 'voice') {
      const badge = document.createElement('span'); badge.className = 'badge'; badge.textContent = 'Alt×2'; badge.setAttribute('aria-hidden', 'true');
      button.append(badge);
    }
    return button;
  });
  const guard = makeButton('guard', mouseGuard ? text.guardOn : text.quickItems.guard, QUICK_ICONS.guard);
  guard.setAttribute('role', 'switch');
  guard.setAttribute('aria-checked', String(mouseGuard));
  guard.setAttribute('aria-pressed', String(mouseGuard));
  buttons.push(guard);
  quickTools.replaceChildren(...buttons);
  syncVoiceQuickTools();
  syncRoamControls();
  refreshQuickVisibility();
}
function positionQuickTools() {
  const box = body?.layout?.box;
  if (!box) { quickTools.hidden = true; return; }
  const width = quickTools.offsetWidth || 40, height = quickTools.offsetHeight || 40;
  let left = x + box.w + 8;
  if (left + width > innerWidth - 6) left = x - width - 8;
  left = Math.max(6, Math.min(innerWidth - width - 6, left));
  const top = Math.max(6, Math.min(innerHeight - height - 6, y + box.h * .28 - height * .12));
  quickTools.style.left = `${Math.round(left)}px`; quickTools.style.top = `${Math.round(top)}px`;
}
function refreshQuickVisibility() {
  const inGrace = performance.now() < quickGraceUntil;
  const show = (mouseGuard && quickTools.childElementCount > 0) || ((hovered || quickHovered || inGrace) && quickTools.childElementCount > 0 && !panels.some(p => !p.hidden) && bubble.hidden && !pressing && !dragging);
  quickTools.hidden = !show;
  if (show) positionQuickTools();
}
function applyMouseGuard(enabled) {
  const next = enabled === true;
  if (next === mouseGuard) { return; }
  mouseGuard = next;
  if (mouseGuard) {
    pressing = false; dragging = false;
    if (pressedPointerId !== undefined) {
      try { if (pet.hasPointerCapture(pressedPointerId)) pet.releasePointerCapture(pressedPointerId); } catch {}
      pressedPointerId = undefined;
    }
    npcRelocated = false; companionStroke.cancel?.(); body?.pointer('cancel', {});
    closePanels(); interaction.hidden = true;
    quickHovered = false; quickGraceUntil = 0; clearTimeout(quickHideTimer);
  }
  renderQuickTools();
  if (cursorPoint) hit(cursorPoint.x, cursorPoint.y);
  else if (lastHit) { lastHit = false; native?.hit(false); }
}
let localVoiceCapture = null;
function sendLocalVoice(message) {
  try { native?.voice?.audio?.(message); } catch (error) { console.warn('Local voice transport unavailable', error); }
}
async function stopLocalVoiceCapture(captureId, notifyMain = true) {
  const capture = localVoiceCapture;
  if (!capture || capture.id !== captureId) return;
  localVoiceCapture = null;
  capture.discarded = true;
  try { capture.node?.port.postMessage({ type: 'stop' }); } catch {}
  try { capture.source?.disconnect(); } catch {}
  try { capture.node?.disconnect(); } catch {}
  try { capture.gain?.disconnect(); } catch {}
  try { capture.stream?.getTracks?.().forEach(track => track.stop()); } catch {}
  try { await capture.context?.close(); } catch {}
  if (notifyMain) sendLocalVoice({ type: 'stopped', captureId });
}
async function startLocalVoiceCapture(captureId) {
  if (!Number.isInteger(captureId)) return;
  if (localVoiceCapture) await stopLocalVoiceCapture(localVoiceCapture.id, false);
  const capture = { id: captureId, context: null, stream: null, source: null, node: null, gain: null, discarded: false };
  localVoiceCapture = capture;
  try {
    if (!navigator.mediaDevices?.getUserMedia || !window.AudioWorkletNode) throw new Error('此环境不支持本地麦克风采集');
    // Same microphone constraints as the legacy Coopanion desktop pet. The
    // AudioWorklet resamples from the device's native rate to 16 kHz itself.
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: false } });
    capture.stream = stream;
    if (localVoiceCapture !== capture) { stream.getTracks().forEach(track => track.stop()); return; }
    const context = new AudioContext({ latencyHint: 'interactive' });
    capture.context = context;
    await context.audioWorklet.addModule(new URL('./voice-worklet.js', import.meta.url).href);
    if (localVoiceCapture !== capture) { try { await context.close(); } catch {} return; }
    await context.resume();
    const source = context.createMediaStreamSource(stream);
    const node = new AudioWorkletNode(context, 'pet-voice-pcm', { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1, channelCountMode: 'explicit' });
    const gain = context.createGain();
    gain.gain.value = 0; // keep the graph pulling without echoing the microphone
    capture.source = source; capture.node = node; capture.gain = gain;
    node.port.onmessage = event => {
      if (event.data?.type !== 'pcm' || capture.discarded || localVoiceCapture !== capture) return;
      sendLocalVoice({ type: 'audio', captureId, pcm: event.data.pcm });
    };
    source.connect(node); node.connect(gain); gain.connect(context.destination);
    sendLocalVoice({ type: 'started', captureId, sampleRate: context.sampleRate });
  } catch (error) {
    if (localVoiceCapture !== capture) return;
    localVoiceCapture = null;
    setDictationMuted(false);
    try { capture.stream?.getTracks?.().forEach(track => track.stop()); } catch {}
    try { await capture.context?.close(); } catch {}
    sendLocalVoice({ type: 'error', captureId, message: String(error?.message ?? error).slice(0, 180) });
  }
}
function toggleVoiceFromPet() {
  // Unlock this renderer's audio while the pointer/key gesture is still live,
  // then toggle the desktop pet's own local microphone + recognizer.
  sfx.unlock();
  if (native?.action) native.action({ type: 'voice-command', action: 'toggle' });
}
function runQuickAction(id) {
  if (id === 'chat') openChat();
  else if (id === 'pet') react('love');
  else if (id === 'play') openPlayPanel();
  else if (id === 'roam') cycleRoam();
  else if (id === 'sound') $('toggle-sound').click();
  else if (id === 'sleep') $('toggle-sleep').click();
  else if (id === 'guard') {
    if (native?.mouseGuard?.set) {
      Promise.resolve(native.mouseGuard.set(!mouseGuard)).then(value => { if (typeof value === 'boolean') applyMouseGuard(value); }).catch(() => {});
    } else applyMouseGuard(!mouseGuard);
  }
  else if (id === 'voice') {
    // The pet owns the button, the Harness page owns the microphone and draft.
    // Its voice client watches this loopback mailbox and toggles dictation.
    toggleVoiceFromPet();
  }
}
quickTools.addEventListener('pointerenter', () => { quickHovered = true; quickGraceUntil = 0; clearTimeout(quickHideTimer); refreshQuickVisibility(); });
quickTools.addEventListener('pointerleave', () => { quickHovered = false; clearTimeout(quickHideTimer); quickGraceUntil = performance.now() + 420; quickHideTimer = setTimeout(refreshQuickVisibility, 420); });

// ---- DSH adaptation: play every move / expression from the live figure ----
function playableWords() {
  if (!activeView || !body) return [];
  return activeView.vocab.filter(word => !body.words || body.words.includes(word.id)).map(word => ({ id: word.id, label: wordName(word, activeView) }));
}
function updatePlayStatus() {
  const text = habitText(), now = performance.now();
  const word = now < playShowUntil ? playWord : '';
  const selected = word ? playableWords().find(item => item.id === word) : undefined;
  const status = selected ? text.playNow(selected.label) : playableWords().length ? text.playDone : text.playEmpty;
  if ($('play-status').textContent !== status) $('play-status').textContent = status;
  for (const button of $('play-grid').children) button.dataset.playing = String(button.dataset.word === word);
}
function renderPlayPanel() {
  const text = habitText(), words = playableWords();
  const face = words.filter(word => PLAY_EXPRESSION_IDS.has(word.id)), move = words.filter(word => !PLAY_EXPRESSION_IDS.has(word.id));
  $('play-caption').textContent = text.playCaption; $('play-title').textContent = text.playTitle;
  $('play-intro').textContent = text.playIntro(words.length);
  for (const button of document.querySelectorAll('[data-play-filter]')) {
    const filter = button.dataset.playFilter;
    button.textContent = `${filter === 'all' ? text.playAll : filter === 'face' ? text.playFace : text.playMove} ${filter === 'all' ? words.length : filter === 'face' ? face.length : move.length}`;
    button.setAttribute('aria-pressed', String(filter === playFilter));
  }
  const shown = playFilter === 'face' ? face : playFilter === 'move' ? move : words;
  $('play-grid').replaceChildren(...shown.map(word => {
    const button = document.createElement('button'); button.type = 'button'; button.dataset.word = word.id; button.textContent = word.label;
    button.onclick = () => playWordNow(word.id); return button;
  }));
  updatePlayStatus();
}
function playWordNow(id) {
  if (!body || !activeView || !activeView.vocab.some(word => word.id === id) || pressing || dragging) return;
  clearTimeout(touchTimer);
  if (id === 'sleep') { asleep = true; appliedMood = 'sleeping'; }
  else if (asleep) { asleep = false; appliedMood = 'idle'; }
  npcSitPendingUntil = 0; performPendingUntil = 0;
  act(body, activeView, id);
  playWord = id; playShowUntil = performance.now() + 1900;
  clearTimeout(playHighlightTimer);
  playHighlightTimer = setTimeout(() => { playWord = ''; updatePlayStatus(); }, 1900);
  updatePlayStatus(); updateMood();
}
function openPlayPanel() {
  if (!body || !activeView) return;
  interaction.hidden = true; clearTimeout(touchTimer); touchBlockedUntil = performance.now() + 1000;
  panels.forEach(panel => { panel.hidden = true; }); hideBubble(); $('play-panel').hidden = false;
  playWord = ''; playShowUntil = 0; renderPlayPanel(); updateMood(); position(); refreshQuickVisibility();
}
function openHabitsPanel() {
  interaction.hidden = true; clearTimeout(touchTimer); touchBlockedUntil = performance.now() + 1000;
  panels.forEach(panel => { panel.hidden = true; }); hideBubble(); $('habits-panel').hidden = false;
  renderHabitChips(); syncHabitControls(); updateMood(); position(); refreshQuickVisibility();
}
document.querySelectorAll('[data-play-filter]').forEach(button => { button.onclick = () => { playFilter = button.dataset.playFilter; renderPlayPanel(); }; });
$('play-close').onclick = closePanels; $('habits-close').onclick = closePanels;
$('habit-wake').onchange = () => { habits.wakeOn = $('habit-wake').value; saveHabits(); syncHabitControls(); };
$('habit-idle').onchange = () => {
  habits.idle = $('habit-idle').value; saveHabits(); syncHabitControls();
  const now = performance.now();
  nextHabitAt = now + idleDelay();
  maybeIdleHabit(now, true);
};
$('habit-reset').onclick = () => {
  habits = { ...HABITS_DEFAULT, wakeKinds: [...HABITS_DEFAULT.wakeKinds], quick: [...HABITS_DEFAULT.quick] };
  nextHabitAt = performance.now() + idleDelay(); saveHabits(); syncHabitControls(); renderQuickTools();
};

function refreshCompanionCopy() {
  const copy = uiCopy(), summary = companionClient.summary;
  const text = options.companionship === 'off' ? copy.companionDisabled : companionClient.error ? copy.companionUnavailable : summary?.relation.unlocked ? copy.companionFamiliar : summary?.relation.total ? copy.companionProgress(summary.relation.total) : copy.companionNew;
  if ($('companion-status').textContent !== text) $('companion-status').textContent = text;
  if ($('companion-mode').value !== options.companionship) $('companion-mode').value = options.companionship;
  const disabled = options.companionship === 'off' || !!companion.active?.manual;
  if ($('companion-play').disabled !== disabled) $('companion-play').disabled = disabled;
  const hidden = !summary?.invitation.quiet && !(summary?.invitation.laterUntil > Date.now());
  if ($('companion-resume').hidden !== hidden) $('companion-resume').hidden = hidden;
}
function companionBlocked(manual, mood, readingAttention, active) {
  const runtime = notificationState?.runtime, layout = body?.layout;
  return active || mood !== 'idle' || pendingRequests().length > 0 || userInputOccupied() || !interaction.hidden || readingAttention ||
    [...composer.sessions.values()].some(s => !!s.text.trim() || s.phase === 'sending') || pressing || dragging || asleep ||
    !layout || ['air', 'drag', 'crouch'].includes(layout.mode) || layout.busy && !companion.active || hovered && !manual ||
    document.hidden || !!runtime && (runtime.phase !== 'running' || !runtime.visible || runtime.suspended);
}
function companionMessage(text, now = performance.now()) {
  companionFeedback.textContent = text; companionFeedback.hidden = false; companionFeedbackUntil = now + 3000; panelAnchors.delete(companionFeedback);
}
function updateCompanion(now, mood, readingAttention, active) {
  const mode = options.companionship;
  if (mode === 'off' && companion.mode === 'off') return;
  if (now < hourCheckedAt || now - hourCheckedAt >= 1000) { localHour = new Date().getHours(); hourCheckedAt = now; }
  const manual = companionAction === 'play' || companion.active?.manual;
  // A poke's short expression is presentation, not a busy Host session.
  const blocked = companionBlocked(manual, manual ? sessionActivity(attentionSnapshot).mood : mood, readingAttention, active);
  const summary = companionClient.summary;
  const eligible = !!summary?.writable && !companionClient.error && summary.invitation.remaining > 0 && !summary.invitation.quiet && Date.now() >= summary.invitation.laterUntil;
  const inputQuiet = keyboardActivity !== 'idle' || performance.now() - keyboardAt > 2500;
  const result = stepCompanionship(companion, { mode, now, hour: localHour, words: activityWords, occupied: blocked, motionBusy: !!body?.layout?.moving, automatic: roamMode() !== 'off' && !reduced && !inputQuiet && !['pointer', 'work'].includes(npc.reason), eligible: eligible && !npc.walkId && syncLayoutSerial() >= performPendingUntil, unlocked: summary?.relation.unlocked, action: companionAction });
  if (result.showInvitation) diagnosticCounters.event('invitationsShown');
  if (result.hideInvitation && companion.invitation === 'shown' && now >= companion.invitationUntil) diagnosticCounters.event('invitationsExpired');
  companionAction = undefined; companion = result.state;
  diagnosticCounters.activity(companion.active?.kind ?? 'idle');
  pet.dataset.companionship = mode; pet.dataset.companionActivity = companion.active?.kind ?? 'idle';
  if (result.hideInvitation || mode === 'off') companionInvitation.hidden = true;
  if (result.release) {
    if (!result.completed) companionManualId = undefined;
    if (!pressing && !dragging && !['air', 'drag', 'crouch'].includes(body?.layout?.mode)) act(body, activeView, 'stand');
    appliedMood = undefined; actionRestorePending = true; reducedNeedsStep = true;
  }
  if (result.word && !reduced) { act(body, activeView, result.word); reducedNeedsStep = true; }
  if (result.showInvitation) { companionInvitation.hidden = false; panelAnchors.delete(companionInvitation); }
  if (result.reserveInvitation) {
    const epoch = companionClient.epoch;
    void companionClient.request('invite').then(receipt => { if (epoch === companionClient.epoch && companion.invitation === 'pending') companionAction = receipt?.applied ? 'reserved' : 'failed'; });
  }
  if (result.completed && companionManualId) {
    const id = companionManualId; companionManualId = undefined;
    companionMessage(uiCopy().companionPlayed, now); void companionClient.request('play', id);
  }
  // A stroke necessarily hovers the pet. Keep its feedback visible while still
  // yielding to work, reading, input and physical interaction.
  if (companionBlocked(true, sessionActivity(attentionSnapshot).mood, readingAttention, active) || mode === 'off' || now >= companionFeedbackUntil) companionFeedback.hidden = true;
  if (mode !== 'off' && activeView && now >= companionReadAt) { companionReadAt = now + 60000; void companionClient.request('read'); }
  refreshCompanionCopy();
}
function updateNpc(now, active, readingAttention) {
  const runtime = notificationState?.runtime, layout = body?.layout;
  // A manual walk owns the body until its arrived/interrupted event reaches onBody.
  // Do not let automatic exploration stop or replace it in the meantime.
  if (manualWalk) {
    pet.dataset.npcPhase = 'manual'; pet.dataset.npcReason = 'user';
    homeMarker.hidden = true;
    return;
  }
  const lifecycle = document.hidden || !!runtime && (runtime.phase !== 'running' || !runtime.visible || runtime.suspended);
  const user = userInputOccupied() || !interaction.hidden || readingAttention || hovered || pressing || dragging || asleep ||
    [...composer.sessions.values()].some(s => !!s.text.trim() || s.phase === 'sending') || !!companion.active || !!companion.invitation ||
    !layout || layout.busy || ['air', 'drag', 'crouch', 'sleep'].includes(layout.mode);
  const keyboard = performance.now() - keyboardAt <= 2500 ? keyboardActivity : 'unknown';
  const geometryReady = !native?.nativeGeometry || displayGeometry && innerWidth === displayGeometry.contentBounds.width && innerHeight === displayGeometry.contentBounds.height;
  if (!geometryReady && performance.now() - geometryRequestedAt >= 1000) {
    geometryRequestedAt = performance.now(); native?.requestGeometry?.();
  }
  // A held body's x stays at its old foot anchor while box follows the pointer.
  // Only grounded frames describe a footprint relative to the same anchor.
  if (layout && !layout.busy && !['air', 'drag', 'crouch'].includes(layout.mode)) npcGroundLayout = layout;
  // The upstream pet is free to wander the whole desktop. Keep the route
  // engine inside the safe horizontal edges instead of a narrow zone on the
  // right: after the user places it anywhere, it should walk from there too.
  const space = geometryReady ? npcSpace({ width: innerWidth, layout: npcGroundLayout, size: options.size, home: .5, range: .6 }) : null;
  if (space) space.key += ':' + (displayGeometry?.revision ?? 0);
  npcGeometry = space;
  const roam = roamMode();
  // Let the character pack own horizontal wandering (off / calm / free), as
  // upstream Coopanion did. Keep the route state for diagnostics and idle
  // beats, but never let it emit a second walk competing with the pack.
  const result = stepNpc(npc, { enabled: false, pace: roam === 'calm' ? 'calm' : 'free',
    now, space, keyboard, pointer: cursorPoint, layout, words: activityWords, event: npcEvent, relocated: npcRelocated, user, lifecycle,
    // Keep ambient life going while a Harness task is running. Typing, dragging,
    // hovering, an open panel or an interactive request still pauses the route.
    quiet: pendingRequests().length > 0 || ['waiting', 'error'].includes(sessionActivity(attentionSnapshot).mood), canWalk: activeView?.can?.walk === true && localHour >= 7 && localHour < 22 });
  npcEvent = undefined; npcRelocated = false; npc = result.state;
  if (result.stop) body?.stopWalk(result.stop);
  if (result.word && !user) { if (result.word === 'sit') { npcSeated = true; npcSitPendingUntil = syncLayoutSerial() + 2; } else if (result.word === 'stand') { npcSeated = false; npcSitPendingUntil = 0; } npcSoundUntil = performance.now() + 3500; act(body, activeView, result.word); }
  if (npcSeated && npc.reason === 'disabled' && !user && layout?.mode === 'sit') { act(body, activeView, 'stand'); npcSeated = false; }
  if (result.place !== undefined) body?.place(result.place, result.place > innerWidth / 2 ? -1 : 1);
  if (result.walk) { npcSoundUntil = performance.now() + 3500; body?.walk(result.walk.x, false, result.walk.id); }
  pet.dataset.npcPhase = npc.phase; pet.dataset.npcReason = npc.reason;
  // Between routes, borrow the playful beats of the upstream desktop pet.
  // Keep the DSH route engine in charge of walking, but let the character
  // hop, stretch and make a face while it waits at home or explores a stop.
  const calmRoam = roam === 'calm';
  if (!npcPlayAt) npcPlayAt = now + (calmRoam ? 13000 + Math.random() * 7000 : 4500 + Math.random() * 2500);
  const idleLayout = body?.layout;
  if (!user && !reduced && ['home', 'observe'].includes(npc.phase) && !npc.walkId && !result.walk && !result.word && !result.place &&
      idleLayout && !idleLayout.busy && idleLayout.mode === 'idle' && now >= npcPlayAt) {
    // Weight hops/jumps higher so idle stretches visibly bounce, not only blink.
    const pool = calmRoam ? ['happy', 'wink', 'look', 'nod', 'shy', 'smug', 'pout'] : ['hop', 'jump', 'hop', 'jump', 'happy', 'wink', 'excited'];
    const beats = pool.filter((word, index, all) => word !== npcPlayLast && all.indexOf(word) === index && activityWords.includes(word));
    if (beats.length) {
      npcPlayLast = beats[Math.floor(Math.random() * beats.length)];
      npcSoundUntil = now + 3500;
      act(body, activeView, npcPlayLast);
    }
    npcPlayAt = now + (calmRoam ? 17000 + Math.random() * 15000 : 5000 + Math.random() * 7000);
  }
  homeMarker.hidden = !space || options.companionship === 'off' || roam === 'off' || lifecycle || reduced;
  if (space) { homeMarker.style.left = `${space.home}px`; homeMarker.style.width = `${Math.min(70, options.size * .4)}px`; }
}
let npcWorkUntil = 0, npcPlayAt = 0, npcPlayLast = '';
function attentionToWork() { npcWorkUntil = performance.now() + 12000; }
function startCompanionPlay() {
  closePanels();
  const activity = sessionActivity(attentionSnapshot);
  if (options.companionship === 'off' || syncLayoutSerial() < performPendingUntil || companionBlocked(true, activity.mood, false, activity.active)) { companionMessage(uiCopy().companionBusy); return; }
  if (!companionInvitation.hidden) diagnosticCounters.event('invitationsAccepted');
  companionInvitation.hidden = true; companionAction = 'play'; companionManualId = crypto.randomUUID();
  companionMessage(uiCopy().companionPlaying); updateMood();
  if (!companion.active?.manual) { companionManualId = undefined; companionMessage(uiCopy().companionNoActivity); }
}
$('companion-play').onclick = startCompanionPlay;
$('companion-accept').onclick = startCompanionPlay;
for (const [id, type] of [['companion-later', 'later'], ['companion-quiet', 'quiet']]) $(id).onclick = () => {
  diagnosticCounters.event(type === 'later' ? 'invitationsLater' : 'invitationsQuiet');
  companionAction = type; companionInvitation.hidden = true; void companionClient.request(type); updateMood();
};
$('companion-resume').onclick = () => { void companionClient.request('resume'); };
$('companion-mode').onchange = event => {
  const value = companionshipMode(event.target.value);
  if (native) send({ type: 'preference', field: 'companionship', value }); else { applyOptions({ companionship: value }); updateMood(); }
};
// DSH adaptation: while a turn is running, show what is being done right now
// (host snapshot.text: "正在看文件 xxx", "正在写代码 xxx", "正在运行命令 …").
const WORK_MOODS = ['thinking', 'working', 'talking'];
function updateWorkStatus(activity, mood) {
  const el = $('work-status'); if (!el) return;
  const clean = value => String(value ?? '').replace(/\s+/g, ' ').trim();
  let text = '';
  if (WORK_MOODS.includes(mood) && WORK_MOODS.includes(snapshot.mood ?? '') && (snapshot.active ?? true)) text = clean(snapshot.text);
  if (!text) {
    const other = (snapshot.sessions ?? []).find(s => s.id !== snapshot.sessionId && WORK_MOODS.includes(s.mood) && (s.active ?? true) && clean(s.text));
    if (other) text = clean(other.text);
  }
  const blocked = !bubble.hidden || !inputDisplay.hidden || !petDialogue.hidden || !interaction.hidden || !companionInvitation.hidden || !companionFeedback.hidden || panels.some(p => !p.hidden) || pressing || dragging;
  const show = !!text && WORK_MOODS.includes(mood) && !blocked;
  if (el.hidden === !show && el.dataset.text === text) return;
  el.hidden = !show; el.dataset.text = text;
  $('work-status-text').textContent = show ? text : '';
  if (show) { el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); }
}
function updateMood() {
  // Event callbacks and animation frames must share one live monotonic clock.
  // A requestAnimationFrame timestamp can predate an already processed click.
  const now = performance.now();
  const labels = uiCopy().labels;
  const activity = sessionActivity(attentionSnapshot), active = activity.active;
  if (active || activity.waiting || activity.errors) asleep = false;
  const mood = now < reactionUntil && !userInputOccupied() ? reactionMood : active || activity.waiting || activity.errors ? activity.mood : pendingRequests().length ? 'waiting' : asleep ? 'sleeping' : activity.mood;
  pet.dataset.mood = mood;
  updateWorkStatus(activity, mood);
  if (!body) return;
  // Choosing a roam mode or idle habit happens while the habits panel is open;
  // keep demonstrating behind it instead of asking the pack to hold still.
  const dialogOpen = panels.some(p => !p.hidden && p !== $('habits-panel'));
  const readingAttention = !$('attention').hidden && ($('attention').matches(':hover') || document.activeElement === $('attention'));
  updateCompanion(now, mood, readingAttention, active);
  updateNpc(now, active, readingAttention);
  if (mood !== appliedMood && !npc.walkId && !companion.active && !body.layout?.busy && (!actionRestorePending || !pressing && !dragging)) {
    reducedNeedsStep = true;
    if (mood !== 'sleeping' && (appliedMood === 'sleeping' || ['sleep', 'sit'].includes(body.layout?.mode))) { npcSitPendingUntil = 0; act(body, activeView, 'stand'); }
    const word = { idle: 'neutral', thinking: 'thinking', talking: 'neutral', working: 'determined', waiting: 'worried', happy: 'happy', error: 'sad', sleeping: 'sleep', surprised: 'surprised', pout: 'pout', shy: 'shy', love: 'love', flustered: 'flustered', dizzy: 'dizzy' }[mood];
    if (word) act(body, activeView, word);
    appliedMood = mood;
    actionRestorePending = false;
  }
  const controls = { roam: roamMode(), dialogOpen: dialogOpen || !interaction.hidden, thinking: mood === 'thinking', thoughtShown: false, expression: { thinking: 'thinking', talking: 'determined', working: 'determined', waiting: 'worried', error: 'sad' }[mood] ?? (npc.reason === 'none' && !userInputOccupied() && activityWords.includes(npc.emotion) ? npc.emotion : null), listening: !chat.hidden && !active };
  const key = JSON.stringify(controls);
  if (key !== appliedControls) { body.set(controls); appliedControls = key; }
  syncRoamControls();
  $('toggle-sleep').setAttribute('aria-checked', String(asleep));
  $('toggle-sleep').disabled = active; $('toggle-sleep').title = active ? uiCopy().sleepBusy : uiCopy().sleepWake;
  $('toggle-notices').setAttribute('aria-checked', String(options.notifications));
  $('toggle-sound').setAttribute('aria-checked', String(sfx.isOn()));
  for (const button of quickTools.children) {
    const id = button.dataset.quick;
    if (id === 'sound') button.setAttribute('aria-pressed', String(sfx.isOn()));
    else if (id === 'sleep') button.setAttribute('aria-pressed', String(asleep));
  }
  $('menu-state').textContent = `${sessionStateLabel(snapshot.sessions?.find(s => s.id === snapshot.sessionId), notificationLocale(), mood)}${snapshot.sessionId ? ' · ' + uiCopy().connected : ''}`;
  const presentation = { type: 'presentation', locale: notificationLocale(), characterId: activeView.id, scheme: activeScheme, name: activeName, mood, sleeping: asleep, sound: sfx.isOn(), ready: !!body.layout };
  const nextTrayKey = JSON.stringify(presentation);
  if (nextTrayKey !== trayKey) { trayKey = nextTrayKey; native?.action(presentation); }
}

function render() {
  attentionSnapshot = sessionAttention.project(snapshot, pendingRequests());
  liveMouth.update(attentionSnapshot, performance.now());
  applyLocale(); const labels = uiCopy().labels;
  const previous = renderedSessionId;
  const selected = snapshot.sessions.find(session => session.id === snapshot.sessionId);
  const shortIds = shortSessionIds(snapshot.sessions);
  const unreadSources = new Set(unreadReplies(snapshot, acknowledgedResults).map(result => result.sessionId));
  const hasUnread = session => snapshot.results ? unreadSources.has(session.id) : !!session.unread;
  const list = $('conversation-list');
  const query = $('conversation-search').value.trim().toLocaleLowerCase();
  const attentionSources = new Set(attentionSnapshot.sessions.filter(s => ['waiting', 'error'].includes(s.mood)).map(s => s.id));
  const requestSources = new Set(pendingRequests().map(item => item.sessionId));
  const needsYou = s => attentionSources.has(s.id) || requestSources.has(s.id);
  const matches = snapshot.sessions.filter(session => (!pendingOnly || hasUnread(session) || needsYou(session)) && [session.label, session.project, session.cwd, session.prompt, session.id].join(' ').toLocaleLowerCase().includes(query));
  matches.sort((a, b) => Number(needsYou(b)) - Number(needsYou(a)) || Number(hasUnread(b)) - Number(hasUnread(a)) || Number(b.id === snapshot.sessionId) - Number(a.id === snapshot.sessionId) || (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
  const listKey = JSON.stringify([notificationLocale(), query, pendingOnly, matches.map(session => [session.id, session.label, session.prompt, session.cwd, session.updatedAt, session.mood, hasUnread(session), session.chatAvailable, session.id === snapshot.sessionId])]);
  if (list.dataset.key !== listKey) {
    const activeId = document.activeElement?.dataset?.sessionId;
    const entries = matches.map(session => {
      const card = document.createElement('button'); card.type = 'button'; card.className = 'conversation-card';
      card.dataset.sessionId = session.id; card.dataset.mood = session.mood; card.setAttribute('role', 'option'); card.setAttribute('aria-selected', String(session.id === snapshot.sessionId));
      card.dataset.unread = String(hasUnread(session));
      card.tabIndex = session.id === snapshot.sessionId ? 0 : -1;
      card.title = `${session.label}\n${session.prompt ?? ''}\n${session.cwd ?? session.project ?? ''}\n${session.id}`;
      const copy = document.createElement('span'), meta = document.createElement('small'), status = document.createElement('em'), time = document.createElement('span'), name = document.createElement('strong'), detail = document.createElement('small'), prompt = document.createElement('small'), mark = document.createElement('b');
      meta.className = 'session-meta'; status.textContent = `${session.id === snapshot.sessionId ? uiCopy().focused + ' · ' : ''}${sessionStateLabel(session, notificationLocale())}${hasUnread(session) ? ' · ' + uiCopy().unread : ''}${session.chatAvailable === false ? ' · ' + uiCopy().notOpen : ''}`;
      time.textContent = sessionTime(session, notificationLocale()); meta.append(status, time);
      name.textContent = session.label; detail.className = 'session-detail'; detail.textContent = `${session.cwd || session.project || uiCopy().session} · #${shortIds.get(session.id)}`;
      prompt.className = 'session-prompt'; prompt.textContent = session.prompt && session.prompt !== session.label ? uiCopy().recent(session.prompt) : ''; prompt.hidden = !prompt.textContent;
      mark.textContent = '✓'; mark.setAttribute('aria-hidden', 'true');
      copy.append(meta, name, prompt, detail); card.append(copy, mark); return card;
    });
    if (!entries.length) {
      const empty = document.createElement('p'); empty.className = 'conversation-empty'; empty.textContent = query ? uiCopy().emptySearch : pendingOnly ? uiCopy().emptyPending : uiCopy().emptySessions; entries.push(empty);
    }
    list.replaceChildren(...entries); list.dataset.key = listKey;
    if (activeId) list.querySelector(`[data-session-id="${CSS.escape(activeId)}"]`)?.focus();
  }
  const activity = sessionActivity(attentionSnapshot);
  $('conversation-count').textContent = uiCopy().activity(activity.busy, snapshot.results ? unreadSources.size : activity.unread);
  $('sessions-all').setAttribute('aria-pressed', String(!pendingOnly)); $('sessions-pending').setAttribute('aria-pressed', String(pendingOnly));
  inboxState = inboxContents(attentionSnapshot, pendingRequests(), acknowledgedResults);
  const pendingCount = inboxState.requests.length + inboxState.issues.length;
  $('attention').hidden = !inboxState.total || panels.some(p => !p.hidden);
  $('attention-count').textContent = String(inboxState.total);
  $('attention').dataset.urgent = String(!!pendingCount);
  $('attention').title = $('attention').ariaLabel = notificationCopy(notificationLocale()).inboxSummary(inboxState.replies.length, pendingCount);
  $('chat-current').disabled = !snapshot.sessions.length; $('chat-session-name').textContent = selected?.label ?? uiCopy().noSession;
  $('chat-current').setAttribute('aria-label', selected ? uiCopy().chatTarget(selected.label) : uiCopy().emptySessions);
  $('chat-session-state').textContent = sessionStateLabel(selected, notificationLocale());
  $('chat-session-detail').textContent = selected ? `${selected.cwd || selected.project || ''} · #${shortIds.get(selected.id)}` : '';
  const latestReply = snapshot.results?.find(r => r.id === selected?.replyId)?.text || selected?.reply || '';
  $('chat-reply').textContent = latestReply ? replyPreview(latestReply).text : ''; $('chat-reply').hidden = !latestReply;
  $('chat-read').hidden = !latestReply;
  const enabled = !!snapshot.sessionId && selected?.chatAvailable !== false;
  const draft = composer.state(snapshot.sessionId);
  draftSessionId = snapshot.sessionId;
  if ($('message').value !== draft.text) $('message').value = draft.text;
  $('message').disabled = !enabled || draft.phase === 'sending'; $('send').disabled = !enabled || draft.phase === 'sending';
  $('send').textContent = draft.phase === 'failed' ? uiCopy().retrySend : uiCopy().send;
  $('chat-send-state').textContent = draft.phase === 'failed' ? uiCopy().sendFailure(draft.code) : uiCopy()[{ sending: 'sending', accepted: 'sendAccepted' }[draft.phase]] ?? '';
  $('chat-send-state').dataset.state = draft.phase;
  $('conversation-open').disabled = !snapshot.sessionId; $('chat-session').disabled = !snapshot.sessionId;
  $('chat-help').textContent = enabled ? uiCopy().chatHelp(selected.label) : snapshot.sessionId ? uiCopy().unavailableChat : uiCopy().noChat;
  if (previous !== snapshot.sessionId) {
    hideBubble();
    clearTimeout(touchTimer); reactionUntil = 0;
  }
  renderedSessionId = snapshot.sessionId;
  if (!reader.hidden) updateReaderNavigation();
  // Host can enqueue the role notice before the final-result IPC frame. The
  // focused reply then supplies completion presentation for that exact event.
  if (completionHasReply(currentNotice)) { interaction.hidden = true; currentNotice = undefined; }
  showNextReply(); presentNextNotice(); renderRequests(); updateMood(); position();
}

function presentNextNotice() {
  if (dictationMuted || !options.notifications || !interaction.hidden || userOccupied()) return;
  if (notificationState && (notificationState.runtime.phase !== 'running' || !notificationState.runtime.visible || notificationState.runtime.suspended)) return;
  let notice = noticeQueue.next(false, notificationState?.interactions);
  while (notice && completionHasReply(notice)) notice = noticeQueue.next(false, notificationState?.interactions);
  if (!notice) return;
  const available = activeView?.vocab.map(word => word.id).filter(word => !body?.words || body.words.includes(word)) ?? [];
  const current = notificationState && notice.requestIds.length ? { ...notice, requestIds: notice.requestIds.filter(id => pendingRequests().some(item => item.id === id)) } : notice;
  const presentation = notificationPresentation(current, notificationLocale(), available);
  currentNotice = current;
  $('interaction-title').textContent = presentation.title;
  $('interaction-preview').textContent = presentation.body;
  const copy = notificationCopy(notificationLocale());
  $('interaction-open').textContent = copy.open; $('interaction-close').ariaLabel = copy.close;
  $('interaction-pending').textContent = copy.pending; $('interaction-pending').hidden = !notice.requestIds.length;
  interaction.hidden = false; panelAnchors.delete(interaction);
  interactionExpires = performance.now() + options.bubbleDurationMs;
  reactionMood = presentation.mood; reactionUntil = performance.now() + 2500; asleep = false;
  updateMood();
  if (!reduced && presentation.word) { act(body, activeView, presentation.word); reducedNeedsStep = true; }
  position();
}
function renderRequests() {
  if (requests.hidden) return;
  const copy = notificationCopy(notificationLocale());
  inboxState = inboxContents(attentionSnapshot, pendingRequests(), acknowledgedResults);
  const { requests: items, issues, replies } = inboxState;
  const sources = new Map(snapshot.sessions.map(session => [session.id, session])), shortIds = shortSessionIds(snapshot.sessions);
  const sourceDetail = id => { const session = sources.get(id); return [session?.project || session?.cwd, `#${shortIds.get(id) ?? id}`].filter(Boolean).join(' · '); };
  $('requests-title').textContent = copy.inboxTitle; $('inbox-caption').textContent = copy.inboxCaption; $('requests-close').ariaLabel = copy.close;
  $('inbox-count').textContent = copy.inboxSummary(replies.length, items.length + issues.length);
  $('inbox-focus').textContent = copy.focus(sources.get(snapshot.sessionId)?.label ?? '—');
  $('inbox-empty').textContent = copy.inboxEmpty; $('inbox-empty').hidden = !!inboxState.total;
  const keys = [notificationLocale(), snapshot.sessions.map(session => [session.id, session.label, session.project, session.cwd])];
  replaceInboxList($('request-list'), JSON.stringify([...keys, items, [...snoozing.keys()], options.reminders, options.notifications]), () => items.map(item => {
    const card = document.createElement('article'); card.className = 'request-card';
    const label = document.createElement('strong'), preview = document.createElement('p'), meta = document.createElement('small'), actions = document.createElement('div');
    label.textContent = item.kind === 'question' ? copy.questionLabel : copy.approvalLabel;
    preview.textContent = item.preview;
    const session = snapshot.sessions.find(session => session.id === item.sessionId);
    meta.textContent = `${session?.label ?? item.sessionId}${item.state === 'continued' ? ' · ' + copy.continued : ''}${item.dueAt ? ' · ' + copy.delay + ': ' + new Intl.DateTimeFormat(notificationLocale(), { hour: '2-digit', minute: '2-digit' }).format(item.dueAt) : ''}`;
    const open = document.createElement('button'); open.textContent = copy.handle; open.dataset.requestId = item.id; open.dataset.inboxKey = item.id; open.dataset.action = 'open'; open.onclick = () => openSession(item.sessionId);
    const later = document.createElement('button'); later.textContent = snoozing.has(item.id) ? copy.snoozing : copy.snooze; later.dataset.requestId = item.id; later.dataset.inboxKey = item.id; later.dataset.action = 'snooze'; later.disabled = snoozing.has(item.id) || !options.notifications || options.reminders === false;
    later.onclick = () => { snoozing.set(item.id, { dueAt: item.dueAt, expiresAt: performance.now() + 10000 }); $('request-feedback').textContent = ''; send({ type: 'notification-snooze', interactionId: item.id, generation: notificationState.runtime.generation }); renderRequests(); };
    actions.append(open, later); card.append(label, preview, meta, actions); return card;
  }));
  replaceInboxList($('inbox-issues'), JSON.stringify([...keys, issues.map(session => [session.id, session.mood, session.text])]), () => issues.map(session => {
    const card = document.createElement('article'); card.className = 'inbox-card inbox-issue';
    const meta = document.createElement('small'), label = document.createElement('strong'), preview = document.createElement('p'), actions = document.createElement('div'), open = document.createElement('button');
    meta.textContent = `${session.mood === 'error' ? copy.errorLabel : copy.waitingLabel} · ${sourceDetail(session.id)}`;
    label.textContent = session.label; preview.textContent = session.mood === 'error' ? petCopy(notificationLocale()).issueError : petCopy(notificationLocale()).issueWaiting;
    open.textContent = copy.handle; open.dataset.inboxKey = session.id; open.dataset.action = 'open'; open.onclick = () => openSession(session.id);
    actions.append(open); card.append(meta, label, preview, actions); return card;
  }));
  // Confirmed reply text is immutable for its result id; avoid rescanning long bodies on live frames.
  replaceInboxList($('inbox-replies'), JSON.stringify([...keys, replies.map(result => [result.id, result.sessionId, result.time])]), () => replies.map(result => {
    const card = document.createElement('article'); card.className = 'inbox-card inbox-reply';
    const content = document.createElement('button'), meta = document.createElement('small'), label = document.createElement('strong'), preview = document.createElement('span'), detail = document.createElement('small'), actions = document.createElement('div'), open = document.createElement('button');
    content.className = 'inbox-content'; content.dataset.resultId = result.id; content.dataset.inboxKey = result.id; content.dataset.action = 'read';
    content.ariaLabel = `${copy.readReply} · ${sources.get(result.sessionId)?.label ?? result.sessionId}`;
    // Capture the queue at the explicit read action so incoming replies cannot reorder it.
    content.onclick = () => openReader(result, inboxContents(attentionSnapshot, pendingRequests(), acknowledgedResults).replies.map(item => ({ ...item })));
    meta.textContent = `${copy.newReply} · ${sessionTime({ updatedAt: result.time }, notificationLocale())}`;
    label.textContent = sources.get(result.sessionId)?.label ?? result.sessionId;
    preview.className = 'inbox-preview'; preview.textContent = replyPreview(result.text).text;
    detail.textContent = `${sourceDetail(result.sessionId)} · ${copy.readReply}`;
    content.append(meta, label, preview, detail);
    open.textContent = copy.continue; open.dataset.resultId = result.id; open.dataset.inboxKey = result.id; open.dataset.action = 'open'; open.onclick = () => { acknowledge(result); continueSession(result.sessionId); };
    actions.append(open); card.append(content, actions); return card;
  }));
}
function replaceInboxList(list, key, build) {
  if (list.dataset.key === key) return;
  const focused = list.contains(document.activeElement) ? document.activeElement.dataset : undefined;
  list.replaceChildren(...build()); list.dataset.key = key; list.hidden = !list.children.length;
  if (focused?.inboxKey) (list.querySelector(`[data-inbox-key="${CSS.escape(focused.inboxKey)}"][data-action="${focused.action}"]`) ?? $('requests-close')).focus();
}
function openRequests(autoRead = true) {
  clearTimeout(touchTimer); interaction.hidden = true; hideBubble(); $('request-feedback').textContent = '';
  const contents = inboxContents(attentionSnapshot, pendingRequests(), acknowledgedResults);
  if (autoRead !== false && contents.replies.length === 1 && contents.total === 1) { openReader(contents.replies[0], contents.replies.map(item => ({ ...item }))); return; }
  panels.forEach(panel => { panel.hidden = panel !== requests; });
  renderRequests(); updateMood(); position(); $('requests-close').focus();
}
$('requests-close').onclick = closePanels;
$('interaction-close').onclick = () => { interaction.hidden = true; currentNotice = undefined; presentNextNotice(); showNextReply(); };
$('interaction-open').onclick = () => openSession(currentNotice?.sessionId);
$('interaction-pending').onclick = () => openRequests(false);

function applyOptions(value) {
  const previousSize = options.size, previousCompanionship = options.companionship;
  const previousRoam = options.roam;
  options = { ...options, ...value, companionship: Object.hasOwn(value ?? {}, 'companionship') ? companionshipMode(value.companionship) : options.companionship, textScale: Object.hasOwn(value ?? {}, 'textScale') ? textScale(value.textScale) : options.textScale };
  if (Object.hasOwn(value ?? {}, 'roam')) {
    // A host/tray/config off is always "不乱动". Turning the old switch back
    // on starts in "常走动"; calm/free choices made locally survive echoes.
    if (value.roam === false) {
      if (habits.roamMode !== 'off') { habits.roamMode = 'off'; saveHabits(); }
    } else if (!['calm', 'free'].includes(habits.roamMode)) {
      habits.roamMode = 'free';
      saveHabits();
    } else if (!previousRoam) {
      syncRoamControls();
    }
  }
  diagnosticCounters.configure(options.diagnostics === true);
  document.documentElement.style.setProperty('--size', `${options.size}px`);
  document.documentElement.style.setProperty('--text-scale', String(options.textScale));
  if (options.companionship !== previousCompanionship && activeView) { void companionClient.load(activeView.id); companionReadAt = performance.now() + 60000; }
  if (options.size !== previousSize) body?.set({ bounds: bounds() });
  // Keep DOM, captured reader result, composer, speech and expiry clocks intact.
  position();
}
// Font reflow and async Markdown/locale layout changes need fresh panel bounds.
const panelResize = new ResizeObserver(() => position());
for (const panel of [bubble, inputDisplay, petDialogue, interaction, companionInvitation, companionFeedback, ...panels, $('attention')]) panelResize.observe(panel);

// 宿主（pet_set）让桌宠换形象：走角色库同一套 load/select，换完立刻生效、下次启动也记得。
let figureSwitchChain = Promise.resolve();
function switchFigure(message) {
  const id = typeof message?.id === 'string' ? message.id.trim() : '';
  if (!/^[a-z0-9][a-z0-9-]{0,40}$/.test(id)) return;
  figureSwitchChain = figureSwitchChain.then(async () => {
    try {
      const state = await library.list();
      if (!(state.characters ?? []).some(item => item.id === id)) return;
      const scheme = typeof message.scheme === 'string' && message.scheme ? message.scheme : (state.schemes?.[id] ?? '');
      if (activeView?.id === id && (!scheme || activeScheme === scheme)) return;
      const view = await library.load(id);
      await setCharacter(view, scheme);
      await library.select(id, scheme);
    } catch (error) { console.warn('[pet-figure] switch failed', error?.message ?? error); }
  });
  return figureSwitchChain;
}
function receive(message) {
  if (!message || typeof message !== 'object') return;
  switch (message.type) {
    case 'init':
      applyOptions(message.options);
      pendingSessionId = undefined;
      if (message.snapshot) snapshot = message.snapshot;
      // Recovery restores unread results as an inbox baseline, without speaking them again.
      if (message.baseline) for (const result of snapshot.results ?? []) shownResults.add(result.id);
      pet.dataset.hostReady = 'true';
      body?.set({ bounds: bounds() }); render(); break;
    case 'configure': {
      const changed = Object.keys(message.options ?? {}).some(key => !['textScale', 'size', 'companionship', 'diagnostics', 'npcHome', 'npcRange'].includes(key) && options[key] !== message.options[key]);
      applyOptions(message.options);
      if (changed) render();
      else updateMood();
      break;
    }
    case 'keyboard-activity':
      if (['idle', 'active', 'unknown'].includes(message.value)) {
        keyboardActivity = message.value; keyboardAt = performance.now();
        keyboardBackend = ['macos', 'windows', 'x11', 'none'].includes(message.backend) ? message.backend : 'none';
        keyboardStatus = ['disabled', 'starting', 'available', 'unsupported-platform', 'unsupported-session', 'missing-dependency', 'failed', 'stale', 'unavailable', 'protocol-error'].includes(message.status) ? message.status : 'unavailable';
      }
      break;
    case 'input-display': setInputDisplay(message); break;
    case 'mouse-guard': applyMouseGuard(message.enabled === true); break;
    case 'voice-control':
      if (message.action === 'start') { setDictationMuted(true); void startLocalVoiceCapture(message.captureId); }
      else if (message.action === 'stop') { setDictationMuted(false); void stopLocalVoiceCapture(message.captureId, true); }
      else if (message.action === 'cancel') { setDictationMuted(false); void stopLocalVoiceCapture(message.captureId, false); }
      break;
    case 'pet-dialogue': setPetDialogue(message); break;
    case 'diagnostics-read':
      if (options.diagnostics === true && typeof message.requestId === 'string' && /^[a-f0-9]{32}$/.test(message.requestId)) {
        native?.diagnosticsRespond?.({ requestId: message.requestId, value: {
          npc: { phase: npc.phase, reason: npc.reason, keyboard: performance.now() - keyboardAt <= 2500 ? keyboardActivity : 'unknown', keyboardBackend, keyboardStatus: performance.now() - keyboardAt <= 2500 ? keyboardStatus : 'stale', targetValid: !!npcGeometry && npc.target !== null && npc.target >= npcGeometry.min - .01 && npc.target <= npcGeometry.max + .01, compact: false },
          mode: options.companionship, roam: roamMode(), activity: companion.active?.kind ?? 'idle', invitation: companion.invitation ?? 'none',
          mood: sessionActivity(attentionSnapshot).mood, careUnavailable: !!companionClient.error, hidden: document.hidden, hour: new Date().getHours(),
          queues: { carePending: companionClient.pending, pendingInteractions: pendingRequests().length, composerSessions: composer.sessions.size,
            chatTimers: chatTimers.size, snoozing: snoozing.size, shownResults: shownResults.size, acknowledgedResults: acknowledgedResults.size },
          counts: diagnosticCounters.snapshot(), heapBytes: performance.memory?.usedJSHeapSize ?? 0, nodes: document.getElementsByTagName('*').length,
        } });
      }
      break;
    case 'ui-control':
      if (message.command === 'chat') openChat();
      else if (message.command === 'sessions') openRequests();
      else if (message.command === 'sleep') $('toggle-sleep').click();
      else if (message.command === 'sound') $('toggle-sound').click();
      break;
    case 'characters': $('open-characters').click(); break;
    case 'snapshot': {
      if (JSON.stringify((message.snapshot.sessions ?? []).map(s => [s.id, s.revision, s.mood])) !== JSON.stringify((snapshot.sessions ?? []).map(s => [s.id, s.revision, s.mood]))) attentionToWork();
      const next = { ...message.snapshot, results: message.snapshot.results ?? snapshot.results ?? [] };
      // Read/status responses queued before a local selection still carry the
      // previous target. Hold the user's choice until Host confirms it or the
      // target is no longer available.
      if (pendingSessionId && next.sessionId !== pendingSessionId && next.sessions.some(session => session.id === pendingSessionId)) next.sessionId = pendingSessionId;
      else pendingSessionId = undefined;
      snapshot = next; render(); break;
    }
    case 'chat-result':
      if (composer.receive(message)) {
        clearTimeout(chatTimers.get(message.requestId)); chatTimers.delete(message.requestId); render();
      }
      break;
    case 'notification-state': {
      const value = message.snapshot;
      if (!value || value.protocol !== 1 || !Array.isArray(value.interactions)) break;
      if (notificationState && value.runtime.generation !== notificationState.runtime.generation) { noticeQueue.clear(); interaction.hidden = true; currentNotice = undefined; snoozing.clear(); }
      if (notificationState && value.runtime.generation === notificationState.runtime.generation && pendingInteractions(value).some(item => !pendingRequests().some(old => old.id === item.id))) attentionToWork();
      // A hint is bound to the native generation that accepted it: a newer one
      // retires it, while a stale re-sent snapshot must not withdraw it.
      if (toastGeneration !== undefined && value.runtime.generation > toastGeneration) hideToast();
      else if ((toastGeneration === undefined || value.runtime.generation === toastGeneration) && (value.runtime.phase !== 'running' || !value.runtime.visible || value.runtime.suspended)) hideToast();
      notificationState = value;
      for (const [id, pending] of snoozing) { const item = value.interactions.find(item => item.id === id); if (!item || item.state === 'settled' || item.dueAt !== pending.dueAt) snoozing.delete(id); }
      if (currentNotice?.requestIds.length && !currentNotice.requestIds.some(id => pendingRequests().some(item => item.id === id))) { interaction.hidden = true; currentNotice = undefined; }
      if (value.runtime.phase !== 'running' || !value.runtime.visible || value.runtime.suspended) { noticeQueue.clear(); interaction.hidden = true; }
      render(); break;
    }
    case 'notification-snooze-result': {
      snoozing.delete(message.interactionId);
      if (!message.ok) $('request-feedback').textContent = notificationCopy(notificationLocale()).unavailable;
      renderRequests(); break;
    }
    case 'notice': {
      attentionToWork();
      if (!options.notifications) break;
      if (message.notice.category && message.notice.id) {
        if (notificationState && (notificationState.runtime.phase !== 'running' || !notificationState.runtime.visible || notificationState.runtime.suspended)) break;
        noticeQueue.push(message.notice); presentNextNotice(); break;
      }
      // Task notices are expressed by the body and inbox, not another status card.
      if (message.notice.kind === 'task') { body?.cue('perk'); break; }
      // The runtime is authoritative; a hint forwarded just before a hide/lock
      // must not appear while the pet is no longer eligible for delivery.
      if (notificationState && (notificationState.runtime.phase !== 'running' || !notificationState.runtime.visible || notificationState.runtime.suspended)) break;
      noticeSession = message.notice.sessionId;
      toastNotice = message.notice;
      toastGeneration = message.generation;
      const toast = appNoticeCopy(message.notice, notificationLocale());
      $('toast-title').textContent = toast.title;
      $('toast-body').textContent = toast.body;
      $('toast').hidden = false; clearTimeout(toastTimer);
      toastTimer = setTimeout(hideToast, options.bubbleDurationMs); break;
    }
    case 'figure': switchFigure(message); break;
    case 'perform': {
      if (typeof message.word !== 'string' || reduced || document.hidden || asleep) break;
      if (notificationState && (notificationState.runtime.phase !== 'running' || !notificationState.runtime.visible || notificationState.runtime.suspended || (message.generation !== undefined && message.generation !== notificationState.runtime.generation))) break;
      const serial = syncLayoutSerial(), layout = body?.layout;
      if (!body || !activeView || !layout || pressing || dragging || layout.busy || layout.moving ||
        npc.walkId || serial < npcSitPendingUntil || serial < performPendingUntil || companion.active || companion.invitation ||
        ['air', 'drag', 'crouch', 'wake', 'sleep', 'sit'].includes(layout.mode)) break;
      const entry = activeView.vocab.find(word => word.id === message.word);
      if (!entry || entry.lasting || PERFORM_BLOCKED.has(message.word)) break;
      if (!body.words || body.words.includes(message.word)) {
        act(body, activeView, message.word);
        performPendingUntil = serial + 2;
        reducedNeedsStep = true;
      }
      break;
    }
    case 'walk': {
      // Local DSH-side manual walk: no keyboard or foreground window required.
      if (reduced || asleep) break;
      if (notificationState && (notificationState.runtime.phase !== 'running' || !notificationState.runtime.visible || notificationState.runtime.suspended || (message.generation !== undefined && message.generation !== notificationState.runtime.generation))) break;
      const direction = message.direction === 'left' || message.direction === -1 ? -1 : message.direction === 'right' || message.direction === 1 ? 1 : 0;
      if (!Number.isInteger(message.steps) || message.steps < 1 || message.steps > 10) break;
      if (!manualWalkBy(direction, message.steps)) console.info(`[dfy-manual-walk] rejected direction=${message.direction} steps=${message.steps}`);
      break;
    }
    case 'hit-state': pet.dataset.nativeHit = String(message.active); break;
    case 'cursor': {
      if (!displayGeometry || message.revision !== displayGeometry.revision) break;
      const point = viewportPoint(message, displayGeometry.contentBounds, { width: innerWidth, height: innerHeight });
      hit(point.x, point.y);
      if (!quickTools.hidden) {
        const r = quickTools.getBoundingClientRect();
        const overDock = point.x >= r.left - 6 && point.x <= r.right + 6 && point.y >= r.top - 6 && point.y <= r.bottom + 6;
        if (overDock && !hovered && !quickHovered) { quickHovered = true; quickGraceUntil = 0; clearTimeout(quickHideTimer); refreshQuickVisibility(); }
        else if (!overDock && !hovered && quickHovered) { quickHovered = false; clearTimeout(quickHideTimer); quickGraceUntil = performance.now() + 420; quickHideTimer = setTimeout(refreshQuickVisibility, 420); }
      }
      // The upstream body's gaze and stroke-petting follow the real OS cursor.
      // During a drag the DOM pointer stream below owns the pointer instead.
      if (activeView && !pressing && !dragging) body?.pointer('move', { x: point.x, y: point.y, t: performance.now() });
      break;
    }
    case 'display-changed': {
      if (!Number.isSafeInteger(message.revision) || message.revision <= (displayGeometry?.revision ?? 0)) break;
      const interrupted = pressing || dragging || ['drag', 'air'].includes(body?.layout?.mode);
      if (displayGeometry && (message.displayId !== displayGeometry.displayId || interrupted)) {
        pendingDisplayPlacement = { ...(resizeOrigin ?? { ratio: (body?.layout?.x ?? stageWidth * .6) / stageWidth, facing: body?.layout?.facing ?? 1 }), drop: interrupted };
      }
      if (pressing) {
        // API 2 drop clears its held pointer after the new bounds arrive.
        // pointer(cancel) first would turn drag into air and make drop a no-op.
        if (pressedPointerId !== undefined && pet.hasPointerCapture(pressedPointerId)) pet.releasePointerCapture(pressedPointerId);
        pressing = false; dragging = false; pressedPointerId = undefined;
      }
      displayGeometry = message;
      pet.dataset.displayId = String(message.displayId); pet.dataset.displayRevision = String(message.revision);
      cursorPoint = undefined; lastHit = false; native?.hit(false);
      resizeStage(); break;
    }
  }
}

function hit(px, py) {
  cursorPoint = { x: px, y: py };
  if (mouseGuard) {
    const guard = quickTools.querySelector('[data-quick="guard"]');
    const b = guard && !quickTools.hidden ? guard.getBoundingClientRect() : null;
    const active = !!b && px >= b.left - 2 && px <= b.right + 2 && py >= b.top - 2 && py <= b.bottom + 2;
    if (active !== lastHit) { lastHit = active; native?.hit(active); }
    return;
  }
  const active = pressing || body?.hit({ x: px, y: py }) || [...document.querySelectorAll('.interactive')].some(el => {
    if (el === pet || el.closest('[hidden]')) return false;
    const b = el.getBoundingClientRect();
    return px >= b.left - 2 && px <= b.right + 2 && py >= b.top - 2 && py <= b.bottom + 2;
  });
  if (!!active !== lastHit) { lastHit = !!active; native?.hit(lastHit); }
}

function openChat() { interaction.hidden = true; clearTimeout(touchTimer); touchBlockedUntil = performance.now() + 1000; panels.forEach(p => { p.hidden = true; }); hideBubble(); chat.hidden = false; updateMood(); position(); if (!$('message').disabled) $('message').focus(); }
function openConversations(pending = false) {
  if (!snapshot.sessions.length) return;
  interaction.hidden = true;
  pendingOnly = pending === true;
  $('conversation-search').value = '';
  panels.forEach(p => { p.hidden = true; }); hideBubble(); conversations.hidden = false; render();
  ($('conversation-list').querySelector('[aria-selected=true]') ?? $('conversation-list').querySelector('button'))?.focus();
}
function closePanels() { interaction.hidden = true; panels.forEach(p => { p.hidden = true; }); render(); }
pet.addEventListener('pointerdown', event => {
  if (event.button !== 0) return;
  if (mouseGuard) return;
  touchBlockedUntil = 0; clearTimeout(touchTimer);
  sfx.unlock(); pressing = true; dragging = false; dragPoint = dragStart = { x: event.clientX, y: event.clientY };
  pressedPointerId = event.pointerId; pet.setPointerCapture(event.pointerId);
  body?.pointer('down', { x: event.clientX, y: event.clientY, t: event.timeStamp });
});
function release(event) {
  if (!pressing) return;
  const moved = dragging;
  const cancelled = event.type === 'pointercancel';
  const point = { x: event.clientX, y: event.clientY, t: event.timeStamp };
  // Let the upgraded physics body receive the real release point and cursor
  // samples. A flick with enough speed carries the pet into the air; a slow
  // drag still settles straight down because its release velocity is low.
  const outsideDisplay = native && (point.x < 0 || point.x >= innerWidth || point.y < 0 || point.y >= innerHeight);
  if (moved && (cancelled || outsideDisplay)) body?.drop(cancelled ? dragPoint : point);
  else body?.pointer(cancelled ? 'cancel' : 'up', point);
  pressing = false; dragging = false; pressedPointerId = undefined;
  if (!cancelled && native && moved) send({ type: 'move-display' });
}
pet.addEventListener('pointerup', release); pet.addEventListener('pointercancel', release);
// The upstream body owns poke, stroke, wake, grab and drop. Respond to its
// authenticated touch events instead of layering an unrelated random click on top.
function onBody(kind, detail) {
  if (manualWalk && ['arrived', 'interrupted'].includes(kind) && Number.isSafeInteger(detail.walkId) && detail.walkId > 0 && detail.walkId === manualWalk.id) manualWalk = null;
  if (['arrived', 'interrupted'].includes(kind) && Number.isSafeInteger(detail.walkId) && detail.walkId > 0 && detail.walkId === npc.walkId) { npcEvent = { kind, walkId: detail.walkId }; return; }
  if (kind !== 'touch') return;
  if (detail.kind === 'grab') {
    clearTimeout(touchTimer);
    // Body events arrive with a later animation frame. A completed drag must
    // not close a panel opened by a subsequent double-click.
    if (pressing) { closePanels(); hideBubble(); }
    return;
  }
  if (detail.kind === 'poke' && detail.woke) { asleep = false; appliedMood = undefined; }
  if (['poke', 'pet', 'throw', 'drop', 'crash'].includes(detail.kind)) {
    if (performance.now() < touchBlockedUntil) return;
    clearTimeout(touchTimer);
    touchTimer = setTimeout(() => {
      if (panels.some(p => !p.hidden)) return;
      reactFromTouch(detail.kind);
    }, detail.kind === 'poke' || detail.kind === 'pet' ? 280 : 140);
  }
}
function manualWalkBy(direction, steps = MANUAL_WALK_DEFAULT_STEPS) {
  const now = performance.now(), layout = body?.layout, space = npcGeometry;
  if (![-1, 1].includes(direction) || !Number.isInteger(steps) || steps < 1 || steps > MANUAL_WALK_MAX_STEPS) return false;
  if (manualWalk || !body || pet.hidden || !layout || !space || !Number.isFinite(layout.x) || layout.busy) return false;
  if (pressing || dragging || asleep || reduced || ['air', 'drag', 'crouch', 'sleep', 'sit'].includes(layout.mode)) return false;
  if (!interaction.hidden || !chat.hidden || panels.some(panel => !panel.hidden) || companion.active || companion.invitation) return false;
  const from = layout.x, desired = from + direction * MANUAL_WALK_STEP * steps;
  const target = Math.max(space.min, Math.min(space.max, desired));
  // Stay inside the same safe desktop range as the automatic route engine.
  if (direction < 0 ? target > from - 8 : target < from + 8) return false;
  if (npc.walkId) body.stopWalk(npc.walkId);
  const id = MANUAL_WALK_ID_BASE + (++manualWalkSeq);
  manualWalk = { id };
  npc = { ...npc, walkId: id, target, phase: 'outbound', returning: false, dueAt: now + 60000, reason: 'none', failed: false, placed: true };
  npcEvent = undefined; npcRelocated = false;
  console.info(`[dfy-manual-walk] direction=${direction} steps=${steps} from=${from.toFixed(1)} target=${target.toFixed(1)} id=${id}`);
  body.walk(target, false, id);
  return true;
}
document.addEventListener('keydown', event => {
  if (!event.ctrlKey || !event.altKey || event.metaKey || event.shiftKey || event.repeat) return;
  const direction = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
  if (!direction) return;
  if (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]')) return;
  event.preventDefault(); event.stopPropagation();
  manualWalkBy(direction);
});
pet.addEventListener('keydown', event => { if (event.target === pet && ['Enter', ' '].includes(event.key)) { event.preventDefault(); openChat(); } });
pet.addEventListener('contextmenu', event => { event.preventDefault(); clearTimeout(touchTimer); const open = menu.hidden; panels.forEach(p => { p.hidden = true; }); hideBubble(); menu.hidden = !open; interaction.hidden = true; updateMood(); position(); if (!menu.hidden) $('open-characters').focus(); });
pet.addEventListener('pointerenter', () => { hovered = true; quickHovered = false; quickGraceUntil = 0; clearTimeout(quickHideTimer); refreshQuickVisibility(); });
pet.addEventListener('pointerleave', () => { hovered = false; clearTimeout(quickHideTimer); quickGraceUntil = performance.now() + 1600; refreshQuickVisibility(); quickHideTimer = setTimeout(refreshQuickVisibility, 1600); });
$('chat-current').onclick = openConversations;
$('menu-chat').onclick = openChat;
$('open-play').onclick = openPlayPanel;
$('open-habits').onclick = openHabitsPanel;
$('menu-close').onclick = closePanels;
$('conversation-search').oninput = render;
$('sessions-all').onclick = () => { pendingOnly = false; render(); };
$('sessions-pending').onclick = () => { pendingOnly = true; render(); };
$('attention').onclick = () => openRequests();
$('conversation-list').onkeydown = event => {
  const cards = [...$('conversation-list').querySelectorAll('button')], current = cards.indexOf(document.activeElement);
  if (!cards.length || !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
  event.preventDefault();
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? cards.length - 1 : (current + (event.key === 'ArrowDown' ? 1 : -1) + cards.length) % cards.length;
  cards[next].focus();
};
$('conversations-close').onclick = closePanels;
$('chat-close').onclick = closePanels;
$('dismiss').onclick = () => { hideBubble(); acknowledge(bubbleResult); showNextReply(); };
$('bubble-reveal').onclick = () => { speech?.finish(); };
$('bubble-expand').onclick = () => openReader(bubbleResult);
$('chat-read').onclick = () => openReader(unreadReplies(snapshot, acknowledgedResults).find(r => r.sessionId === snapshot.sessionId) ?? (snapshot.results ?? []).find(r => r.id === snapshot.sessions.find(s => s.id === snapshot.sessionId)?.replyId));
$('reader-close').onclick = closePanels;
for (const [id, offset] of [['reader-prev', -1], ['reader-next', 1]]) $(id).onclick = () => {
  const history = readerQueue ?? (snapshot.results ?? []).filter(r => r.sessionId === readerResult?.sessionId);
  openReader(history[history.findIndex(r => r.id === readerResult?.id) + offset], readerQueue);
};
$('reader-inbox').onclick = () => openRequests(false);
$('reader-session').onclick = () => { acknowledge(readerResult); continueSession(readerResult?.sessionId); };
$('conversation-list').onclick = event => {
  const card = event.target.closest('[data-session-id]');
  const session = card && snapshot.sessions.find(item => item.id === card.dataset.sessionId);
  if (!session) return;
  conversations.hidden = true;
  if (session.id !== snapshot.sessionId) selectSession(session.id);
  const result = unreadReplies(snapshot, acknowledgedResults).find(r => r.sessionId === session.id);
  if (result) openReader(result); else render();
};
function selectSession(id) {
  if (!id || !snapshot.sessions.some(session => session.id === id)) return false;
  pendingSessionId = id; snapshot = { ...snapshot, sessionId: id };
  send({ type: 'select', sessionId: id }); render();
  return true;
}
function continueSession(id) {
  if (selectSession(id)) openChat();
}
function openSession(id) {
  if (!id) return;
  if (sessionAttention.acknowledge(snapshot, pendingRequests(), id)) {
    reactionUntil = 0; appliedMood = undefined;
    noticeQueue.discard(notice => notice.sessionId === id && !notice.requestIds.length && ['error', 'blocked', 'interrupted', 'max-tokens'].includes(notice.category));
  }
  send({ type: 'open-session', sessionId: id }); hideBubble(); closePanels();
}
function hideToast() {
  clearTimeout(toastTimer);
  $('toast').hidden = true;
  toastNotice = undefined;
  toastGeneration = undefined;
  noticeSession = undefined;
}
$('conversation-open').onclick = () => openSession(snapshot.sessionId);
$('chat-session').onclick = () => openSession(snapshot.sessionId);
$('bubble-session').onclick = () => { acknowledge(bubbleResult); openSession(bubbleSession); };
$('message').oninput = () => { composer.edit(draftSessionId, $('message').value); };
$('chat-form').onsubmit = event => {
  event.preventDefault();
  const sessionId = snapshot.sessionId;
  if (!sessionId || snapshot.sessions.find(session => session.id === sessionId)?.chatAvailable === false) return;
  composer.edit(sessionId, $('message').value);
  const request = composer.begin(sessionId);
  if (!request) return;
  clearTimeout(touchTimer); render();
  clearTimeout(chatTimers.get(request.requestId));
  chatTimers.set(request.requestId, setTimeout(() => { chatTimers.delete(request.requestId); if (composer.expire(request)) render(); }, 15000));
  send(request);
  if (!native) {
    receive({ type: 'chat-result', sessionId, requestId: request.requestId, status: 'accepted' });
    demoState(sessionId, 'thinking');
    setTimeout(() => demoComplete(sessionId, uiCopy().demoReply(request.text)), 350);
  }
};
function preference(field) {
  if (native) send({ type: 'preference', field, value: !options[field] });
  else { options[field] = !options[field]; render(); }
}
$('toggle-roam').onclick = () => cycleRoam();
$('toggle-sleep').onclick = () => { if ($('toggle-sleep').disabled) return; asleep = !asleep; if (!asleep) react('happy'); menu.hidden = true; hideBubble(); updateMood(); };
$('toggle-notices').onclick = () => preference('notifications');
$('hide').onclick = () => { if (native) send({ type: 'hide' }); else closePanels(); };
$('toast').onclick = () => { openSession(noticeSession); hideToast(); };
document.addEventListener('keydown', event => { if (event.key === 'Escape') closePanels(); });
$('message').onkeydown = event => { if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) { event.preventDefault(); $('chat-form').requestSubmit(); } };
document.querySelectorAll('[data-gesture]').forEach(button => { button.onclick = () => {
  closePanels(); act(body, activeView, button.dataset.gesture === 'wave' ? 'wave' : 'love');
  if (!snapshot.active) react('happy');
}; });
document.addEventListener('pointerdown', () => sfx.unlock(), { capture: true });
document.addEventListener('pointermove', event => {
  const point = { x: event.clientX, y: event.clientY, t: event.timeStamp };
  if (mouseGuard) { hit(point.x, point.y); return; }
  if (pressing) dragPoint = point;
  if (pressing && !dragging && Math.hypot(point.x - dragStart.x, point.y - dragStart.y) > 6) {
    dragging = true; npcRelocated = true; npcSitPendingUntil = 0; clearTimeout(touchTimer); closePanels(); hideBubble();
  }
  const activity = sessionActivity(attentionSnapshot);
  const canCare = options.companionship !== 'off' && !activity.active && activity.mood === 'idle' && !pendingRequests().length && !userInputOccupied() && !asleep && interaction.hidden && ['idle', 'look', 'sit'].includes(body?.layout?.mode);
  if (companionStroke.move(point, { trusted: event.isTrusted, over: canCare && !!body?.hit(point), pressing, now: performance.now() })) { void companionClient.request('pet'); companionMessage(uiCopy().companionPetThanks); }
  body?.pointer('move', point);
  hit(point.x, point.y);
});
document.addEventListener('pointerleave', () => {
  body?.pointer('leave', {});
  if (!pressing) { cursorPoint = undefined; lastHit = false; native?.hit(false); }
});
function resizeStage() {
  if (innerWidth !== stageWidth) resizeOrigin ??= { ratio: (body?.layout?.x ?? stageWidth * .6) / stageWidth, facing: body?.layout?.facing ?? 1 };
  stageWidth = innerWidth;
  resizeLayout = body?.layout;
  body?.set({ bounds: bounds() });
  // Native geometry and viewport resize can arrive in either order. Placement
  // waits until this viewport reflects the newly acknowledged content bounds.
  if (pendingDisplayPlacement && innerWidth === displayGeometry?.contentBounds.width && innerHeight === displayGeometry?.contentBounds.height) {
    const targetX = innerWidth * pendingDisplayPlacement.ratio;
    if (pendingDisplayPlacement.drop) { const b = bounds(); body?.drop({ x: targetX, y: b.floorY - 220 * b.S }); }
    else body?.place(targetX, pendingDisplayPlacement.facing);
    pendingDisplayPlacement = undefined;
  }
  if (innerWidth === displayGeometry?.contentBounds.width && innerHeight === displayGeometry?.contentBounds.height) resizeOrigin = undefined;
  previewBody?.set({ bounds: previewBounds() }); position();
}
addEventListener('resize', resizeStage);
$('toggle-sound').onclick = () => { sfx.set(!sfx.isOn()); if (!sfx.isOn()) stopVoice(); updateMood(); };
inputDisplay.addEventListener('click', event => {
  if (event.target.closest('.b-cancel')) { event.preventDefault(); event.stopPropagation(); native?.action({ type: 'input-cancel' }); return; }
  if (inputDisplay.classList.contains('settled') && !inputDisplayState.fadeAt && !inputDisplay.hidden) { inputDisplayState.fadeAt = performance.now(); inputDisplay.classList.add('fading'); }
});


let last = performance.now(), companionCadence = { at: -Infinity, elapsed: 0 };
function animate(now) {
  const dt = Math.min((now - last) / 1000, .05); last = now;
  for (const [id, pending] of snoozing) if (now >= pending.expiresAt) { snoozing.delete(id); $('request-feedback').textContent = notificationCopy(notificationLocale()).unavailable; renderRequests(); }
  if (!options.notifications) { noticeQueue.clear(); interaction.hidden = true; }
  if (!interaction.hidden) {
    if (interaction.matches(':hover') || interaction.contains(document.activeElement)) interactionExpires = now + options.bubbleDurationMs;
    if (now >= interactionExpires) { interaction.hidden = true; currentNotice = undefined; showNextReply(); }
  }
  presentNextNotice();
  syncLayoutSerial();
  updateMood();
  maybeIdleHabit(now);
  if (liveMouth.pulse(now, !reduced && !document.hidden && pet.dataset.mood === 'talking')) body?.talk();
  // Only P1's fully idle pose renders at 30fps. Work and input retain the original cadence.
  // Accumulate real dt so rendering fewer frames never slows physics.
  const companionIdle = options.companionship !== 'off' && pet.dataset.mood === 'idle' && !companion.active && !hovered && !pressing && !dragging && !reducedNeedsStep && layoutSerial >= npcSitPendingUntil && layoutSerial >= performPendingUntil && body?.layout && !body.layout.moving && !userInputOccupied() && ![...composer.sessions.values()].some(s => !!s.text.trim() || s.phase === 'sending') && interaction.hidden && companionInvitation.hidden;
  companionCadence = advanceRenderCadence(companionCadence, now, dt, companionIdle);
  if (companionCadence.paint) {
    body?.tick(reduced && !reducedNeedsStep && !pressing && !['air', 'drag', 'wake'].includes(body.layout?.mode) ? 0 : companionCadence.dt);
    reducedNeedsStep = false;
  }
  if (!characters.hidden || libraryBusy) previewBody?.tick(reduced ? 0 : dt);
  if (speech && !bubble.hidden) {
    if (reduced) speech.finish(); else speech.step(dt);
    bubble.dataset.typing = String(!speech.done); $('bubble-reveal').hidden = speech.done;
    if (speech.done && speechExpires === Infinity) speechExpires = now + options.bubbleDurationMs;
    if (bubble.matches(':hover') || bubble.contains(document.activeElement)) speechExpires = now + options.bubbleDurationMs;
    if (now >= speechExpires) { hideBubble(); showNextReply(); }
  }
  if (!inputDisplay.hidden) {
    if (inputDisplayState.hideAt && !inputDisplayState.fadeAt && now >= inputDisplayState.hideAt && !inputDisplay.matches(':hover')) { inputDisplayState.fadeAt = now; inputDisplay.classList.add('fading'); }
    if (inputDisplayState.fadeAt && now >= inputDisplayState.fadeAt + 400) hideInputDisplay();
  }
  if (!petDialogue.hidden && petDialogueCurrent?.kind === 'say' && petDialogueCurrent.speech) {
    const current = petDialogueCurrent, speech = current.speech;
    if (reduced) { speech.finish(); triggerDialogueInline(current, Array.from(current.beat.text).length); } else speech.step(dt);
    petDialogue.dataset.typing = String(!speech.done);
    if (speech.done) {
      if (current.expires === Infinity) current.expires = now + 2600;
      if (petDialogue.matches(':hover') || petDialogue.contains(document.activeElement)) current.expires = now + 2600;
      if (now >= current.expires) {
        current.beatIndex++;
        if (current.beatIndex < current.beats.length) startDialogueBeat(); else finishPetDialogue();
      }
    }
  }
  position();
  refreshQuickVisibility();
  // The character can walk beneath a stationary cursor, or away from it.
  if (cursorPoint) hit(cursorPoint.x, cursorPoint.y);
  requestAnimationFrame(animate);
}
requestAnimationFrame(animate);

const demoTimers = new Map();
function demoState(id, mood, text = '') {
  clearTimeout(demoTimers.get(id));
  const session = snapshot.sessions.find(s => s.id === id);
  if (!session) return;
  Object.assign(session, { mood, active: ['thinking', 'talking', 'working', 'waiting'].includes(mood), text, updatedAt: Date.now(), revision: (session.revision ?? 0) + 1 });
  if (id === snapshot.sessionId) snapshot = { ...snapshot, ...session, sessionId: id };
  render();
}
function demoComplete(id, text) {
  const session = snapshot.sessions.find(s => s.id === id);
  const result = { id: `${id}:${Date.now()}:${snapshot.results.length}`, sessionId: id, text, time: Date.now(), read: false };
  snapshot.results.push(result);
  Object.assign(session, { reply: text, replyId: result.id, unread: (session.unread ?? 0) + 1 });
  demoState(id, 'happy', text);
  demoTimers.set(id, setTimeout(() => demoState(id, 'idle'), 2500));
}

if (native?.mouseGuard?.get) {
  Promise.resolve(native.mouseGuard.get()).then(value => { if (typeof value === 'boolean') applyMouseGuard(value); }).catch(() => {});
}
if (native) native.subscribe(receive);
else {
  document.body.classList.add('preview'); $('demo').hidden = false;
  options.size = 190; document.documentElement.style.setProperty('--size', '190px');
  snapshot.results = [];
  snapshot.sessionId = 'demo'; snapshot.sessions = [
    { id: 'demo', label: uiCopy().demoSession, project: 'dsh-coopanion', cwd: '/workspace/dsh-coopanion', prompt: uiCopy().demoPrompt, createdAt: Date.now() - 3600000, updatedAt: Date.now(), mood: 'idle', text: snapshot.text, revision: 0 },
    { id: 'demo-notes', label: uiCopy().demoOther, project: 'dsh-coopanion', cwd: '/workspace/dsh-coopanion', prompt: uiCopy().demoOtherPrompt, createdAt: Date.now() - 7200000, updatedAt: Date.now() - 1800000, mood: 'idle', text: '', revision: 0 },
  ];

  document.querySelectorAll('[data-demo]').forEach(button => { button.onclick = () => {
    const mood = button.dataset.demo;
    if (mood === 'happy') demoComplete(snapshot.sessionId, uiCopy().demoTexts.happy);
    else if (mood === 'long') demoComplete(snapshot.sessionId, uiCopy().demoLong);
    else if (mood === 'background') demoComplete(snapshot.sessions.find(s => s.id !== snapshot.sessionId).id, uiCopy().demoBackground);
    else demoState(snapshot.sessionId, mood, uiCopy().demoTexts[mood]);
  }; });
  y = innerHeight - pet.offsetHeight - 42; render();
  // Preview-only test hook: index.html#working / #thinking / #talking shows the
  // live work-status pill with a sample line (never used by the real pet).
  const autoDemo = location.hash.replace(/^#/, '').split('&')[0];
  const autoText = { thinking: '让我想一想…', working: '正在看文件 pet.js', talking: '正在组织回复…' }[autoDemo];
  if (autoText) demoState('demo', autoDemo, autoText);
}

async function setCharacter(view, scheme = '') {
  const next = await loadBody({ layer: $('body-layer'), pack: view, start: { x: body?.layout?.x ?? innerWidth * .68, facing: body?.layout?.facing ?? 1, scheme }, theme: 'light', bounds: bounds(),
    onSound: (name, kind, ...args) => { if (!(options.companionship !== 'off' && (npc.walkId || performance.now() < npcSoundUntil) && !companion.active && sessionActivity(attentionSnapshot).mood === 'idle' && performance.now() >= npcWorkUntil && !pressing && !dragging && !hovered && !userInputOccupied() && !sessionActivity(attentionSnapshot).active)) sfx.play(name, kind, ...args); },
    onEvent: (kind, detail) => { if (body === next) onBody(kind, detail); },
    onError: error => { characterStatus('bodyError', error.message); if (body === next && view.id !== BUILTIN_ID) void restoreBuiltin(); },
  });
  if (npc.walkId) body?.stopWalk(npc.walkId);
  manualWalk = null; npc = initialNpc(++npcGeneration); npcEvent = undefined; npcRelocated = false; npcGeometry = undefined; npcGroundLayout = undefined; npcSeated = false; lastLayout = undefined; npcSitPendingUntil = 0; performPendingUntil = 0;
  companionStroke.reset(); companion = initialCompanionship(); companionAction = companionManualId = undefined; companionInvitation.hidden = companionFeedback.hidden = true;
  body?.dispose(); body = next; body.set({ bounds: bounds() }); activeView = view; activeScheme = knownScheme(view, scheme); activeName = nameIn(view.name);
  actionRestorePending = false; activityWords = view.vocab.map(w => w.id).filter(w => next.words?.includes(w)); hourCheckedAt = -Infinity;
  nextHabitAt = performance.now() + idleDelay(); playWord = ''; playShowUntil = 0;
  // A new body has not reported its geometry yet. Retire the previous body's
  // input region until position() receives the new body's first frame.
  pet.hidden = true; delete pet.dataset.mode; delete pet.dataset.pressing;
  appliedMood = appliedControls = undefined;
  if (options.companionship !== 'off') { void companionClient.load(view.id); companionReadAt = performance.now() + 60000; } else { companionClient.epoch++; companionClient.characterId = view.id; companionClient.summary = null; }
  sfx.usePack(view.base, view.sounds);
  pet.dataset.character = view.id; pet.dataset.scheme = activeScheme;
  applyAppearance();
  pet.setAttribute('aria-label', uiCopy().petLabel(activeName));
  render();
}
function applyAppearance() {
  const preset = activeView.presets.find(p => p.id === activeScheme);
  const accent = preset?.accent ?? activeView.axes[0]?.options.find(o => o.id === activeScheme)?.accent ?? '#4d6bfe';
  document.documentElement.style.setProperty('--skin-eye', accent);
  document.documentElement.style.setProperty('--accent', preset?.console?.light.a ?? accent);
  document.documentElement.style.setProperty('--accent2', preset?.console?.light.a2 ?? accent);
  $('chat-character').textContent = activeName; $('menu-name').textContent = activeName;
  const thumb = preset?.thumb ?? activeView.thumb;
  $('menu-portrait').hidden = !thumb; $('menu-emblem').hidden = !!thumb;
  if (thumb) { $('menu-portrait').src = new URL(activeView.base + thumb, location.href).href; $('menu-portrait').onerror = () => { $('menu-portrait').hidden = true; $('menu-emblem').hidden = false; }; }
  trayKey = undefined; updateMood();
}
async function restoreBuiltin() {
  try { const view = await library.load(BUILTIN_ID); await setCharacter(view); await library.select(BUILTIN_ID, activeScheme); }
  catch (error) { characterStatus('builtinError', error.message); }
}
function setBusy(value) {
  libraryBusy = value;
  for (const id of ['character-select', 'character-import', 'character-use', 'character-scheme', 'character-action', 'character-test']) $(id).disabled = value;
  for (const el of $('character-axes').querySelectorAll('select')) el.disabled = value;
  $('character-use').disabled = value || !previewCharacter;
  $('character-remove').disabled = value || $('character-select').value === BUILTIN_ID;
}
function fillSchemes(pack, scheme) {
  previewScheme = knownScheme(pack, scheme);
  const choices = pack.presets.map(p => new Option(nameIn(p.name) || p.id, p.id));
  choices.push(new Option(pack.axes.length ? uiCopy().customOutfit : uiCopy().defaultScheme, '__custom'));
  $('character-scheme').replaceChildren(...choices);
  $('character-scheme').value = pack.presets.some(p => p.id === previewScheme) ? previewScheme : '__custom';
  const preset = pack.presets.find(p => p.id === previewScheme), parts = previewScheme.split('-');
  $('character-axes').replaceChildren(...pack.axes.map((axis, i) => {
    const label = document.createElement('label'); label.textContent = nameIn(axis.name);
    const select = document.createElement('select'); select.dataset.axis = axis.id; select.setAttribute('aria-label', nameIn(axis.name));
    select.replaceChildren(...axis.options.map(o => new Option(nameIn(o.name), o.id)));
    select.value = preset?.pick[axis.id] ?? parts[i]; label.append(select); return label;
  }));
  $('character-axes').hidden = pack.axes.length === 0 || (pack.axes.length === 1 && pack.axes[0].options.every(o => pack.presets.some(p => p.pick[pack.axes[0].id] === o.id)));
}
async function preview(id) {
  previewCharacter = undefined; previewBody?.dispose(); previewBody = undefined;
  const view = await library.load(id);
  fillSchemes(view, libraryState.schemes[id]);
  $('character-action').replaceChildren(...view.vocab.map(w => new Option(wordName(w, view), w.id)));
  $('character-action').value = view.vocab.some(w => w.id === 'wave') ? 'wave' : view.vocab[0]?.id ?? '';
  const next = await loadBody({ layer: $('character-preview'), pack: view, start: { x: previewBounds().W / 2, facing: 1, scheme: previewScheme }, theme: 'light', bounds: previewBounds(),
    onError: error => { previewCharacter = undefined; characterStatus('previewError', error.message); setBusy(false); },
  });
  previewBody = next; previewBody.set({ roam: 'off' }); previewCharacter = view;
  $('character-about').textContent = nameIn(view.about);
  $('character-credit').textContent = uiCopy().authorCredit(view.author ?? uiCopy().unknownAuthor, view.credits?.map(c => c.name).join('、') ?? '', view.builtin ? uiCopy().builtinLicense : view.license ?? uiCopy().authorLicense);
  setCopyNode('character-use', pet.dataset.character === id ? 'using' : 'useCharacter');
}
async function refreshCharacters(selected) {
  libraryState = await library.list();
  $('character-select').replaceChildren(...libraryState.characters.map(pack => new Option(nameIn(pack.name), pack.id)));
  $('character-select').value = selected ?? libraryState.selected;
  if (!$('character-select').value) $('character-select').value = BUILTIN_ID;
  await preview($('character-select').value);
  if (libraryState.problems.length) characterStatus('operationError', libraryState.problems.join('; '));
}
async function characterOperation(operation) {
  if (libraryBusy) return;
  setBusy(true);
  try { await operation(); }
  catch (error) { characterStatus('operationError', String(error.message ?? error).slice(0, 400)); }
  finally { setBusy(false); position(); }
}
$('open-characters').onclick = () => {
  closePanels(); hideBubble(); characters.hidden = false; position();
  void characterOperation(() => refreshCharacters(pet.dataset.character));
};
$('characters-close').onclick = () => { previewBody?.dispose(); previewBody = undefined; closePanels(); };
$('character-select').onchange = () => void characterOperation(() => preview($('character-select').value));
$('character-scheme').onchange = () => void characterOperation(async () => {
  const scheme = $('character-scheme').value;
  const custom = [...$('character-axes').querySelectorAll('select')].map(el => el.value).join('-');
  fillSchemes(previewCharacter, scheme === '__custom' ? custom : scheme);
  await previewBody?.setScheme(previewScheme, { fade: reduced ? 0 : .25 });
  setCopyNode('character-use', 'useScheme');
});
$('character-axes').onchange = () => void characterOperation(async () => {
  const scheme = [...$('character-axes').querySelectorAll('select')].map(el => el.value).join('-');
  fillSchemes(previewCharacter, scheme);
  await previewBody?.setScheme(previewScheme, { fade: reduced ? 0 : .25 });
  setCopyNode('character-use', 'useOutfit');
});
$('character-test').onclick = () => { if (previewBody && previewCharacter) act(previewBody, previewCharacter, $('character-action').value); };
$('character-import').onclick = () => $('character-file').click();
$('character-file').onchange = () => void characterOperation(async () => {
  const file = $('character-file').files[0]; if (!file) return;
  try {
    if (file.size > PACK_LIMIT) throw new Error(uiCopy().packTooLarge);
    const after = await library.import(await file.arrayBuffer());
    await refreshCharacters(after.importedId);
    characterStatus('imported');
  } finally { $('character-file').value = ''; }
});
$('character-use').onclick = () => void characterOperation(async () => {
  if (!previewCharacter) return;
  const scheme = previewScheme;
  if (activeView?.id === previewCharacter.id && activeView.revision === previewCharacter.revision) {
    await body.setScheme(scheme, { fade: reduced ? 0 : .25 }); activeScheme = scheme; pet.dataset.scheme = scheme;
    applyAppearance();
  } else await setCharacter(previewCharacter, scheme);
  await library.select(previewCharacter.id, scheme);
  setCopyNode('character-use', 'using'); characterStatus('switched');
});
$('character-remove').onclick = () => void characterOperation(async () => {
  const id = $('character-select').value;
  if (pet.dataset.character === id) await restoreBuiltin();
  previewBody?.dispose(); previewBody = undefined;
  await library.remove(id); await refreshCharacters(); characterStatus('removed');
});
void (async () => {
  setBusy(true);
  try {
    libraryState = await library.list();
    try { await setCharacter(await library.load(libraryState.selected), libraryState.schemes[libraryState.selected]); }
    catch (error) { await restoreBuiltin(); characterStatus('restoreError', String(error.message ?? error).slice(0, 300)); }
  } catch (error) { characterStatus('loadError', error.message); }
  finally { setBusy(false); }
})();
