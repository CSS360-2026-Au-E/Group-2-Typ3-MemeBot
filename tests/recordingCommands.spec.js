import fs from "fs";
import os from "os";
import path from "path";
import { expect } from "chai";
import startRecording from "../src/commands/startRecording";
import endRecording from "../src/commands/endRecording";
import { handleClip } from "../src/scribe/listen";
import {
  addLine,
  endSession,
  getSavedSessions,
  getSession,
  isStopping,
  startSession,
  trackClip,
} from "../src/scribe/sessions";

// A pretend slash command interaction that remembers what the bot replied.
// events records when the reply was deferred, so tests can check the order.
const fakeInteraction = ({ voiceChannel = null, events = [] } = {}) => {
  const interaction = {
    guild: { id: "guild-1" },
    member: { voice: { channel: voiceChannel } },
    replies: [],
    deferred: false,
    reply: async (message) => interaction.replies.push(message),
    deferReply: async () => {
      interaction.deferred = true;
      events.push("deferred");
    },
    editReply: async (message) => interaction.replies.push(message),
  };
  return interaction;
};

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Two seconds of audio, long enough that handleClip sends it to Whisper.
const TWO_SECONDS_OF_AUDIO = Buffer.alloc(48000 * 2 * 2);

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
  afterEach(() => {
    endSession("guild-1");
    fs.rmSync(folder, { recursive: true, force: true });
  });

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

  // #54: lines said right before /end-recording shouldn't be lost.
  describe("waiting for the last lines (#54)", () => {
    it("keeps a line that Whisper was still transcribing", async () => {
      startSession("guild-1");
      const slowWhisper = async () => {
        await wait(50);
        return "Wait, I cast fireball first!";
      };
      trackClip("guild-1", handleClip("guild-1", "Leo", TWO_SECONDS_OF_AUDIO, slowWhisper));

      const interaction = fakeInteraction();
      await endRecording.execute(interaction, folder);

      const saved = getSavedSessions("guild-1", folder);
      expect(saved[0].lines.map((line) => line.text)).to.deep.equal([
        "Wait, I cast fireball first!",
      ]);
      const transcript = interaction.replies[0].files[0].attachment.toString();
      expect(transcript).to.include("Leo: Wait, I cast fireball first!");
    });

    it("answers Discord right away instead of timing out while it waits", async () => {
      startSession("guild-1");
      const events = [];
      const slowWhisper = async () => {
        await wait(50);
        events.push("transcribed");
        return "One more thing.";
      };
      trackClip("guild-1", handleClip("guild-1", "Leo", TWO_SECONDS_OF_AUDIO, slowWhisper));
      const interaction = fakeInteraction({ events });

      await endRecording.execute(interaction, folder);

      expect(events).to.deep.equal(["deferred", "transcribed"]);
      expect(interaction.replies[0].content).to.include("Recording ended");
    });

    it("stops waiting for a clip that never finishes", async () => {
      startSession("guild-1");
      addLine("guild-1", "Leo", "I open the door.");
      trackClip("guild-1", new Promise(() => {}));

      await endRecording.execute(fakeInteraction(), folder, 20);

      expect(getSavedSessions("guild-1", folder)).to.have.length(1);
      expect(getSession("guild-1")).to.equal(undefined);
    });

    it("doesn't let new clips start while it waits", async () => {
      startSession("guild-1");
      addLine("guild-1", "Leo", "I open the door.");
      trackClip("guild-1", wait(50));

      const ending = endRecording.execute(fakeInteraction(), folder);
      expect(isStopping("guild-1")).to.equal(true);
      await ending;

      expect(isStopping("guild-1")).to.equal(false);
    });

    it("tells a second /end-recording that the session is already ending", async () => {
      startSession("guild-1");
      addLine("guild-1", "Leo", "I open the door.");
      trackClip("guild-1", wait(50));
      const second = fakeInteraction();

      const first = endRecording.execute(fakeInteraction(), folder);
      await endRecording.execute(second, folder);
      await first;

      expect(second.replies).to.deep.equal([
        "The session is already ending. The transcript is on its way.",
      ]);
      expect(getSavedSessions("guild-1", folder)).to.have.length(1);
    });
  });
});
