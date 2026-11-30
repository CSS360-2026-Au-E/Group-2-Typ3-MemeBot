import { SlashCommandBuilder } from "discord.js";
import { MAX_MESSAGE_LENGTH, getSavedSessions, sessionLabel } from "../scribe/sessions";

// Enough to see recent history while staying far under Discord's message limit.
const MAX_LISTED = 20;

const command = {
  data: new SlashCommandBuilder()
    .setName("sessions")
    .setDescription("List the sessions saved on this server"),
  async execute(interaction, loadSessions = getSavedSessions) {
    const saved = loadSessions(interaction.guild.id);

    if (saved.length === 0) {
      return interaction.reply(
        "No sessions have been saved yet. Use /start-recording and /end-recording to save one."
      );
    }

    // Keep each session's number from the full list, so it matches /ask and /recap.
    const lines = saved
      .map((session, index) => `${sessionLabel(session, index)}: ${lineCount(session)}`)
      .slice(-MAX_LISTED);

    let message = `📚 **Saved sessions (${saved.length})**\n${lines.join("\n")}`;
    if (saved.length > MAX_LISTED) {
      message += `\n(showing the ${MAX_LISTED} most recent of ${saved.length})`;
    }

    return interaction.reply(message.slice(0, MAX_MESSAGE_LENGTH));
  },
};

function lineCount(session) {
  return session.lines.length === 1 ? "1 line" : `${session.lines.length} lines`;
}

export default command;
