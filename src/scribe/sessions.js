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
}

export function addLine(guildId, speaker, text) {
  // A clip can finish transcribing just after the session ended.
  getSession(guildId)?.lines.push({ speaker, text });
}

// The most characters Discord allows in one message.
export const MAX_MESSAGE_LENGTH = 2000;

// Text from ChatGPT comes from what players said into the mic, so it must never
// ping @everyone, roles or users. Pass this as allowedMentions on those messages.
export const NO_PINGS = { parse: [] };

// Turns lines into text, like "Leo: I open the door."
export function formatTranscript(lines) {
  return lines.map((line) => `${line.speaker}: ${line.text}`).join("\n");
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