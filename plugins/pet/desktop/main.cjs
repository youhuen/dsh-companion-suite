const { app, BrowserWindow, ipcMain, powerMonitor, screen, Menu, Tray, nativeImage, shell } = require('electron');
const { join } = require('node:path');
const { homedir } = require('node:os');
const { readFileSync, writeFileSync, appendFileSync } = require('node:fs');
const http = require('node:http');
const { Diagnostics } = require('../dist/diagnostics.cjs');
const { z } = require('zod');
const diagnosticCount = z.number().int().min(0).max(1000000000);
const diagnosticCounts = z.object({ routines: z.object({ observe: diagnosticCount, play: diagnosticCount, rest: diagnosticCount, greeting: diagnosticCount }).strict(), invitationsShown: diagnosticCount, invitationsExpired: diagnosticCount, invitationsAccepted: diagnosticCount, invitationsLater: diagnosticCount, invitationsQuiet: diagnosticCount }).strict();
const diagnosticRenderer = z.object({ npc: z.object({ phase: z.enum(['home', 'prepare', 'outbound', 'observe', 'return', 'yield', 'resume']), reason: z.enum(['none', 'disabled', 'input', 'unknown', 'pointer', 'work', 'user', 'lifecycle', 'geometry', 'capability']), keyboard: z.enum(['active', 'idle', 'unknown']), keyboardBackend: z.enum(['macos', 'windows', 'x11', 'none']).optional(), keyboardStatus: z.enum(['disabled', 'starting', 'available', 'unsupported-platform', 'unsupported-session', 'missing-dependency', 'failed', 'stale', 'unavailable', 'protocol-error']).optional(), targetValid: z.boolean(), compact: z.boolean() }).strict().optional(), mode: z.enum(['off', 'quiet', 'interactive']), roam: z.enum(['off', 'calm', 'free']).optional(), activity: z.enum(['idle', 'observe', 'play', 'rest', 'greeting']), invitation: z.enum(['none', 'pending', 'shown']), mood: z.string().regex(/^[a-z-]{1,24}$/), careUnavailable: z.boolean(), hidden: z.boolean(), hour: z.number().int().min(0).max(23), queues: z.object({ carePending: diagnosticCount, pendingInteractions: diagnosticCount, composerSessions: diagnosticCount, chatTimers: diagnosticCount, snoozing: diagnosticCount, shownResults: diagnosticCount, acknowledgedResults: diagnosticCount }).strict(), counts: diagnosticCounts, heapBytes: z.number().min(0).max(Number.MAX_SAFE_INTEGER), nodes: diagnosticCount }).strict();
const { randomBytes } = require('node:crypto');
const { once } = require('node:events');
const { CompanionStore, companionRequest } = require('../dist/companion-store.cjs');
const { CharacterStore } = require('../dist/character-store.cjs');
const { createPetServer } = require('../dist/figure-server.cjs');
const { trayState, trayLocale } = require('./tray-state.cjs');
const { createDisplayController } = require('./display-controller.cjs');
const { installAlwaysOnTop } = require('./always-on-top.cjs');
const { petCopy, petLanguage } = require('../web/locale.js');
const localAsr = require('./voice/asr.cjs');
app.setName(petCopy('en').defaultName);
if (process.env.DSH_PET_TEST_DATA_DIR) {
  app.setPath('userData', process.env.DSH_PET_TEST_DATA_DIR);
  app.setPath('crashDumps', join(process.env.DSH_PET_TEST_DATA_DIR, 'crashes'));
}
if (process.platform === 'win32') app.setAppUserModelId('dev.takboo.dsh-coopanion');

// Used only by the virtual-display test; normal installations retain Chromium's sandbox.
if (process.env.DSH_PET_TEST_NO_SANDBOX === '1') {
  app.commandLine.appendSwitch('no-sandbox');
  app.commandLine.appendSwitch('enable-unsafe-swiftshader');
}
// DSH-side manual walks must keep animating while the transparent pet is
// occluded by a fullscreen game. These switches are local to the pet process.
if (process.env.DSH_PET_TEST_NO_SANDBOX !== '1') {
  app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
  app.commandLine.appendSwitch('disable-renderer-backgrounding');
  app.commandLine.appendSwitch('disable-background-timer-throttling');
  app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
}
if (process.env.DSH_PET_TEST_DEBUG_PORT) {
  app.commandLine.appendSwitch('remote-debugging-address', '127.0.0.1');
  app.commandLine.appendSwitch('remote-debugging-port', process.env.DSH_PET_TEST_DEBUG_PORT);
}
const displayTest = process.env.DSH_PET_TEST_NO_SANDBOX === '1' && !!process.env.DSH_PET_TEST_DEBUG_PORT;
const keyboardActivity = require('./keyboard-activity.cjs').createKeyboardActivity();
const { createVoiceHotkey } = require('./voice-hotkey.cjs');
const { initialLockState } = require('./lifecycle-state.cjs');
let win, tray, options, lastFrame, poll, assetServer, characters, companions, displays, diagnostics, diagnosticRead, disposeAlwaysOnTop;
let lifecycle = { locks: 0, unlocks: 0, suspends: 0, resumes: 0 };
const configureDiagnostics = () => {
  if (options?.diagnostics !== true) {
    lifecycle = { locks: 0, unlocks: 0, suspends: 0, resumes: 0 };
    if (diagnosticRead) { clearTimeout(diagnosticRead.timer); diagnosticRead.resolve(null); diagnosticRead = undefined; }
  }
  void diagnostics?.configure(options?.diagnostics === true).catch(() => console.error('Local diagnostics unavailable'));
};
function readRendererDiagnostics() {
  if (options?.diagnostics !== true || !win || win.isDestroyed() || diagnosticRead) return Promise.resolve(null);
  return new Promise(resolve => {
    const requestId = randomBytes(16).toString('hex');
    const timer = setTimeout(() => { if (diagnosticRead?.requestId === requestId) { diagnosticRead = undefined; resolve(null); } }, 1200);
    diagnosticRead = { requestId, resolve, timer }; forward({ type: 'diagnostics-read', requestId });
  });
}
let presentation = {}, lastTrayKey, lastIconKey, iconBase, iconAppearance;
let interactive = null;
let mouseGuard = false;
const generation = Number(process.env.DSH_PET_GENERATION ?? 1);
let visibilityRevision = 0, screenLocked = process.env.DSH_PET_SCREEN_LOCKED === '1', systemAsleep = process.env.DSH_PET_SYSTEM_ASLEEP === '1';
let lockStateKnown = false;
let suspended = true;
let desiredVisible = process.env.DSH_PET_VISIBLE !== '0', userClosed = false;
function visibility() { if (win && !win.isDestroyed()) { process.send?.({ type: 'visibility', generation, visibilityRevision: ++visibilityRevision, visible: win.isVisible(), desiredVisible, suspended, screenLocked, systemAsleep, lockStateKnown }); syncTray(); } }
function forward(message) { if (win && !win.isDestroyed()) win.webContents.send('pet:update', message); }
function readMouseGuard() {
  try { return JSON.parse(readFileSync(join(app.getPath('userData'), 'mouse-guard.json'), 'utf8'))?.enabled === true; } catch { return false; }
}
function persistMouseGuard(enabled) {
  try { writeFileSync(join(app.getPath('userData'), 'mouse-guard.json'), JSON.stringify({ enabled }, null, 2) + '\n', 'utf8'); } catch { /* the preference still applies to this run */ }
}
function setMouseGuard(enabled) {
  mouseGuard = enabled === true;
  persistMouseGuard(mouseGuard);
  forward({ type: 'mouse-guard', enabled: mouseGuard });
  if (mouseGuard) hit(false);
  syncTray();
  return mouseGuard;
}
let inputServer, inputCancelSeq = 0, inputDisplayState = { phase: 'idle', text: '', at: 0 };
// The old page-side mailbox stays only for compatibility with the Harness
// voice client's poll. It is intentionally never fed: dictation now belongs
// entirely to the desktop pet process, including capture and recognition.
let voiceCommandSeq = Date.now(), voicePollCount = 0, voiceAck = null;
function inputDisplayMessage(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  if (!['idle', 'typing', 'listening', 'transcribing', 'sent'].includes(value.phase)) return null;
  const text = typeof value.text === 'string' ? value.text.replace(/\0/g, '').slice(0, 4000) : '';
  return { type: 'input-display', phase: value.phase, text };
}
let voiceChatRequest = null;
const VOICE_MAX_MS = 120000, VOICE_MIN_SAMPLES = 16000 * 0.25, VOICE_MAX_SAMPLES = 16000 * 120;
const localVoice = { phase: 'idle', captureId: 0, pcmParts: [], pcmSamples: 0, startedAt: 0, maxTimer: null, finishTimer: null, targetSessionId: '', pendingRequestId: '', pendingText: '' };
// Legacy talk-key behaviour, owned entirely by the pet process: quickly tap
// left Alt twice, keep the second press held while speaking, release to send.
const TALK_TAP_MAX_MS = 300, TALK_TAP_GAP_MS = 400;
const talkKey = { pressed: false, count: 0, pressAt: 0, lastUp: -Infinity, active: false, timer: null, startedCapture: false };
// Which conversation the DSH window is actually showing. The DSH client
// reports this over loopback when its selected session changes. Voice input
// must never guess by activity: an older background task can be "active" while
// the user is looking at a new conversation.
let currentUiSession = { id: '', at: 0 };
// The partner can pin one conversation as the place to chat with the pet.
// When chat-pin.json names a session, voice input only ever targets that
// session and never follows the DSH window's selection again.
const CHAT_PIN_FILE = 'chat-pin.json';
function isValidChatSessionId(id) {
  return typeof id === 'string' && id.length > 0 && id.length <= 512 && /^[A-Za-z0-9:_.-]+$/.test(id);
}
function readChatPin() {
  try {
    const raw = readFileSync(join(app.getPath('userData'), CHAT_PIN_FILE), 'utf8');
    const parsed = JSON.parse(raw);
    const id = typeof parsed?.sessionId === 'string' ? parsed.sessionId.trim() : '';
    return isValidChatSessionId(id) ? id : '';
  } catch { return ''; }
}
function writeChatPin(sessionId) {
  if (!isValidChatSessionId(sessionId)) throw new Error('invalid session id');
  writeFileSync(join(app.getPath('userData'), CHAT_PIN_FILE), JSON.stringify({ sessionId }, null, 2) + '\n', 'utf8');
}
function clearChatPin() {
  try { writeFileSync(join(app.getPath('userData'), CHAT_PIN_FILE), '', 'utf8'); } catch { /* the pin is already unusable */ }
}
// Ask the DSH host whether a pinned chat really exists. The pet's snapshot can
// still list closed sessions, so only the host's session service is trusted.
// Resolves true/false, or null when an older host cannot answer the probe.
const chatProbes = new Map();
let hostProbeSupport = null;
function probeChatSession(sessionId, timeoutMs = 1800) {
  return new Promise(resolve => {
    if (!isValidChatSessionId(sessionId) || !process.connected || hostProbeSupport === false) { resolve(null); return; }
    const requestId = `probe-${Date.now()}-${randomBytes(4).toString('hex')}`;
    const finish = value => {
      const entry = chatProbes.get(requestId);
      if (!entry) return;
      clearTimeout(entry.timer); chatProbes.delete(requestId);
      if (typeof value === 'boolean') hostProbeSupport = true;
      else hostProbeSupport = false;
      resolve(value);
    };
    const timer = setTimeout(() => finish(null), timeoutMs);
    chatProbes.set(requestId, { finish, timer });
    try {
      if (process.send({ type: 'action', action: { type: 'chat-probe', sessionId, requestId } }) === false) finish(null);
    } catch { finish(null); }
  });
}
function voiceLog(event, detail) {
  try { appendFileSync(join(app.getPath('userData'), 'voice-input.log'), `${new Date().toISOString()} ${event} ${JSON.stringify(detail ?? {})}\n`, 'utf8'); } catch { /* diagnostics must never block dictation */ }
}
function voiceShow(phase, text = '') {
  const message = inputDisplayMessage({ phase, text });
  if (!message) return;
  inputDisplayState = { phase: message.phase, text: message.text, at: Date.now() };
  forward(message);
}
function voiceChooseTarget() {
  const snapshot = lastFrame?.snapshot, sessions = snapshot?.sessions;
  if (!Array.isArray(sessions)) return null;
  const available = sessions.filter(session => session && typeof session.id === 'string' && session.chatAvailable !== false);
  if (!available.length) return null;
  // Only the conversation pinned by the dialogue plugin may receive speech.
  // Without a pin, or when the pinned session is not chat-capable right now,
  // refuse instead of following the DSH window selection or guessing by
  // recent activity.
  const pinned = readChatPin();
  if (!pinned) return null;
  return available.find(session => session.id === pinned) ?? null;
}
// The pet's snapshot carries each session's cwd and last activity. Resolve the
// current chat in the dedicated chat workspace without depending on the stale
// pin: the most recently active chat-capable session wins.
function resolveChatTarget(excludeId = '') {
  const sessions = lastFrame?.snapshot?.sessions;
  if (!Array.isArray(sessions)) return null;
  let configuredChatCwd = '';
  try {
    const petPaths = JSON.parse(readFileSync(join(app.getPath('userData'), 'pet-paths.json'), 'utf8'));
    configuredChatCwd = typeof petPaths.chatWorkspace === 'string'
      ? petPaths.chatWorkspace.replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase() : '';
  } catch {}
  const rows = sessions.filter(session => session && isValidChatSessionId(session.id) && session.id !== excludeId && session.chatAvailable !== false
    && typeof session.cwd === 'string'
    && (!configuredChatCwd || session.cwd.replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase() === configuredChatCwd));
  rows.sort((a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0));
  return rows[0] ?? null;
}
function adoptChatTarget(target, reason, from = '') {
  if (!target || !isValidChatSessionId(target.id)) return false;
  try {
    writeChatPin(target.id);
    voiceLog('chat-rebind', { from: from || null, to: target.id, reason });
    return true;
  } catch { return false; }
}
let pinHealRunning = false;
function healChatPin() {
  if (pinHealRunning || localVoice.phase !== 'idle') return;
  const pinned = readChatPin();
  const sessions = lastFrame?.snapshot?.sessions;
  const listed = Array.isArray(sessions) && sessions.some(session => session?.id === pinned && session.chatAvailable !== false);
  if (pinned && listed) return;
  pinHealRunning = true;
  const finish = () => { pinHealRunning = false; };
  if (!pinned || !isValidChatSessionId(pinned)) {
    const fallback = resolveChatTarget();
    if (fallback) adoptChatTarget(fallback, 'heal-empty-pin', pinned);
    finish();
    return;
  }
  void probeChatSession(pinned).then(alive => {
    if (alive === false && localVoice.phase === 'idle') {
      const fallback = resolveChatTarget(pinned);
      if (fallback) adoptChatTarget(fallback, 'heal-stale-pin', pinned);
      else clearChatPin();
    }
    finish();
  }).catch(finish);
}
function clearVoiceTimers() {
  clearTimeout(localVoice.maxTimer); clearTimeout(localVoice.finishTimer);
  localVoice.maxTimer = null; localVoice.finishTimer = null;
}
function resetVoiceBuffers() {
  localVoice.pcmParts = []; localVoice.pcmSamples = 0; localVoice.targetSessionId = ''; localVoice.startedAt = 0;
}
function voiceFail(text, code, captureId = localVoice.captureId) {
  if (captureId !== localVoice.captureId) return;
  const wasActive = localVoice.phase !== 'idle';
  voiceLog('failed', { captureId, code });
  localVoice.phase = 'idle'; localVoice.captureId++;
  clearVoiceTimers(); resetVoiceBuffers();
  if (wasActive) voiceShow('sent', text);
}
function beginLocalVoice() {
  if (localVoice.phase !== 'idle') return;
  const captureId = ++localVoice.captureId;
  clearVoiceTimers(); resetVoiceBuffers();
  localVoice.phase = 'starting';
  localVoice.startedAt = Date.now();
  let pinned = readChatPin();
  let chosen = voiceChooseTarget();
  if (!chosen) {
    const fallback = resolveChatTarget();
    if (fallback && adoptChatTarget(fallback, 'begin-target-unavailable', pinned)) {
      pinned = fallback.id;
      chosen = fallback;
    }
  }
  if (!chosen && pinned && isValidChatSessionId(pinned)) {
    // The snapshot can be incomplete right after DSH starts. Trust the
    // authoritative host probe before submitting; never fail on a stale list.
    chosen = { id: pinned };
    voiceLog('pin-pending-host-check', { captureId, pin: pinned });
  }
  localVoice.targetSessionId = chosen?.id ?? '';
  if (!pinned) {
    voiceLog('no-pin', { captureId, ui: currentUiSession.id || null, current: lastFrame?.snapshot?.sessionId ?? null });
    voiceFail('聊天还没绑定好，请先在「对话」面板打开一次再说话', 'no-chat-pin', captureId);
    return;
  }
  if (!localVoice.targetSessionId) {
    voiceLog('no-target', { captureId, pin: pinned, ui: currentUiSession.id || null, current: lastFrame?.snapshot?.sessionId ?? null });
    voiceFail('固定聊天会话暂时不可用，请稍后再试', 'chat-pin-unavailable', captureId);
    return;
  }
  forward({ type: 'voice-control', action: 'start', captureId });
  // Let the renderer silence its own bubble/sound before the microphone opens.
  voiceShow('listening', '正在倾听…');
  voiceLog('start', { captureId, target: localVoice.targetSessionId, pin: pinned || null, ui: currentUiSession.id || null, current: lastFrame?.snapshot?.sessionId ?? null,
    candidates: (lastFrame?.snapshot?.sessions ?? []).slice(0, 12).map(session => ({ id: session.id, updatedAt: session.updatedAt, createdAt: session.createdAt, active: session.active, chatAvailable: session.chatAvailable })) });
  localVoice.maxTimer = setTimeout(() => {
    if (localVoice.captureId === captureId && (localVoice.phase === 'starting' || localVoice.phase === 'listening')) {
      voiceLog('max-duration', { captureId });
      stopLocalVoice('max-duration');
    }
  }, VOICE_MAX_MS);
}
function cancelLocalVoice(reason = 'cancel') {
  if (localVoice.phase === 'idle') return;
  const captureId = localVoice.captureId;
  clearVoiceTimers(); resetVoiceBuffers();
  localVoice.phase = 'idle'; localVoice.captureId++;
  forward({ type: 'voice-control', action: 'cancel', captureId });
  voiceShow('idle', '');
  voiceLog('cancel', { captureId, reason });
}
function stopLocalVoice(reason = 'user') {
  if (localVoice.phase === 'idle') return;
  if (localVoice.phase === 'starting') { cancelLocalVoice(reason); return; }
  if (localVoice.phase !== 'listening') return;
  clearTimeout(localVoice.maxTimer); localVoice.maxTimer = null;
  const captureId = localVoice.captureId;
  localVoice.phase = 'transcribing';
  voiceShow('transcribing', '正在识别…');
  forward({ type: 'voice-control', action: 'stop', captureId });
  voiceLog('stop', { captureId, reason, durationMs: Date.now() - localVoice.startedAt });
  localVoice.finishTimer = setTimeout(() => finalizeLocalVoice(captureId, 'renderer-timeout'), 1500);
}
function finalizeLocalVoice(captureId, reason = 'renderer-stopped') {
  if (captureId !== localVoice.captureId || localVoice.phase !== 'transcribing') return;
  clearTimeout(localVoice.finishTimer); localVoice.finishTimer = null;
  const bytes = localVoice.pcmSamples * 2;
  if (localVoice.pcmSamples < VOICE_MIN_SAMPLES) { voiceFail('没听清，再说一次？', 'too-short', captureId); return; }
  if (localVoice.pcmSamples > VOICE_MAX_SAMPLES) { voiceFail('录音太长了，请分段说', 'too-long', captureId); return; }
  const pcm = localVoice.pcmParts.length === 1 ? localVoice.pcmParts[0] : Buffer.concat(localVoice.pcmParts, bytes);
  localVoice.pcmParts = [];
  const speech = localAsr.analyzeSpeech(pcm);
  if (!speech.hasSpeech) {
    voiceLog('silence-skip', { captureId, durationMs: speech.durationMs, activeMs: speech.activeMs,
      noiseFloorRms: speech.noiseFloorRms, thresholdRms: speech.thresholdRms, peakRms: speech.peakRms });
    voiceFail('没听清，再说一次？', 'silence', captureId);
    return;
  }
  localVoice.phase = 'submitting';
  voiceLog('recognize-start', { captureId, samples: localVoice.pcmSamples, durationMs: Math.round(bytes / 32), done: reason });
  void localAsr.transcribe(pcm).then(text => {
    if (captureId !== localVoice.captureId || localVoice.phase !== 'submitting') return;
    const clean = String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, 2000);
    if (!clean) { voiceFail('没听清，再说一次？', 'empty-result', captureId); return; }
    voiceLog('recognized', { captureId, chars: clean.length });
    void submitLocalVoice(clean, captureId);
  }).catch(error => {
    if (captureId !== localVoice.captureId) return;
    voiceLog('asr-error', { captureId, error: String(error?.message ?? error).slice(0, 240) });
    voiceFail('语音识别失败，请再试一次', 'asr-error', captureId);
  });
}
async function submitLocalVoice(text, captureId) {
  const pinned = readChatPin();
  if (!pinned) {
    voiceLog('no-pin', { captureId, ui: currentUiSession.id || null });
    voiceFail('聊天还没绑定好，这条语音没有发送，请先在「对话」面板打开一次', 'no-chat-pin', captureId);
    return;
  }
  // The pinned chat session is locked when listening starts. If the binding
  // changed while speaking, do not post the sentence into either chat.
  if (pinned && localVoice.targetSessionId && localVoice.targetSessionId !== pinned) {
    voiceLog('target-changed', { captureId, started: localVoice.targetSessionId, pin: pinned });
    voiceFail('固定聊天会话已更改，这条语音没有发送，请再说一次', 'pin-changed', captureId);
    return;
  }
  // The DSH window selection is irrelevant: the partner may look at any work
  // conversation while talking to the pet.
  const sessions = lastFrame?.snapshot?.sessions;
  let target = Array.isArray(sessions)
    ? sessions.find(session => session && session.id === pinned && session.chatAvailable !== false) ?? null
    : null;
  if (!target && isValidChatSessionId(pinned)) target = { id: pinned };
  if (!target) {
    const fallback = resolveChatTarget();
    if (fallback && adoptChatTarget(fallback, 'submit-target-unavailable', pinned)) target = fallback;
  }
  if (!target) {
    voiceLog('no-target', { captureId, ui: currentUiSession.id || null, locked: localVoice.targetSessionId || null, pin: pinned || null, current: lastFrame?.snapshot?.sessionId ?? null });
    voiceFail('固定聊天会话暂时不可用，这条语音没有发送', 'chat-pin-unavailable', captureId);
    return;
  }
  // A deleted chat can linger in the snapshot. Verify with the live session
  // service before posting anything; an old host that cannot probe is treated
  // as "unknown" so dictation keeps working on older installations.
  let alive = await probeChatSession(target.id);
  if (captureId !== localVoice.captureId || localVoice.phase !== 'submitting') {
    voiceLog('submit-superseded', { captureId, phase: localVoice.phase });
    return;
  }
  if (readChatPin() !== pinned) {
    voiceLog('target-changed', { captureId, started: pinned, pin: readChatPin() });
    voiceFail('固定聊天会话已更改，这条语音没有发送，请再说一次', 'pin-changed', captureId);
    return;
  }
  if (alive === false) {
    // The pinned chat was deleted. Re-resolve the current chat in the chat
    // workspace, move the binding there and send this same utterance to it.
    const fallback = resolveChatTarget(target.id);
    if (fallback && adoptChatTarget(fallback, 'stale-pin-preflight', target.id)) {
      target = fallback;
      alive = await probeChatSession(target.id);
      if (captureId !== localVoice.captureId || localVoice.phase !== 'submitting') return;
    }
    if (alive === false) {
      clearChatPin();
      voiceLog('chat-session-gone', { captureId, sessionId: target.id, source: 'preflight' });
      voiceFail('聊天会话已更新，但没找到新的聊天，这条语音没有发送，请再说一次', 'chat-session-gone', captureId);
      return;
    }
  }
  if (alive === null) voiceLog('chat-probe-unavailable', { captureId, sessionId: target.id });
  if (target.id !== lastFrame?.snapshot?.sessionId) act({ type: 'select', sessionId: target.id });
  const requestId = `voice-${Date.now()}-${randomBytes(4).toString('hex')}`;
  const request = voiceChatRequest?.({ type: 'chat', sessionId: target.id, requestId, text, clientTimeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Shanghai' });
  if (!request) { voiceFail('这条语音无法发送到 DSH', 'invalid-request', captureId); return; }
  localVoice.phase = 'idle'; localVoice.captureId++;
  localVoice.pendingRequestId = requestId;
  localVoice.pendingText = text;
  clearVoiceTimers(); resetVoiceBuffers();
  act(request);
  voiceShow('sent', text);
  voiceLog('submitted', { captureId, target: target.id, pin: pinned || null, chars: text.length, requestId });
}
function voiceCommand(action) {
  if (action === 'start') { if (localVoice.phase === 'idle') beginLocalVoice(); return; }
  if (action === 'stop') { stopLocalVoice('user'); return; }
  if (action === 'cancel') { cancelLocalVoice('user'); return; }
  if (action === 'toggle') {
    if (localVoice.phase === 'idle') beginLocalVoice();
    else if (localVoice.phase === 'listening' || localVoice.phase === 'starting') stopLocalVoice('user');
    else voiceLog('toggle-ignored', { phase: localVoice.phase });
  }
}
function clearTalkHoldTimer() {
  if (talkKey.timer) { clearTimeout(talkKey.timer); talkKey.timer = null; }
}
function startTalkKeyCapture() {
  talkKey.count = 0;
  talkKey.active = true;
  if (localVoice.phase !== 'idle') {
    talkKey.startedCapture = false;
    voiceLog('talk-key-busy', { phase: localVoice.phase });
    return;
  }
  talkKey.startedCapture = true;
  voiceLog('talk-key-start', { captureId: localVoice.captureId + 1, ui: currentUiSession.id || null });
  beginLocalVoice();
}
function endTalkKeyCapture() {
  const owned = talkKey.startedCapture;
  talkKey.startedCapture = false;
  if (!owned) return;
  if (localVoice.phase === 'starting' || localVoice.phase === 'listening') stopLocalVoice('talk-key');
}
function handleTalkKey(direction) {
  const now = Date.now();
  if (direction === 'down') {
    if (talkKey.pressed) return;
    if (talkKey.count && now - talkKey.lastUp > TALK_TAP_GAP_MS) talkKey.count = 0;
    talkKey.pressed = true;
    talkKey.pressAt = now;
    if (talkKey.active) return;
    if (talkKey.count === 1) {
      clearTalkHoldTimer();
      talkKey.timer = setTimeout(() => {
        talkKey.timer = null;
        if (!talkKey.pressed || talkKey.active || talkKey.count !== 1 || Date.now() - talkKey.pressAt <= TALK_TAP_MAX_MS) return;
        startTalkKeyCapture();
      }, TALK_TAP_MAX_MS + 15);
    }
    return;
  }
  if (direction !== 'up' || !talkKey.pressed) return;
  talkKey.pressed = false;
  clearTalkHoldTimer();
  if (talkKey.active) {
    talkKey.active = false;
    endTalkKeyCapture();
    return;
  }
  if (now - talkKey.pressAt > TALK_TAP_MAX_MS) { talkKey.count = 0; return; }
  talkKey.count += 1;
  talkKey.lastUp = now;
  if (talkKey.count >= 2) talkKey.count = 0;
}
const voiceHotkey = createVoiceHotkey({
  onChange: handleTalkKey,
  onStatus: status => voiceLog('hotkey', { status }),
});
function handleRendererVoice(message) {
  if (!message || typeof message !== 'object' || !Number.isInteger(message.captureId) || message.captureId !== localVoice.captureId) return;
  const captureId = message.captureId;
  if (message.type === 'started') {
    if (localVoice.phase === 'starting') {
      localVoice.phase = 'listening'; localVoice.startedAt = Date.now();
      voiceLog('listening', { captureId, sampleRate: Number(message.sampleRate) || 0 });
    }
    return;
  }
  if (message.type === 'error') {
    const detail = String(message.message ?? '无法打开麦克风').slice(0, 120);
    voiceLog('capture-error', { captureId, error: detail });
    if (localVoice.phase === 'starting' || localVoice.phase === 'listening') voiceFail(`打不开麦克风：${detail}`, 'capture-error', captureId);
    return;
  }
  if (message.type === 'audio') {
    if (localVoice.phase !== 'listening') return;
    let chunk;
    try {
      if (message.pcm instanceof ArrayBuffer) chunk = Buffer.from(message.pcm);
      else if (ArrayBuffer.isView(message.pcm)) chunk = Buffer.from(message.pcm.buffer, message.pcm.byteOffset, message.pcm.byteLength);
      else return;
    } catch { return; }
    chunk = chunk.subarray(0, chunk.length - (chunk.length % 2));
    if (!chunk.length) return;
    const samples = chunk.length / 2;
    if (localVoice.pcmSamples + samples > VOICE_MAX_SAMPLES + 1600) {
      voiceLog('capture-overflow', { captureId });
      stopLocalVoice('max-duration');
      return;
    }
    localVoice.pcmParts.push(chunk); localVoice.pcmSamples += samples;
    return;
  }
  if (message.type === 'stopped') finalizeLocalVoice(captureId, 'renderer-stopped');
}
// Local only: the DSH page reports what the partner is typing or dictating,
// so the desktop pet can mirror it above its head. A cancel click only bumps
// a number; the voice client decides whether it has a take to discard.
function startInputDisplayServer() {
  if (inputServer) return;
  inputServer = http.createServer((req, res) => {
    const headers = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'content-type',
      'Cache-Control': 'no-store',
    };
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    if (req.method === 'OPTIONS') { res.writeHead(204, headers); res.end(); return; }
    if (req.method === 'GET' && url.pathname === '/input-cancel-seq') {
      res.writeHead(200, { ...headers, 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ seq: inputCancelSeq }));
      return;
    }
    // Local voice capture owns the microphone until recognition is submitted.
    // The DSH autospeaker polls this so its own playback cannot enter the mic.
    if (req.method === 'GET' && url.pathname === '/voice-mute') {
      res.writeHead(200, { ...headers, 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ muted: localVoice.phase !== 'idle' }));
      return;
    }
    if (req.method === 'GET' && url.pathname === '/chat-pin') {
      res.writeHead(200, { ...headers, 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ sessionId: readChatPin() || null }));
      return;
    }
    if (req.method === 'GET' && url.pathname === '/chat-alive') {
      const sessionId = (url.searchParams.get('sessionId') || '').trim();
      if (!isValidChatSessionId(sessionId)) {
        res.writeHead(400, { ...headers, 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: 'invalid-session-id' }));
        return;
      }
      void probeChatSession(sessionId).then(alive => {
        res.writeHead(200, { ...headers, 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ sessionId, supported: alive !== null, alive: alive === true }));
      });
      return;
    }
    if (req.method === 'POST' && url.pathname === '/chat-pin') {
      let bodyRaw = '';
      req.on('data', chunk => { if (bodyRaw.length < 2048) bodyRaw += chunk; });
      req.on('end', () => {
        let body = null;
        try { body = JSON.parse(bodyRaw); } catch { body = null; }
        const sessionId = typeof body?.sessionId === 'string' ? body.sessionId.trim() : '';
        if (!isValidChatSessionId(sessionId)) {
          res.writeHead(400, { ...headers, 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, error: 'invalid-session-id' }));
          return;
        }
        try {
          writeChatPin(sessionId);
          voiceLog('chat-pin', { sessionId });
          res.writeHead(200, { ...headers, 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: true, sessionId }));
        } catch (error) {
          voiceLog('chat-pin-write-failed', { error: String(error?.message ?? error).slice(0, 160) });
          res.writeHead(500, { ...headers, 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, error: 'write-failed' }));
        }
      });
      return;
    }
    if (req.method === 'GET' && url.pathname === '/voice-command') {
      voicePollCount++;
      res.writeHead(200, { ...headers, 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ seq: voiceCommandSeq, action: null, polls: voicePollCount, ack: null }));
      return;
    }
    if (req.method === 'POST' && url.pathname === '/current-session') {
      let bodyRaw = '';
      req.on('data', chunk => { if (bodyRaw.length < 2048) bodyRaw += chunk; });
      req.on('end', () => {
        let body = null;
        try { body = JSON.parse(bodyRaw); } catch { body = null; }
        const sessionId = typeof body?.sessionId === 'string' ? body.sessionId.trim() : '';
        if (!sessionId || sessionId.length > 512 || !/^[A-Za-z0-9:_.-]+$/.test(sessionId)) {
          res.writeHead(400, headers); res.end(); return;
        }
        if (sessionId !== currentUiSession.id) voiceLog('ui-session', { sessionId });
        currentUiSession = { id: sessionId, at: Date.now() };
        res.writeHead(204, headers);
        res.end();
      });
      return;
    }
    if (req.method === 'POST' && url.pathname === '/voice-command-ack') {
      let ackRaw = '';
      req.on('data', chunk => { if (ackRaw.length < 2048) ackRaw += chunk; });
      req.on('end', () => {
        let ackBody;
        try { ackBody = JSON.parse(ackRaw); } catch { ackBody = null; }
        if (ackBody && typeof ackBody.event === 'string') {
          voiceAck = { seq: Number(ackBody.seq) || 0, event: ackBody.event.slice(0, 32), detail: String(ackBody.detail ?? '').slice(0, 240), at: Date.now() };
        }
        res.writeHead(204, headers);
        res.end();
      });
      return;
    }
    if (req.method === 'POST' && url.pathname === '/voice-command') {
      req.resume();
      res.writeHead(410, { ...headers, 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Voice input now runs locally in the desktop pet' }));
      return;
    }
    if (req.method !== 'POST' || url.pathname !== '/input-display') { res.writeHead(404, headers); res.end(); return; }
    let raw = '', tooLarge = false;
    req.on('data', chunk => {
      if (tooLarge) return;
      raw += chunk;
      if (raw.length > 16384) tooLarge = true;
    });
    req.on('end', () => {
      if (tooLarge) { res.writeHead(413, headers); res.end(); return; }
      res.writeHead(204, headers);
      res.end();
      let body;
      try { body = JSON.parse(raw); } catch { return; }
      const message = inputDisplayMessage(body);
      if (!message) return;
      if (localVoice.phase !== 'idle') return;
      inputDisplayState = { phase: message.phase, text: message.text, at: Date.now() };
      forward(message);
    });
  });
  inputServer.on('error', error => console.error('Input display bridge:', error.message));
  inputServer.listen(17897, '127.0.0.1');
}
function hit(active) {
  if (!win || win.isDestroyed()) return;
  if (active !== interactive) {
    interactive = active;
    win.setIgnoreMouseEvents(!active, { forward: true });
  }
  forward({ type: 'hit-state', active, focused: win.isFocused(), visible: win.isVisible() });
}
function show() {
  desiredVisible = true;
  win?.showInactive();
  // Some Windows shells ignore showInactive() on a transparent, frameless
  // window created with show:false. Fall back to an explicit show() so the
  // pet cannot start as a healthy-but-invisible process.
  if (win && !win.isDestroyed() && !win.isVisible()) win.show();
  visibility();
}
function hide() { desiredVisible = false; win?.hide(); visibility(); }
function act(action) { process.send?.({ type: 'action', action }); }
function syncTray() {
  if (!tray || tray.isDestroyed()) return;
  const locale = trayLocale(options, presentation, app.getPreferredSystemLanguages());
  const state = trayState(lastFrame?.snapshot, presentation, { ...options, locale }, win?.isVisible());
  const copy = petCopy(locale);
  if (app.getName() !== copy.defaultName) app.setName(copy.defaultName);
  const displayList = screen.getAllDisplays();
  const key = JSON.stringify([state, displays?.state?.displayId, displayList.map(d => [d.id, d.label]), mouseGuard]);
  if (key === lastTrayKey) return;
  lastTrayKey = key;
  tray.setToolTip(state.tooltip);
  if (process.platform === 'darwin') tray.setTitle(state.title);
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: `${state.name} · ${state.stateLabel}`, enabled: false },
    { label: state.sessionLabel, enabled: false },
    { label: copy.trayOpen, enabled: !!state.sessionId, click: () => act({ type: 'open-session', sessionId: state.sessionId }) },
    { label: copy.traySwitch, enabled: !!state.sessions.length, submenu: state.sessions.slice(0, 20).map(session => ({ type: 'radio', label: `${session.label} · ${session.id.replace(/^session[-_:]/, '').slice(-8)}${session.unread ? copy.trayUnread(session.unread) : ''}${['waiting', 'error'].includes(session.mood) ? copy.trayNeeds : ''}`, checked: session.selected, click: () => act({ type: 'select', sessionId: session.id }) })) },
    { label: copy.trayPending(state.activity.unread, state.activity.waiting + state.activity.errors), click: () => { show(); forward({ type: 'ui-control', command: 'sessions' }); } },
    { type: 'separator' },
    { label: copy.trayChat, click: () => { show(); forward({ type: 'ui-control', command: 'chat' }); } },
    { label: copy.trayCharacters, click: () => { show(); forward({ type: 'characters' }); } },
    { label: copy.trayDisplay, submenu: displayList.map(d => ({ type: 'radio', label: `${d.label || copy.display} · ${d.id}`, checked: d.id === displays?.state?.displayId, click: () => displays.refresh({ displayId: d.id }) })) },
    { label: copy.trayRoam, type: 'checkbox', checked: state.roam, click: item => act({ type: 'preference', field: 'roam', value: item.checked }) },
    { label: copy.trayMouseGuard, type: 'checkbox', checked: mouseGuard, click: item => setMouseGuard(item.checked) },
    { label: copy.traySleep, type: 'checkbox', checked: state.sleeping, enabled: !state.active, click: () => forward({ type: 'ui-control', command: 'sleep' }) },
    { label: copy.trayNotices, type: 'checkbox', checked: state.notifications, click: item => act({ type: 'preference', field: 'notifications', value: item.checked }) },
    { label: copy.traySound, type: 'checkbox', checked: state.sound, click: () => forward({ type: 'ui-control', command: 'sound' }) },
    { type: 'separator' },
    { label: state.visible ? copy.hide : copy.trayShow, click: () => state.visible ? hide() : show() },
    { label: copy.trayQuit, click: () => { userClosed = true; app.quit(); } },
  ]));
  process.send?.({ type: 'tray-state', state });
  const iconKey = `${state.characterId}:${state.scheme}:${state.iconReady}:${state.icon}`;
  if (iconKey !== lastIconKey) { lastIconKey = iconKey; void syncIcon(state, iconKey); }
}
async function syncIcon(state, key) {
  try {
    const appearance = `${state.characterId}:${state.scheme}:${state.iconReady}`;
    let icon = iconAppearance === appearance ? iconBase : undefined;
    if (!icon) {
      const view = await characters.load(state.characterId);
      const thumb = view.presets.find(preset => preset.id === state.scheme)?.thumb ?? view.thumb;
      icon = nativeImage.createFromPath(join(__dirname, 'icon.png')).toDataURL();
      if (thumb && /\.(png|webp|jpe?g|svg)$/i.test(thumb)) {
        const response = await fetch(new URL(view.base + thumb, win.webContents.getURL()));
        const bytes = Buffer.from(await response.arrayBuffer());
        if (response.ok && bytes.length < 2 * 1024 * 1024) {
          if (/\.svg$/i.test(thumb)) icon = `data:image/svg+xml;base64,${bytes.toString('base64')}`;
          else { const image = nativeImage.createFromBuffer(bytes); if (!image.isEmpty()) icon = image.toDataURL(); }
        }
      }
      iconBase = icon; iconAppearance = appearance;
    }
    const template = process.platform === 'darwin';
    const url = await win.webContents.executeJavaScript(`import('./tray-icon.js').then(m => m.trayIcon(${JSON.stringify(icon)}, ${JSON.stringify({ icon: state.icon })}, ${template}))`);
    const rendered = nativeImage.createFromDataURL(url).resize({ height: template ? 20 : 24 }); rendered.setTemplateImage(template);
    if (tray && !tray.isDestroyed() && lastIconKey === key) {
      tray.setImage(rendered);
      process.send?.({ type: 'tray-icon', icon: state.icon, template: rendered.isTemplateImage(), title: state.title });
    }
  } catch { /* Keep the packaged icon when a pack thumbnail cannot be rendered. */ }
}
process.on('message', message => {
  if (!message || typeof message !== 'object') return;
  if (message.type === 'quit') { app.quit(); return; }
  if (message.type === 'init') { options = message.options; configureDiagnostics(); lastFrame = message; forward(message); syncTray(); }
  if (message.type === 'configure') { options = message.options; configureDiagnostics(); if (lastFrame) lastFrame.options = options; forward(message); syncTray(); }
  if (message.type === 'control') {
    if (message.command === 'hide') hide();
    if (message.command === 'show' || message.command === 'characters') show();
    if (message.command === 'characters') forward({ type: 'characters' });
    // Fixed public Desktop protocol; no renderer-supplied URL or private shell IPC.
    if (message.command === 'focus-harness' && process.env.DSH_PET_TEST_NO_SANDBOX !== '1') void shell.openExternal('dsh://open').catch(() => {});
  }
  if (message.type === 'snapshot') {
    lastFrame = { type: 'init', baseline: true, options, snapshot: { ...message.snapshot, results: message.snapshot.results ?? lastFrame?.snapshot?.results ?? [] } };
    forward(message); syncTray();
    healChatPin();
  }
  if (message.type === 'chat-probe-result') {
    const entry = typeof message.requestId === 'string' ? chatProbes.get(message.requestId) : null;
    if (entry) entry.finish(typeof message.ok === 'boolean' ? message.ok : null);
  }
  if (message.type === 'chat-result') {
    if (localVoice.pendingRequestId && message.requestId === localVoice.pendingRequestId) {
      voiceLog('chat-result', { requestId: message.requestId, status: message.status, code: message.code ?? null });
      let retried = false;
      if (message.status === 'failed' && localVoice.phase === 'idle') {
        if (message.code === 'session/not-found') {
          voiceLog('chat-session-gone', { requestId: message.requestId, source: 'submit-result' });
          const failedId = typeof message.sessionId === 'string' ? message.sessionId : readChatPin();
          const fallback = resolveChatTarget(failedId);
          const text = localVoice.pendingText;
          const retry = text && fallback && adoptChatTarget(fallback, 'stale-pin-submit-result', failedId)
            ? voiceChatRequest?.({ type: 'chat', sessionId: fallback.id, requestId: `voice-${Date.now()}-${randomBytes(4).toString('hex')}`, text, clientTimeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Shanghai' })
            : null;
          if (retry) {
            localVoice.pendingRequestId = retry.requestId;
            localVoice.pendingText = text;
            act(retry);
            voiceShow('sent', text);
            voiceLog('submitted', { target: fallback.id, retried: true, chars: text.length, requestId: retry.requestId });
            retried = true;
          } else {
            clearChatPin();
            voiceShow('sent', '聊天会话已更新，但没找到新的聊天，这条语音没有发送，请再说一次');
          }
        } else {
          voiceShow('sent', '语音发送失败，请再说一次');
        }
      }
      if (!retried) {
        localVoice.pendingRequestId = '';
        localVoice.pendingText = '';
      }
    }
    forward(message);
  }
  if (message.type === 'notification-state' || message.type === 'notification-snooze-result') forward(message);
  if (message.type === 'notice') {
    if (message.generation !== undefined && (message.generation !== generation || message.visibilityRevision !== visibilityRevision || !win?.isVisible() || suspended)) return;
    forward(message);
  }
  if (message.type === 'perform') {
    if (typeof message.word !== 'string' || !/^[a-z0-9][a-z0-9-]{0,31}$/.test(message.word)) return;
    if (message.generation !== generation || message.visibilityRevision !== visibilityRevision || !win || win.isDestroyed() || !win.isVisible() || suspended) return;
    forward(message);
  }
  if (message.type === 'walk') {
    if (message.direction !== -1 && message.direction !== 1) return;
    if (!Number.isInteger(message.steps) || message.steps < 1 || message.steps > 10) return;
    if (message.generation !== generation || message.visibilityRevision !== visibilityRevision || !win || win.isDestroyed() || !win.isVisible() || suspended) return;
    forward({ type: 'walk', direction: message.direction, steps: message.steps });
  }
  if (message.type === 'figure') {
    if (typeof message.id !== 'string' || !/^[a-z0-9][a-z0-9-]{0,40}$/.test(message.id)) return;
    if (message.scheme !== undefined && (typeof message.scheme !== 'string' || !/^[a-z0-9][a-z0-9-]{0,40}$/.test(message.scheme))) return;
    if (message.generation !== generation || message.visibilityRevision !== visibilityRevision || !win || win.isDestroyed() || !win.isVisible() || suspended) return;
    forward({ type: 'figure', id: message.id, ...(message.scheme ? { scheme: message.scheme } : {}) });
  }
  if (message.type === 'input-display') forward(message);
  if (message.type === 'pet-dialogue') forward(message);
});
process.on('disconnect', () => app.quit());
process.on('SIGTERM', () => app.quit());

app.whenReady().then(async () => {
  const suspendState = key => { if (options?.diagnostics === true) lifecycle[key] = Math.min(Number.MAX_SAFE_INTEGER, lifecycle[key] + 1); suspended = screenLocked || systemAsleep || !lockStateKnown; visibility(); };
  powerMonitor.on('suspend', () => { systemAsleep = true; suspendState('suspends'); });
  powerMonitor.on('resume', () => { systemAsleep = false; suspendState('resumes'); });
  powerMonitor.on('lock-screen', () => { screenLocked = true; lockStateKnown = true; suspendState('locks'); });
  powerMonitor.on('unlock-screen', () => { screenLocked = false; lockStateKnown = true; suspendState('unlocks'); });
  const initialState = initialLockState({ monitor: powerMonitor });
  lockStateKnown = initialState !== 'unknown';
  screenLocked ||= initialState === 'locked';
  suspended = screenLocked || systemAsleep || !lockStateKnown;
  mouseGuard = readMouseGuard();
  const { chatRequest } = await import('../web/chat-contract.js');
  voiceChatRequest = chatRequest;
  // Portable web root: default to the web files shipped in this package, but allow a
  // per-machine override (settings in userData) for personal artwork, model packs and
  // custom front-end assets that are not redistributed with the npm package.
  let webRoot = join(__dirname, '../web');
  try {
    const petPaths = JSON.parse(readFileSync(join(app.getPath('userData'), 'pet-paths.json'), 'utf8'));
    const customWeb = typeof petPaths.webRoot === 'string' ? petPaths.webRoot.trim() : '';
    if (customWeb && require('node:fs').existsSync(join(customWeb, 'index.html'))) webRoot = customWeb;
    if (typeof petPaths.asrQwenDir === 'string' && petPaths.asrQwenDir.trim() && !process.env.DSH_PET_ASR_QWEN_DIR) {
      process.env.DSH_PET_ASR_QWEN_DIR = petPaths.asrQwenDir.trim();
    }
    if (typeof petPaths.asrSherpaDir === 'string' && petPaths.asrSherpaDir.trim() && !process.env.DSH_PET_ASR_SHERPA_DIR) {
      process.env.DSH_PET_ASR_SHERPA_DIR = petPaths.asrSherpaDir.trim();
    }
    if (typeof petPaths.asrModelDir === 'string' && petPaths.asrModelDir.trim() && !process.env.DSH_PET_ASR_MODEL_DIR) {
      process.env.DSH_PET_ASR_MODEL_DIR = petPaths.asrModelDir.trim();
    }
    if (typeof petPaths.yu01CacheDir === 'string' && petPaths.yu01CacheDir.trim() && !process.env.DSH_PET_YU01_CACHE_DIR) {
      process.env.DSH_PET_YU01_CACHE_DIR = petPaths.yu01CacheDir.trim();
    }
  } catch {}
  characters = new CharacterStore(join(app.getPath('userData'), 'figures-v2'), join(webRoot, 'upstream/whale'));
  const prefix = `/${randomBytes(24).toString('hex')}/`;
  companions = new CompanionStore(join(app.getPath('userData'), 'companionship-v1'));
  const manifest = JSON.parse(readFileSync(join(__dirname, '../package.json'), 'utf8'));
  const build = JSON.parse(readFileSync(join(__dirname, '../dist/build-info.json'), 'utf8'));
  diagnostics = new Diagnostics({ registry: process.env.DSH_PET_TEST_DIAGNOSTICS_DIR ?? join(homedir(), '.dsh-coopanion', 'diagnostics'),
    profile: app.getPath('userData'), version: manifest.version, build,
    read: async () => ({ runtime: { generation, visible: !!win && !win.isDestroyed() && win.isVisible(), suspended, screenLocked, systemAsleep, lockStateKnown, lifecycle: { ...lifecycle } },
      store: companions.inspect(), renderer: await readRendererDiagnostics() }),
  });
  configureDiagnostics();
  process.once('exit', () => { companions.release(); diagnostics.release(); });
  assetServer = createPetServer({ webRoot, store: characters, prefix });
  assetServer.listen(0, '127.0.0.1'); await once(assetServer, 'listening');
  let characterOperation = Promise.resolve();
  const characterCall = (channel, operation) => ipcMain.handle(channel, (event, value) => {
    if (event.sender !== win?.webContents || event.senderFrame !== win.webContents.mainFrame) return { ok: false, error: '无效的角色请求' };
    const result = characterOperation.then(async () => {
      try { return { ok: true, value: await operation(value) }; }
      catch (error) { return { ok: false, error: String(error.message ?? error).slice(0, 400) }; }
    });
    characterOperation = result.then(() => undefined);
    return result;
  });
  const characterId = value => { if (typeof value !== 'string') throw new Error('无效的角色 id'); return value; };
  characterCall('pet:companionship', async value => {
    const request = companionRequest.parse(value);
    if (request.type === 'remove') throw new Error('Unsupported companionship request');
    await characters.load(request.characterId);
    return companions.request(request);
  });
  characterCall('pet:characters:list', () => characters.list());
  characterCall('pet:characters:load', value => characters.load(characterId(value)));
  characterCall('pet:characters:select', value => {
    if (!value || typeof value.scheme !== 'string') throw new Error('无效的角色配色');
    return characters.select(characterId(value.id), value.scheme);
  });
  characterCall('pet:characters:remove', async value => {
    const id = characterId(value); if (id === 'whale') throw new Error('内置角色不能删除');
    await characters.load(id);
    const state = await companions.request({ type: 'read', characterId: id });
    await companions.request({ type: 'remove', characterId: id, revision: state.revision, requestId: `remove-${id}-${Date.now()}` });
    return characters.remove(id);
  });
  characterCall('pet:characters:import', value => {
    if (!(value instanceof ArrayBuffer)) throw new Error('请选择 API 2 ZIP 角色包');
    return characters.import(new Uint8Array(value));
  });
  // DSH adaptation: remember the pet's local interaction habits across launches.
  const habitsFile = join(app.getPath('userData'), 'habits.json');
  characterCall('pet:habits:load', () => {
    try { return JSON.parse(readFileSync(habitsFile, 'utf8')); } catch { return null; }
  });
  characterCall('pet:habits:save', value => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('无效的桌宠习惯设置');
    const clean = {
      schema: Number.isFinite(Number(value.schema)) ? Number(value.schema) : 2,
      wakeOn: String(value.wakeOn ?? '').slice(0, 16),
      wakeKinds: Array.isArray(value.wakeKinds) ? value.wakeKinds.filter(item => typeof item === 'string').slice(0, 8) : [],
      idle: String(value.idle ?? '').slice(0, 16),
      quick: Array.isArray(value.quick) ? value.quick.filter(item => typeof item === 'string').slice(0, 12) : [],
      roamMode: ['off', 'calm', 'free'].includes(value.roamMode) ? value.roamMode : 'free',
    };
    writeFileSync(habitsFile, JSON.stringify(clean), 'utf8');
    return true;
  });
  // DSH adaptation: spoken replies come from the existing local TTS bridge.
  // Keep the HTTP call in the main process; the sandboxed pet page only sees bytes.
  const ttsUrl = process.env.DSH_PET_TTS_URL || 'http://127.0.0.1:19390/tts';
  // 触摸台词优先播放预生成的 yu01 音色（GPT-SoVITS+RVC），没有缓存才退回旧桥。
  const yu01CacheDir = process.env.DSH_PET_YU01_CACHE_DIR || join(app.getPath('userData'), 'touch-yu01');
  let yu01Index = null;
  const yu01Audio = (text) => {
    try {
      if (!yu01Index) { try { yu01Index = JSON.parse(readFileSync(join(yu01CacheDir, 'index.json'), 'utf8')); } catch { yu01Index = {}; } }
      const file = yu01Index[text];
      if (!file || !/^[0-9a-f]{16}\.wav$/.test(file)) return null;
      const audio = readFileSync(join(yu01CacheDir, file));
      return audio.length > 1000 ? audio : null;
    } catch { return null; }
  };
  ipcMain.handle('pet:tts', async (event, value) => {
    if (event.sender !== win?.webContents || event.senderFrame !== win.webContents.mainFrame) return { ok: false, error: '无效的语音请求' };
    const text = typeof value?.text === 'string' ? value.text.trim().slice(0, 1200) : '';
    if (!text) return { ok: false, error: '没有可朗读的文字' };
    const cached = yu01Audio(text);
    if (cached) return { ok: true, value: { audio: cached.toString('base64'), mime: 'audio/wav', engine: 'yu01' } };
    try {
      const speed = Number.isFinite(value?.speed) ? Math.min(1.5, Math.max(.6, value.speed)) : 1;
      const response = await fetch(ttsUrl, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ input: text, speed }), signal: AbortSignal.timeout(90000) });
      if (!response.ok) throw new Error(`TTS ${response.status}: ${(await response.text()).slice(0, 120)}`);
      const audio = Buffer.from(await response.arrayBuffer());
      if (!audio.length || audio.length > 16 * 1024 * 1024) throw new Error('语音长度异常');
      return { ok: true, value: { audio: audio.toString('base64'), mime: response.headers.get('content-type') || 'audio/wav', engine: response.headers.get('x-engine') || '' } };
    } catch (error) {
      return { ok: false, error: String(error?.message ?? error).slice(0, 200) };
    }
  });
  win = new BrowserWindow({ ...screen.getPrimaryDisplay().workArea, transparent: true, frame: false, resizable: false, skipTaskbar: true, hasShadow: false, show: false, alwaysOnTop: true, backgroundColor: '#00000000', webPreferences: { additionalArguments: displayTest ? ['--dsh-pet-display-test'] : [], preload: join(__dirname, 'preload.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false } });
  disposeAlwaysOnTop = installAlwaysOnTop(win, { isSuspended: () => suspended });
  win.on('show', visibility); win.on('hide', visibility);
  win.webContents.on('render-process-gone', () => app.exit(1));
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  if (process.platform === 'darwin') app.dock?.hide();
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', event => event.preventDefault());
  // Local dictation needs microphone capture in this pet window only. Never
  // grant camera, other origins or other web contents.
  const mediaPermissionAllowed = (contents, permission, details) => contents === win?.webContents && permission === 'media' && !(Array.isArray(details?.mediaTypes) && details.mediaTypes.includes('video'));
  win.webContents.session.setPermissionRequestHandler((contents, permission, callback, details) => callback(mediaPermissionAllowed(contents, permission, details)));
  win.webContents.session.setPermissionCheckHandler((contents, permission, _origin, details) => mediaPermissionAllowed(contents, permission, details));
  displays = createDisplayController({ screen, win, send: forward, changed: syncTray });
  displays.refresh();
  if (displayTest) require('./test-display-probe.cjs').installDisplayProbe({ ipcMain, screen, win, displays });
  for (const event of ['resize', 'resized', 'move']) win.on(event, () => setImmediate(() => { if (!win.isDestroyed()) displays.refresh(); }));
  win.webContents.on('did-finish-load', () => {
    if (lastFrame) forward(lastFrame);
    forward({ type: 'mouse-guard', enabled: mouseGuard });
    if (inputDisplayState.phase !== 'idle' && Date.now() - inputDisplayState.at < 12000) forward({ type: 'input-display', phase: inputDisplayState.phase, text: inputDisplayState.text });
    displays.publish();
  });
  ipcMain.on('pet:geometry-request', event => {
    if (event.sender === win.webContents && event.senderFrame === win.webContents.mainFrame) {
      displays.publish();
      if (lastFrame) event.sender.send('pet:update', lastFrame);
    }
  });
  ipcMain.on('pet:frame-request', event => {
    if (event.sender === win.webContents && event.senderFrame === win.webContents.mainFrame && lastFrame) {
      event.sender.send('pet:update', lastFrame);
    }
  });
  ipcMain.on('pet:diagnostics-response', (event, message) => {
    if (event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame || options?.diagnostics !== true || !diagnosticRead || message?.requestId !== diagnosticRead.requestId) return;
    const value = diagnosticRenderer.safeParse(message.value);
    clearTimeout(diagnosticRead.timer); diagnosticRead.resolve(value.success ? value.data : null); diagnosticRead = undefined;
  });
  ipcMain.on('pet:hit', (event, active) => { if (event.sender === win.webContents && event.senderFrame === win.webContents.mainFrame && typeof active === 'boolean') hit(active); });
  ipcMain.handle('pet:mouse-guard', (event, value) => {
    if (event.sender !== win?.webContents || event.senderFrame !== win.webContents.mainFrame) return { ok: false, error: '无效的请求' };
    if (typeof value === 'boolean') setMouseGuard(value);
    return { ok: true, value: mouseGuard };
  });
  ipcMain.on('pet:action', (event, action) => {
    if (event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame || !action || typeof action !== 'object') return;
    if (action.type === 'input-cancel') { inputCancelSeq += 1; cancelLocalVoice('input-cancel'); return; }
    if (action.type === 'voice-command') {
      if (['start', 'stop', 'toggle', 'cancel'].includes(action.action)) {
        voiceCommand(action.action);
      }
      return;
    }
    if (action.type === 'pet-dialogue-answer' || action.type === 'pet-dialogue-cancel') {
      if (typeof action.id === 'string' && action.id.length <= 80) process.send?.({ type: 'action', action });
      return;
    }
    if (action.type === 'hide') { hide(); return; }
    if (action.type === 'move-display') { displays.moveToCursor(); return; }
    if (action.type === 'presentation') {
      if (typeof action.characterId !== 'string' || !/^[a-z0-9-]{1,32}$/.test(action.characterId) || typeof action.scheme !== 'string' || action.scheme.length > 200 || typeof action.name !== 'string' || action.name.length > 200 || typeof action.sleeping !== 'boolean' || typeof action.sound !== 'boolean') return;
      presentation = { characterId: action.characterId, scheme: action.scheme, name: action.name, locale: typeof action.locale === 'string' ? petLanguage(action.locale) : undefined, sleeping: action.sleeping, sound: action.sound, ready: action.ready === true }; syncTray(); return;
    }
    if (action.type === 'notification-snooze') { if (typeof action.interactionId === 'string' && action.interactionId.length <= 2048 && Number.isSafeInteger(action.generation)) act(action); return; }
    if (action.type === 'chat') { const request = chatRequest(action); if (request) act(request); return; }
    if (action.type !== 'select' && action.type !== 'open-session' && action.type !== 'preference' && action.type !== 'read') return;
    process.send?.({ type: 'action', action });
  });
  ipcMain.on('pet:voice', (event, message) => {
    if (event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame) return;
    handleRendererVoice(message);
  });
  hit(false);
  await win.loadURL(`http://127.0.0.1:${assetServer.address().port}${prefix}`);
  if (desiredVisible) {
    show();
    voiceLog('window-ready', { visible: win.isVisible(), desiredVisible });
    for (const delay of [250, 1500, 4000]) {
      const retry = setTimeout(() => {
        if (desiredVisible && win && !win.isDestroyed() && !win.isVisible()) {
          voiceLog('visibility-retry', { delay });
          win.showInactive();
          if (!win.isVisible()) win.show();
          visibility();
        }
      }, delay);
      retry.unref?.();
    }
  } else visibility();
  // Restore input when a click-through window misses movement, without repeatedly
  // overriding the renderer's newer pointer event with a stationary OS cursor.
  let lastCursor, keyboardSentAt = -Infinity;
  const pollCursor = () => {
    keyboardActivity.configure(!!options?.companionship && options.companionship !== 'off' && !!win && !win.isDestroyed() && win.isVisible() && !suspended);
    if (performance.now() - keyboardSentAt >= 500) { keyboardSentAt = performance.now(); forward({ type: 'keyboard-activity', ...keyboardActivity.inspect() }); }
    if (!win || win.isDestroyed() || !win.isVisible()) return;
    const next = displays.cursor();
    if (!next || (next.x === lastCursor?.x && next.y === lastCursor?.y && next.revision === lastCursor?.revision)) return;
    lastCursor = next; forward(next);
  };
  pollCursor(); poll = setInterval(pollCursor, 100);
  const icon = nativeImage.createFromPath(join(__dirname, 'icon.png')).resize({ height: 24 });
  tray = new Tray(icon); syncTray();
  tray.on('click', show);
  const displayEvents = ['display-added', 'display-removed', 'display-metrics-changed'];
  const displayChanged = () => { if (!win.isDestroyed()) { displays.refresh(); lastTrayKey = undefined; syncTray(); } };
  for (const event of displayEvents) screen.on(event, displayChanged);
  win.once('closed', () => { for (const event of displayEvents) screen.off(event, displayChanged); });
  startInputDisplayServer();
  voiceHotkey.start();
  process.send?.({ type: 'ready' });
}).catch(error => {
  console.error(error);
  const failure = { type: 'startup-error', error: String(error?.message ?? error).slice(0, 600), recoverable: ['EADDRINUSE', 'EAGAIN', 'ENOMEM'].includes(error?.code) };
  if (process.connected) process.send(failure, () => app.exit(1)); else app.exit(1);
});

app.on('before-quit', () => { if (userClosed) process.send?.({ type: 'closed' }); disposeAlwaysOnTop?.(); clearInterval(poll); clearVoiceTimers(); clearTalkHoldTimer(); voiceHotkey.stop(); keyboardActivity.configure(false); if (diagnosticRead) { clearTimeout(diagnosticRead.timer); diagnosticRead.resolve(null); diagnosticRead = undefined; } diagnostics?.release(); void diagnostics?.close(); inputServer?.close(); inputServer = undefined; assetServer?.close(); tray?.destroy(); });
app.on('window-all-closed', () => { userClosed = true; app.quit(); });
