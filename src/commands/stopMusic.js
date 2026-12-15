import { SlashCommandBuilder } from "discord.js";
import { stopMusic } from "../music/player";

const command = {
  data: new SlashCommandBuilder()
    .setName("stop-music")
    .setDescription("Stop the music and clear the queue"),
  async execute(interaction) {
    if (!stopMusic(interaction.guild.id)) {
      return interaction.reply("No music is playing.");
    }

    return interaction.reply("⏹️ Music stopped and the queue was cleared.");
  },
};

export default command;
