import { SlashCommandBuilder } from "discord.js";
import { skipSong } from "../music/player";
import { NO_PINGS } from "../scribe/sessions";

const command = {
  data: new SlashCommandBuilder()
    .setName("skip")
    .setDescription("Skip the song that's playing and play the next one"),
  // skip is only passed by tests, so they don't need Discord voice.
  async execute(interaction, skip = skipSong) {
    const skipped = skip(interaction.guild.id);

    if (!skipped) {
      return interaction.reply("No music is playing.");
    }

    return interaction.reply({
      content: `⏭️ Skipped **${skipped.title}**.`,
      allowedMentions: NO_PINGS,
    });
  },
};

export default command;
