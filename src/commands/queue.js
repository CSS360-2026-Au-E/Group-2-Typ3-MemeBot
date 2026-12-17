import { SlashCommandBuilder } from "discord.js";
import { currentSong, upcomingSongs } from "../music/queue";
import { MAX_MESSAGE_LENGTH, NO_PINGS } from "../scribe/sessions";

// Enough to see what's coming up without filling the chat.
const MAX_LISTED = 10;

const command = {
  data: new SlashCommandBuilder()
    .setName("queue")
    .setDescription("Show the song that's playing and the songs coming up"),
  async execute(interaction) {
    const serverId = interaction.guild.id;
    const current = currentSong(serverId);

    if (!current) {
      return interaction.reply("Nothing is playing. Use /play to add a song.");
    }

    const upcoming = upcomingSongs(serverId);
    let message = `🎵 **Now playing:** ${current.title}`;

    if (upcoming.length === 0) {
      message += "\nNothing else is queued.";
    } else {
      const lines = upcoming
        .slice(0, MAX_LISTED)
        .map((song, index) => `${index + 1}. ${song.title}`);
      message += `\n📜 **Up next:**\n${lines.join("\n")}`;
      if (upcoming.length > MAX_LISTED) {
        message += `\n…and ${upcoming.length - MAX_LISTED} more`;
      }
    }

    // Video titles are written by strangers, so they must not ping anyone.
    return interaction.reply({
      content: message.slice(0, MAX_MESSAGE_LENGTH),
      allowedMentions: NO_PINGS,
    });
  },
};

export default command;
