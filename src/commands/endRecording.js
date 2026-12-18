import { AttachmentBuilder, SlashCommandBuilder } from "discord.js";
import { getVoiceConnection } from "@discordjs/voice";
import { isMusicPlaying } from "../music/player";
import {
  CLIP_WAIT_LIMIT_MS,
  endSession,
  finishPendingClips,
  formatTranscript,
  getSession,
  isStopping,
  minutesSince,
  saveSession,
} from "../scribe/sessions";

const command = {
  data: new SlashCommandBuilder()
    .setName("end-recording")
    .setDescription("Stop recording and post the transcript"),
  // folder and waitLimitMs are only passed by tests, so they don't write to the
  // real data folder or wait a full minute.
  async execute(interaction, folder, waitLimitMs = CLIP_WAIT_LIMIT_MS) {
    const serverId = interaction.guild.id;
    const session = getSession(serverId);

    if (!session) {
      return interaction.reply("No session is being recorded.");
    }

    // Someone already ran /end-recording and it's still waiting for the last lines.
    if (isStopping(serverId)) {
      return interaction.reply("The session is already ending. The transcript is on its way.");
    }

    // The session length stops counting now, even though we wait a bit for the last lines.
    const endedAt = Date.now();

    // Lines said right before /end-recording may still be with Whisper. Wait for them (#54).
    // This also stops new clips from starting.
    const lastLines = finishPendingClips(serverId, waitLimitMs);

    // Discord gives a command 3 seconds to answer, and Whisper can take longer.
    // Show "thinking..." now and post the transcript when it's ready.
    await interaction.deferReply();
    await lastLines;

    endSession(serverId);

    // Let the music finish. The bot leaves voice when it does.
    if (!isMusicPlaying(serverId)) {
      getVoiceConnection(serverId)?.destroy();
    }

    const minutes = minutesSince(session.startedAt, endedAt);

    // Nothing was said, so don't save an empty file.
    if (session.lines.length === 0) {
      return interaction.editReply(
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

    return interaction.editReply({
      content: `📜 Recording ended. Session length: ${minutes} minutes. Transcript saved.`,
      files: [file],
    });
  },
};

export default command;
