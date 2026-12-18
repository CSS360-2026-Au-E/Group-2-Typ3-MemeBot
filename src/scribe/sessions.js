import fs from "fs";
import path from "path";

// Recording sessions are kept in memory, one per server (guild).
const sessions = new Map();

export function startSession(guildId) {
  sessions.set(guildId, { startedAt: Date.now(), lines: [] });
}

export function getSession(guildId) {
  return sessions.get(guildId);
}

export function endSession(guildId) {
  sessions.delete(guildId);
  pendingClips.delete(guildId);
  stopping.delete(guildId);
}

export function addLine(guildId, speaker, text, saidAt = Date.now()) {
  const session = getSession(guildId);
  // A clip can finish transcribing just after the session ended.
  if (!session) return;

  // Seconds since the recording started.
  const time = Math.floor((saidAt - session.startedAt) / 1000);
  session.lines.push({ speaker, text, time });

  // Sort by start time. A short clip can come back from Whisper before a longer one that started earlier.
  session.lines.sort((a, b) => a.time - b.time);
}

// The most characters Discord allows in one message.
export const MAX_MESSAGE_LENGTH = 2000;

// Text from ChatGPT comes from what players said into the mic, so it must never
// ping @everyone, roles or users. Pass this as allowedMentions on those messages.
export const NO_PINGS = { parse: [] };

// Seconds to "hh:mm:ss". Example: 4350 -> "01:12:30"
export function formatTime(seconds) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  const secs = seconds % 60;
  return [hours, minutes, secs].map((n) => String(n).padStart(2, "0")).join(":");
}

// Example: "[00:01:05] Player: I open the door."
export function formatTranscript(lines) {
  return lines
    .map((line) => {
      // Lines saved before timestamps were added have no time.
      const time = line.time === undefined ? "" : `[${formatTime(line.time)}] `;
      return `${time}${line.speaker}: ${line.text}`;
    })
    .join("\n");
}

// A name for a saved session, like "Session 1 (Fri Nov 06 2026)".
// index is the session's place in the list from getSavedSessions, starting at 0.
export function sessionLabel(session, index) {
  return `Session ${index + 1} (${new Date(session.startedAt).toDateString()})`;
}

// Whole minutes that have passed since startedAt.
export function minutesSince(startedAt, now = Date.now()) {
  return Math.floor((now - startedAt) / 60000);
}

// Saving and loading live together here, so the folder and file names can't drift apart.
// Saved sessions are files named "<serverId>-<startedAt>.json" in the data folder.
const SAVE_FOLDER = "data";

function savedFilePrefix(guildId) {
  return `${guildId}-`;
}

// Saves a finished session so /ask and /recap can use it later. Returns the file path.
export function saveSession(guildId, session, folder = SAVE_FOLDER) {
  fs.mkdirSync(folder, { recursive: true });
  const filePath = path.join(folder, `${savedFilePrefix(guildId)}${session.startedAt}.json`);
  fs.writeFileSync(filePath, JSON.stringify(session));
  return filePath;
}

// Reads the sessions saved for this server, oldest first.
export function getSavedSessions(guildId, folder = SAVE_FOLDER) {
  if (!fs.existsSync(folder)) return [];

  return fs
    .readdirSync(folder)
    .filter((file) => file.startsWith(savedFilePrefix(guildId)))
    .map((file) => readSessionFile(path.join(folder, file)))
    .filter((session) => session !== null)
    .sort((a, b) => a.startedAt - b.startedAt);
}

// Every session on this server with a label like "Session 1 (Fri Nov 06 2026)", oldest first.
// number is the one shown by /sessions. The session being recorded has no number yet.
export function getLabeledSessions(guildId, folder = SAVE_FOLDER) {
  const saved = getSavedSessions(guildId, folder);
  const labeled = saved.map((session, index) => ({
    number: index + 1,
    label: sessionLabel(session, index),
    lines: session.lines,
  }));

  // After /end-recording the current session is saved too, so only add it if it isn't.
  const current = getSession(guildId);
  if (current && !saved.some((session) => session.startedAt === current.startedAt)) {
    labeled.push({ number: null, label: "Current session", lines: current.lines });
  }

  return labeled;
}

// Reads one save file. A damaged file (cut off mid-write, edited by hand, "null")
// is skipped instead of crashing /ask and /recap for every past session.
function readSessionFile(filePath) {
  try {
    const session = JSON.parse(fs.readFileSync(filePath, "utf8"));
    if (isValidSession(session)) return session;
  } catch {
    // Not valid JSON, handled below.
  }
  // Warn once per file, not on every /ask and /recap.
  if (!warnedFiles.has(filePath)) {
    warnedFiles.add(filePath);
    console.warn(`Skipping damaged session file: ${filePath}`);
  }
  return null;
}
const warnedFiles = new Set();

function isValidSession(session) {
  return (
    session !== null &&
    typeof session === "object" &&
    Number.isFinite(session.startedAt) &&
    Array.isArray(session.lines)
  );
}

// /end-recording waits for clips Whisper is still working on (#54).
// Kept apart from the session, so they're never written into the save file.
const pendingClips = new Map(); // guildId -> Set of clip promises
const stopping = new Set(); // servers where /end-recording is waiting

// The longest /end-recording waits, so a stuck clip can't hold it up forever.
export const CLIP_WAIT_LIMIT_MS = 60000;

// Remember a clip that's still being captured or transcribed.
export function trackClip(guildId, clip) {
  if (!pendingClips.has(guildId)) pendingClips.set(guildId, new Set());
  const clips = pendingClips.get(guildId);
  clips.add(clip);
  // Forget it once it's done, whether it worked or failed.
  clip.then(
    () => clips.delete(clip),
    () => clips.delete(clip)
  );
  return clip;
}

// True while /end-recording is waiting for the last clips.
export function isStopping(guildId) {
  return stopping.has(guildId);
}

// Stops new clips from starting, then waits for the ones already going,
// up to limitMs. Call endSession afterwards.
export async function finishPendingClips(guildId, limitMs = CLIP_WAIT_LIMIT_MS) {
  stopping.add(guildId);
  const clips = [...(pendingClips.get(guildId) ?? [])];
  if (clips.length === 0) return;

  let timer;
  const limit = new Promise((resolve) => {
    timer = setTimeout(resolve, limitMs);
  });
  await Promise.race([Promise.allSettled(clips), limit]);
  clearTimeout(timer);
}
