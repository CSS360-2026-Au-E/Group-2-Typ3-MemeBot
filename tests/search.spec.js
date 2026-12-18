import fs from "fs";
import os from "os";
import path from "path";
import { expect } from "chai";
import search from "../src/commands/search";
import { addLine, endSession, getLabeledSessions, saveSession, startSession } from "../src/scribe/sessions";

// A pretend /search interaction that remembers what the bot replied.
const fakeInteraction = ({ words, speaker = null, session = null }) => {
  const interaction = {
    guild: { id: "search-guild" },
    options: {
      getString: (name) => ({ words, speaker })[name],
      getInteger: () => session,
    },
    replies: [],
    reply: async (message) => interaction.replies.push(message),
  };
  return interaction;
};

const SESSIONS = [
  {
    number: 1,
    label: "Session 1",
    lines: [
      { speaker: "Leo", text: "We meet Gorm the blacksmith.", time: 65 },
      { speaker: "Aaron", text: "I buy a sword.", time: 80 },
    ],
  },
  {
    number: 2,
    label: "Session 2",
    lines: [
      { speaker: "Aaron", text: "Is Gorm still angry at us?", time: 5 },
      { speaker: "Leo", text: "The blacksmith slams the door.", time: 9 },
    ],
  },
];

// Runs /search and returns the rows of the bot's reply.
const searchRows = async (options, sessions = SESSIONS) => {
  const interaction = fakeInteraction(options);
  await search.execute(interaction, () => sessions);
  const reply = interaction.replies[0];
  return (typeof reply === "string" ? reply : reply.content).split("\n");
};

describe("/search", () => {
  it("shows the session, time and speaker of every match, oldest first", async () => {
    expect(await searchRows({ words: "gorm" })).to.deep.equal([
      '🔎 **Found 2 lines for "gorm"**',
      "**Session 1**",
      "[00:01:05] Leo: We meet Gorm the blacksmith.",
      "**Session 2**",
      "[00:00:05] Aaron: Is Gorm still angry at us?",
    ]);
  });

  it("only matches lines with all the words, in any order", async () => {
    const rows = await searchRows({ words: "BLACKSMITH gorm" });

    expect(rows[0]).to.include("Found 1 line for");
    expect(rows[2]).to.include("We meet Gorm the blacksmith.");
  });

  it("can narrow it down to one speaker", async () => {
    const rows = await searchRows({ words: "gorm", speaker: "aaron" });

    expect(rows).to.have.length(3);
    expect(rows[2]).to.equal("[00:00:05] Aaron: Is Gorm still angry at us?");
  });

  it("can narrow it down to one session", async () => {
    const rows = await searchRows({ words: "blacksmith", session: 2 });

    expect(rows.slice(1)).to.deep.equal(["**Session 2**", "[00:00:09] Leo: The blacksmith slams the door."]);
  });

  it("says so when nothing matches", async () => {
    expect(await searchRows({ words: "dragon" })).to.deep.equal(['🔎 Nothing found for "dragon".']);
    expect(await searchRows({ words: "sword" }, [])).to.deep.equal(['🔎 Nothing found for "sword".']);
  });

  it("says so when the session doesn't exist", async () => {
    expect(await searchRows({ words: "gorm", session: 9 })).to.deep.equal([
      "There's no session 9. Use /sessions to see the list.",
    ]);
  });

  it("asks for a word when the search is only spaces", async () => {
    expect(await searchRows({ words: "   " })).to.deep.equal(["Type at least one word to search for."]);
  });

  it("shows the 10 most recent matches and stays under Discord's limit", async () => {
    const many = Array.from({ length: 25 }, (_, i) => ({
      number: i + 1,
      label: `Session ${i + 1} (Fri Nov 06 2026)`,
      lines: [{ speaker: "x".repeat(32), text: `${"blah ".repeat(80)}goblin ${"blah ".repeat(80)}`, time: i }],
    }));
    const rows = await searchRows({ words: "goblin" }, many);

    expect(rows[0]).to.include("Found 25 lines");
    expect(rows[1]).to.include("Session 16 ");
    // Long lines are cut down, but still show the word.
    expect(rows[2]).to.include("goblin");
    expect(rows[2].length).to.be.below(200);
    expect(rows.join("\n").length).to.be.at.most(2000);
  });

  it("never pings anyone, even if someone said @everyone", async () => {
    const interaction = fakeInteraction({ words: "everyone" });
    const lines = [{ speaker: "Leo", text: "@everyone run!", time: 1 }];

    await search.execute(interaction, () => [{ number: 1, label: "Session 1", lines }]);

    expect(interaction.replies[0].allowedMentions).to.deep.equal({ parse: [] });
  });
});

describe("getLabeledSessions", () => {
  const GUILD = "labeled-guild";
  let folder;
  beforeEach(() => (folder = fs.mkdtempSync(path.join(os.tmpdir(), "labeled-"))));
  afterEach(() => {
    endSession(GUILD);
    fs.rmSync(folder, { recursive: true, force: true });
  });

  it("numbers saved sessions and puts the one being recorded last", () => {
    saveSession(GUILD, { startedAt: 100, lines: [] }, folder);
    saveSession(GUILD, { startedAt: 200, lines: [] }, folder);
    startSession(GUILD);
    addLine(GUILD, "Leo", "I open the door.");

    const sessions = getLabeledSessions(GUILD, folder);

    expect(sessions.map((session) => session.number)).to.deep.equal([1, 2, null]);
    expect(sessions[2].label).to.equal("Current session");
    expect(sessions[2].lines).to.have.length(1);
  });
});
