import fs from "fs";
import os from "os";
import path from "path";
import { expect } from "chai";
import startRecording from "../src/commands/startRecording";
import endRecording from "../src/commands/endRecording";
import { addLine, getSavedSessions, getSession, startSession } from "../src/scribe/sessions";

// A pretend slash command interaction that remembers what the bot replied.
const fakeInteraction = ({ voiceChannel = null } = {}) => {
  const interaction = {
    guild: { id: "guild-1" },
    member: { voice: { channel: voiceChannel } },
    replies: [],
    reply: async (message) => interaction.replies.push(message),
  };
  return interaction;
};

describe("/start-recording", () => {
  it("asks you to join a voice channel first", async () => {
    const interaction = fakeInteraction({ voiceChannel: null });

    await startRecording.execute(interaction);

    expect(interaction.replies).to.deep.equal(["Join a voice channel first."]);
  });

  it("refuses to start a second session", async () => {
    startSession("guild-1");
    const interaction = fakeInteraction({ voiceChannel: { id: "tavern" } });

    await startRecording.execute(interaction);

    expect(interaction.replies).to.deep.equal(["A session is already being recorded."]);
  });
});

describe("/end-recording", () => {
  // Save into a temp folder so tests never touch the real data/ folder.
  let folder;
  beforeEach(() => {
    folder = fs.mkdtempSync(path.join(os.tmpdir(), "end-recording-"));
  });
  afterEach(() => fs.rmSync(folder, { recursive: true, force: true }));

  it("ends the session even if the bot is no longer in voice", async () => {
    startSession("guild-1");
    addLine("guild-1", "Leo", "I open the door.");
    const interaction = fakeInteraction();

    await endRecording.execute(interaction, folder);

    expect(interaction.replies[0].content).to.include("Recording ended");
    expect(getSession("guild-1")).to.equal(undefined);
  });

  it("saves the session where /ask and /recap read it from", async () => {
    startSession("guild-1");
    addLine("guild-1", "Leo", "I open the door.");

    await endRecording.execute(fakeInteraction(), folder);

    const saved = getSavedSessions("guild-1", folder);
    expect(saved).to.have.length(1);
    expect(saved[0].lines).to.deep.equal([
      { speaker: "Leo", text: "I open the door.", time: 0 },
    ]);
  });

  it("starts the transcript with when the session started, then timed lines", async () => {
    startSession("guild-1");
    addLine("guild-1", "Player", "I open the door.");
    const interaction = fakeInteraction();

    await endRecording.execute(interaction, folder);

    const transcript = interaction.replies[0].files[0].attachment.toString();
    expect(transcript).to.match(/^Session started: .+\n\n\[00:00:00\] Player: I open the door\.$/);
  });

  it("doesn't save anything when nothing was said", async () => {
    startSession("guild-1");

    await endRecording.execute(fakeInteraction(), folder);

    expect(fs.readdirSync(folder)).to.deep.equal([]);
  });

  it("says so when nothing is being recorded", async () => {
    const interaction = fakeInteraction();

    await endRecording.execute(interaction);

    expect(interaction.replies).to.deep.equal(["No session is being recorded."]);
  });
});