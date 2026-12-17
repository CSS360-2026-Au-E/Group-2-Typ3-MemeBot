import { SlashCommandBuilder } from "discord.js";
import { playOrQueue } from "../music/player";
import { findVideoId, isPlaylistLink } from "../music/youtube";
import { NO_PINGS } from "../scribe/sessions";

const NOT_A_VIDEO = "That isn't a link to a YouTube video.";
const PLAYLIST = "📃 Playlists aren't supported. Use /play with a link to a single video.";

const command = {
  data: new SlashCommandBuilder()
    .setName("play")
    .setDescription("Play a YouTube video in voice, or add it to the queue")
    .addStringOption((option) =>
      option.setName("link").setDescription("A link to a YouTube video").setRequired(true)
    ),
  // play is only passed by tests, so they don't need YouTube or Discord voice.
  async execute(interaction, play = playOrQueue) {
    const link = interaction.options.getString("link");
    const videoId = findVideoId(link);
    if (!videoId) {
      const content = isPlaylistLink(link) ? PLAYLIST : NOT_A_VIDEO;
      return interaction.reply({ content, ephemeral: true });
    }

    // Looking up the video can take longer than the 3 seconds Discord gives us.
    await interaction.deferReply();

    let content;
    try {
      content = await play(
        {
          guild: interaction.guild,
          voiceChannel: interaction.member?.voice?.channel ?? null,
          textChannel: interaction.channel,
        },
        videoId
      );
    } catch (error) {
      // Without this the user is stuck on "thinking…" forever.
      console.error("/play failed:", error);
      content = "❌ Something went wrong playing that. Try again in a bit.";
    }

    return interaction.editReply({ content, allowedMentions: NO_PINGS });
  },
};

export default command;
