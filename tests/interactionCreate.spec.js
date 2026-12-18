import { expect } from "chai";
import interactionCreate from "../src/events/interactionCreate";
import commands from "../src/commands";
import { captureConsole } from "./helpers/captureConsole";
import { NOT_DM_MESSAGE } from "../src/scribe/permissions";

const fakeInteraction = ({ commandName, isCommand = true, roles = ["DM"] }) => {
  const interaction = {
    commandName,
    isChatInputCommand: () => isCommand,
    guild: { id: "guild-1" },
    member: { roles: { cache: roles.map((name) => ({ name })) } },
    replies: [],
    reply: async (message) => interaction.replies.push(message),
  };
  return interaction;
};

describe("interactionCreate", () => {
  it("runs the slash command with the matching name", async () => {
    const interaction = fakeInteraction({ commandName: "end-recording" });

    await interactionCreate.execute(interaction);

    expect(interaction.replies).to.deep.equal(["No session is being recorded."]);
  });

  it("ignores interactions that are not slash commands", async () => {
    const interaction = fakeInteraction({
      commandName: "end-recording",
      isCommand: false,
    });

    await interactionCreate.execute(interaction);

    expect(interaction.replies).to.deep.equal([]);
  });

  it("ignores a slash command the bot doesn't have", async () => {
    const interaction = fakeInteraction({ commandName: "dance" });

    await interactionCreate.execute(interaction);

    expect(interaction.replies).to.deep.equal([]);
  });

  it("keeps the bot running when a command throws", async () => {
    const status = commands.find((command) => command.data.name === "status");
    const realExecute = status.execute;
    status.execute = async () => {
      throw new Error("Discord hiccup");
    };

    let logged;
    try {
      // If the error escaped, this await would throw and fail the test.
      logged = await captureConsole(() =>
        interactionCreate.execute(fakeInteraction({ commandName: "status" }))
      );
    } finally {
      status.execute = realExecute;
    }

    expect(logged.error[0]).to.include("/status failed:");
    expect(logged.error[0]).to.include("Discord hiccup");
  });

  // #41: only the DM can record the call or read past sessions.
  for (const commandName of ["start-recording", "end-recording", "ask", "search"]) {
    it(`blocks /${commandName} for someone without the DM role`, async () => {
      const interaction = fakeInteraction({ commandName, roles: ["Player"] });

      await interactionCreate.execute(interaction);

      expect(interaction.replies).to.deep.equal([{ content: NOT_DM_MESSAGE, ephemeral: true }]);
    });
  }

  it("lets the DM run DM-only commands", async () => {
    const interaction = fakeInteraction({ commandName: "end-recording", roles: ["Player", "DM"] });

    await interactionCreate.execute(interaction);

    expect(interaction.replies).to.deep.equal(["No session is being recorded."]);
  });

  it("still lets anyone use commands that aren't DM-only", async () => {
    const interaction = fakeInteraction({ commandName: "end-recording", roles: [] });
    interaction.commandName = "status";

    await interactionCreate.execute(interaction);

    expect(interaction.replies).to.not.deep.include({ content: NOT_DM_MESSAGE, ephemeral: true });
    expect(interaction.replies).to.have.length(1);
  });
});