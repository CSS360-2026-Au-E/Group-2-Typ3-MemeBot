import { SlashCommandBuilder } from "discord.js";
import { joinVoiceChannel, entersState, VoiceConnectionStatus } from "@discordjs/voice";
import { isInOtherChannel } from "../music/player";
import { getSession, startSession } from "../scribe/sessions";
import { listenToSpeakers } from "../scribe/listen";

const JOIN_TIMEOUT_MS = 15_000;

const command = {
  data: new SlashCommandBuilder()
    .setName("start-recording")
    .setDescription("Join your voice channel and start recording the session"),
  async execute(interaction) {
    const serverId = interaction.guild.id;
    const voiceChannel = interaction.member.voice.channel;

    if (!voiceChannel) {
      return interaction.reply("Join a voice channel first.");
    }

    if (getSession(serverId)) {
      return interaction.reply("A session is already being recorded.");
    }

    if (isInOtherChannel(voiceChannel)) {
      return interaction.reply(
        "I'm playing music in another voice channel. Join me there or use /stop-music first."
      );
    }

    if (!voiceChannel.joinable) {
      return interaction.reply(
        "⚠️ I don't have permission to join that voice channel. Recording was NOT started."
      );
    }

    // Joining can take a few seconds, so tell Discord we're working on it.
    await interaction.deferReply();

    const connection = joinVoiceChannel({
      channelId: voiceChannel.id,
      guildId: serverId,
      adapterCreator: interaction.guild.voiceAdapterCreator,
      selfDeaf: false, // the bot has to hear people to transcribe them
    });

    // Only start the session once the bot has actually joined.
    try {
      await entersState(connection, VoiceConnectionStatus.Ready, JOIN_TIMEOUT_MS);
    } catch (error) {
      console.error("Failed to join voice:", error);
      connection.destroy();
      return interaction.editReply(
        "❌ I couldn't join your voice channel. Check that I have Connect and Speak permissions."
      );
    }

    startSession(serverId);
    listenToSpeakers(connection, interaction.guild);

    return interaction.editReply("🎙️ Recording started! The scribe is listening.");
  },
};

export default command;
