import { expect } from "chai";
import { handleClip } from "../src/scribe/listen";
import { startSession, endSession, getSession } from "../src/scribe/sessions";

const ONE_SECOND_CLIP = Buffer.alloc(48000 * 2);
const SHORT_CLIP = Buffer.alloc(100);

describe("handleClip", () => {
  beforeEach(() => startSession("guild-1"));
  afterEach(() => endSession("guild-1"));

  it("saves what each person said under their name", async () => {
    await handleClip("guild-1", "Leo", ONE_SECOND_CLIP, async () => "I open the door.");
    await handleClip("guild-1", "Dilshan", ONE_SECOND_CLIP, async () => "I roll for stealth.");

    expect(getSession("guild-1").lines).to.deep.equal([
      { speaker: "Leo", text: "I open the door.", time: 0 },
      { speaker: "Dilshan", text: "I roll for stealth.", time: 0 },
    ]);
  });

  it("times a line by when the clip started, not when Whisper finished", async () => {
    const startedAt = getSession("guild-1").startedAt;

    await handleClip(
      "guild-1",
      "Player",
      ONE_SECOND_CLIP,
      async () => "I open the door.",
      startedAt + 5000
    );

    expect(getSession("guild-1").lines[0].time).to.equal(5);
  });

  it("skips clips shorter than a second", async () => {
    let whisperWasCalled = false;
    const fakeTranscribe = async () => {
      whisperWasCalled = true;
      return "Hmm.";
    };

    await handleClip("guild-1", "Leo", SHORT_CLIP, fakeTranscribe);

    expect(whisperWasCalled).to.equal(false);
    expect(getSession("guild-1").lines).to.deep.equal([]);
  });

  it("does not send audio to Whisper once the session has ended", async () => {
    let whisperWasCalled = false;
    endSession("guild-1");

    await handleClip("guild-1", "Leo", ONE_SECOND_CLIP, async () => {
      whisperWasCalled = true;
      return "Private chat after the game.";
    });

    expect(whisperWasCalled).to.equal(false);
  });

  it("does not save Whisper filler like 'Bye.' from a cough", async () => {
    await handleClip("guild-1", "Leo", ONE_SECOND_CLIP, async () => "Bye.");

    expect(getSession("guild-1").lines).to.deep.equal([]);
  });

  it("does not save empty text", async () => {
    await handleClip("guild-1", "Leo", ONE_SECOND_CLIP, async () => "  ");

    expect(getSession("guild-1").lines).to.deep.equal([]);
  });
});
