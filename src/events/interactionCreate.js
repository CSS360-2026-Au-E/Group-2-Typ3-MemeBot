import commands from "../commands";
import { NOT_DM_MESSAGE, isDM, needsDM } from "../scribe/permissions";

const event = {
  name: "interactionCreate",
  async execute(interaction) {
    if (!interaction.isChatInputCommand()) return;

    const command = commands.find(
      (command) => command.data.name === interaction.commandName
    );
    if (!command) return;

    try {
      // Random server members can't record the call or read past sessions.
      if (needsDM(interaction.commandName) && !isDM(interaction.member)) {
        return await interaction.reply({ content: NOT_DM_MESSAGE, ephemeral: true });
      }

      await command.execute(interaction);
    } catch (error) {
      // Log instead of crashing the whole bot when one command fails.
      console.error(`/${interaction.commandName} failed:`, error);
    }
  },
};

export default event;