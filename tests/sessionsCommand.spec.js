import { expect } from "chai";
import sessions from "../src/commands/sessions";

// A pretend /sessions interaction that remembers what the bot replied.
const fakeInteraction = () => {
  const interaction = {
    guild: { id: "sessions-guild" },
    replies: [],
    reply: async (message) => interaction.replies.push(message),
  };
  return interaction;
};

// A saved session that started on the given day of November 2026 and has `count` lines.
const session = (day, count) => ({
  startedAt: new Date(2026, 10, day, 19).getTime(),
  lines: Array.from({ length: count }, () => ({ speaker: "Leo", text: "Hi." })),
});

describe("/sessions", () => {
  it("says so when no sessions have been saved", async () => {
    const interaction = fakeInteraction();

    await sessions.execute(interaction, () => []);

    expect(interaction.replies).to.deep.equal([
      "No sessions have been saved yet. Use /start-recording and /end-recording to save one.",
    ]);
  });

  it("lists every saved session, oldest first, with its line count", async () => {
    const interaction = fakeInteraction();

    await sessions.execute(interaction, () => [session(6, 88), session(13, 1), session(27, 142)]);

    expect(interaction.replies).to.have.length(1);
    expect(interaction.replies[0].split("\n")).to.deep.equal([
      "📚 **Saved sessions (3)**",
      "Session 1 (Fri Nov 06 2026): 88 lines",
      "Session 2 (Fri Nov 13 2026): 1 line",
      "Session 3 (Fri Nov 27 2026): 142 lines",
    ]);
  });

  it("only reads this server's sessions", async () => {
    let askedFor;

    await sessions.execute(fakeInteraction(), (guildId) => {
      askedFor = guildId;
      return [];
    });

    expect(askedFor).to.equal("sessions-guild");
  });

  it("shows the 20 most recent when there are more, keeping their real numbers", async () => {
    const interaction = fakeInteraction();
    const many = Array.from({ length: 25 }, (_, i) => session(1 + (i % 28), 5));

    await sessions.execute(interaction, () => many);

    const lines = interaction.replies[0].split("\n");
    expect(lines[0]).to.equal("📚 **Saved sessions (25)**");
    expect(lines[1]).to.match(/^Session 6 /); // 25 - 20 + 1
    expect(lines[20]).to.match(/^Session 25 /);
    expect(lines[21]).to.equal("(showing the 20 most recent of 25)");
    expect(interaction.replies[0].length).to.be.at.most(2000);
  });
});
