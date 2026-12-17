import { AttachmentBuilder, SlashCommandBuilder } from "discord.js";
import { getVoiceConnection } from "@discordjs/voice";
import { isMusicPlaying } from "../music/player";
import {
  endSession,
  formatTranscript,
  getSession,
  minutesSince,
  saveSession,
} from "../scribe/sessions";

const command = {
  data: new SlashCommandBuilder()
    .setName("end-recording")
    .setDescription("Stop recording and post the transcript"),
  // folder is only passed by tests, so they don't write to the real data folder.
  async execute(interaction, folder) {
    const serverId = interaction.guild.id;
    const session = getSession(serverId);

    if (!session) {
      return interaction.reply("No session is being recorded.");
    }

    endSession(serverId);

    // Let the music finish. The bot leaves voice when it does.
    if (!isMusicPlaying(serverId)) {
      getVoiceConnection(serverId)?.destroy();
    }

    const minutes = minutesSince(session.startedAt);

    // Nothing was said, so don't save an empty file.
    if (session.lines.length === 0) {
      return interaction.reply(
        `📜 Recording ended. Session length: ${minutes} minutes. Nothing was recorded, so no transcript was saved.`
      );
    }

    const header = `Session started: ${new Date(session.startedAt).toLocaleString()}`;
    const text = `${header}\n\n${formatTranscript(session.lines)}`;

    // Save the session so it isn't lost, and so /ask and /recap can find it.
    saveSession(serverId, session, folder);

    // Post the transcript as a text file.
    const file = new AttachmentBuilder(Buffer.from(text), {
      name: "transcript.txt",
    });

    return interaction.reply({
      content: `📜 Recording ended. Session length: ${minutes} minutes. Transcript saved.`,
      files: [file],
    });
  },
};

export default command;
