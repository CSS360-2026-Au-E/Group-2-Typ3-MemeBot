import { expect } from "chai";
import fs from "fs";
import os from "os";
import path from "path";
import {
  startSession,
  endSession,
  getSession,
  addLine,
  formatTime,
  formatTranscript,
  getSavedSessions,
  minutesSince,
  saveSession,
  sessionLabel,
} from "../src/scribe/sessions";
import { captureConsole } from "./helpers/captureConsole";

describe("sessions", () => {
  it("starts with an empty transcript", () => {
    startSession("guild-1");

    expect(getSession("guild-1").lines).to.deep.equal([]);
  });

  it("remembers when the session started", () => {
    const before = Date.now();
    startSession("guild-1");

    expect(getSession("guild-1").startedAt).to.be.at.least(before);
  });

  it("stores who said what", () => {
    startSession("guild-1");
    addLine("guild-1", "Leo", "I open the door.");

    expect(getSession("guild-1").lines).to.deep.equal([
      { speaker: "Leo", text: "I open the door.", time: 0 },
    ]);
  });

  it("stores how many seconds into the session a line was said", () => {
    startSession("guild-1");
    const startedAt = getSession("guild-1").startedAt;
    addLine("guild-1", "Player", "I open the door.", startedAt + 65_000);

    expect(getSession("guild-1").lines[0].time).to.equal(65);
  });

  it("keeps lines in the order they were said, not the order they arrived", () => {
    startSession("guild-1");
    const startedAt = getSession("guild-1").startedAt;
    addLine("guild-1", "DM", "A long speech that started first.", startedAt + 1000);
    addLine("guild-1", "Player", "A short reply that finished first.", startedAt + 9000);
    addLine("guild-1", "Player", "A question asked in the middle.", startedAt + 4000);

    expect(getSession("guild-1").lines.map((line) => line.time)).to.deep.equal([1, 4, 9]);
  });

  it("forgets the session when it ends", () => {
    startSession("guild-1");
    endSession("guild-1");

    expect(getSession("guild-1")).to.equal(undefined);
  });

  it("ignores a line that arrives after the session ended", () => {
    startSession("guild-1");
    endSession("guild-1");

    expect(() => addLine("guild-1", "Leo", "Too late.")).to.not.throw();
  });

  it("starting a new session clears the old transcript", () => {
    startSession("guild-1");
    addLine("guild-1", "Leo", "I open the door.");
    startSession("guild-1");

    expect(getSession("guild-1").lines).to.deep.equal([]);
  });
});

describe("formatTranscript", () => {
  it("puts each line on its own row as 'Name: text'", () => {
    const lines = [
      { speaker: "Leo", text: "I open the door." },
      { speaker: "Dilshan", text: "I roll for stealth." },
    ];

    expect(formatTranscript(lines)).to.equal(
      "Leo: I open the door.\nDilshan: I roll for stealth."
    );
  });

  it("puts the time in front of lines that have one", () => {
    const lines = [{ speaker: "Player", text: "I open the door.", time: 5 }];

    expect(formatTranscript(lines)).to.equal("[00:00:05] Player: I open the door.");
  });
});

describe("formatTime", () => {
  it("turns seconds into hh:mm:ss", () => {
    expect(formatTime(0)).to.equal("00:00:00");
    expect(formatTime(59)).to.equal("00:00:59");
    expect(formatTime(4350)).to.equal("01:12:30");
    expect(formatTime(36000)).to.equal("10:00:00");
  });
});

describe("sessionLabel", () => {
  it("numbers sessions from 1 and adds the date", () => {
    // Noon local time, so the date is the same in every time zone.
    const session = { startedAt: new Date(2026, 10, 6, 12).getTime(), lines: [] };

    expect(sessionLabel(session, 0)).to.equal("Session 1 (Fri Nov 06 2026)");
    expect(sessionLabel(session, 2)).to.equal("Session 3 (Fri Nov 06 2026)");
  });
});

describe("minutesSince", () => {
  it("counts whole minutes and rounds down", () => {
    const startedAt = 1_000_000;

    expect(minutesSince(startedAt, startedAt)).to.equal(0);
    expect(minutesSince(startedAt, startedAt + 59_999)).to.equal(0);
    expect(minutesSince(startedAt, startedAt + 5 * 60_000 + 30_000)).to.equal(5);
  });
});

describe("getSavedSessions", () => {
  it("returns this server's saved sessions, oldest first", () => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), "saved-sessions-"));
    const save = (file, session) =>
      fs.writeFileSync(path.join(folder, file), JSON.stringify(session));
    save("guild-1-200.json", { startedAt: 200, lines: [] });
    save("guild-1-100.json", { startedAt: 100, lines: [] });
    save("guild-2-150.json", { startedAt: 150, lines: [] });

    const sessions = getSavedSessions("guild-1", folder);

    expect(sessions.map((session) => session.startedAt)).to.deep.equal([100, 200]);
    fs.rmSync(folder, { recursive: true });
  });

  // #42: one bad file used to throw and break /ask and /recap for the whole server.
  it("skips damaged save files and still returns the good ones", async () => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), "saved-sessions-"));
    const write = (file, text) => fs.writeFileSync(path.join(folder, file), text);
    write("guild-1-100.json", JSON.stringify({ startedAt: 100, lines: [] }));
    write("guild-1-200.json", ""); // empty, cut off mid-write
    write("guild-1-300.json", '{"startedAt": 300, "lines": ['); // half a file
    write("guild-1-400.json", "null");
    write("guild-1-500.json", "{}"); // valid JSON but not a session

    let sessions;
    const logged = await captureConsole(() => {
      sessions = getSavedSessions("guild-1", folder);
    });

    expect(sessions.map((session) => session.startedAt)).to.deep.equal([100]);
    expect(logged.warn).to.have.length(4);
    expect(logged.warn[0]).to.include("Skipping damaged session file");
    fs.rmSync(folder, { recursive: true });
  });

  it("returns nothing when no sessions were saved yet", () => {
    expect(getSavedSessions("guild-1", "no-such-folder")).to.deep.equal([]);
  });
});

describe("saveSession", () => {
  let folder;
  beforeEach(() => {
    folder = fs.mkdtempSync(path.join(os.tmpdir(), "save-session-"));
  });
  afterEach(() => fs.rmSync(folder, { recursive: true, force: true }));

  it("saves a session that getSavedSessions reads back with the same lines", () => {
    const session = { startedAt: 100, lines: [{ speaker: "Leo", text: "We meet Gorm." }] };

    saveSession("guild-1", session, folder);

    expect(getSavedSessions("guild-1", folder)).to.deep.equal([session]);
  });

  it("keeps each server's sessions apart", () => {
    saveSession("guild-1", { startedAt: 100, lines: [] }, folder);
    saveSession("guild-2", { startedAt: 200, lines: [] }, folder);

    expect(getSavedSessions("guild-1", folder).map((s) => s.startedAt)).to.deep.equal([100]);
    expect(getSavedSessions("guild-2", folder).map((s) => s.startedAt)).to.deep.equal([200]);
  });

  it("creates the folder if it doesn't exist yet", () => {
    const newFolder = path.join(folder, "not-made-yet");

    saveSession("guild-1", { startedAt: 100, lines: [] }, newFolder);

    expect(getSavedSessions("guild-1", newFolder)).to.have.length(1);
  });

  it("is the only way commands touch files (no command imports fs)", () => {
    const commandsFolder = path.join(__dirname, "..", "src", "commands");
    const usesFs = (file) =>
      /from "fs"|require\("fs"\)/.test(fs.readFileSync(path.join(commandsFolder, file), "utf8"));

    expect(fs.readdirSync(commandsFolder).filter(usesFs)).to.deep.equal([]);
  });
});