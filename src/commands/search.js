import { SlashCommandBuilder } from "discord.js";
import {
  MAX_MESSAGE_LENGTH,
  NO_PINGS,
  formatTranscript,
  getLabeledSessions,
} from "../scribe/sessions";
import { findMatches, splitWords } from "../scribe/search";

// Keeps the reply short enough to read in chat.
const MAX_RESULTS = 10;
const MAX_LINE_LENGTH = 120;

const command = {
  data: new SlashCommandBuilder()
    .setName("search")
    .setDescription("Find where something was said in the current or past sessions")
    .addStringOption((option) =>
      option
        .setName("words")
        .setDescription("The word or words to look for")
        .setRequired(true)
        .setMaxLength(100)
    )
    .addStringOption((option) =>
      option
        .setName("speaker")
        .setDescription("Only show lines said by this person")
        .setMaxLength(32)
    )
    .addIntegerOption((option) =>
      option
        .setName("session")
        .setDescription("Only look in this session. Use /sessions to see the numbers")
        .setMinValue(1)
    ),
  // loadSessions is only passed by tests, so they don't read the real data folder.
  async execute(interaction, loadSessions = getLabeledSessions) {
    const query = interaction.options.getString("words");
    const speaker = interaction.options.getString("speaker");
    const number = interaction.options.getInteger("session");

    const words = splitWords(query);
    if (words.length === 0) {
      return interaction.reply({ content: "Type at least one word to search for.", ephemeral: true });
    }

    let sessions = loadSessions(interaction.guild.id);
    if (number !== null) {
      sessions = sessions.filter((session) => session.number === number);
      if (sessions.length === 0) {
        return interaction.reply(`There's no session ${number}. Use /sessions to see the list.`);
      }
    }

    const matches = findMatches(sessions, words, speaker);
    return interaction.reply({
      content: formatResults(matches, query.trim(), speaker).slice(0, MAX_MESSAGE_LENGTH),
      allowedMentions: NO_PINGS,
    });
  },
};

// Lists the matches under the session they came from.
function formatResults(matches, query, speaker) {
  const from = speaker ? ` from ${speaker.trim()}` : "";
  if (matches.length === 0) {
    return `🔎 Nothing found for "${query}"${from}.`;
  }

  const count = matches.length === 1 ? "1 line" : `${matches.length} lines`;
  const rows = [`🔎 **Found ${count} for "${query}"${from}**`];

  let lastLabel = null;
  for (const { label, line } of matches.slice(-MAX_RESULTS)) {
    if (label !== lastLabel) rows.push(`**${label}**`);
    lastLabel = label;
    rows.push(formatTranscript([{ ...line, text: shorten(line.text, query) }]));
  }

  if (matches.length > MAX_RESULTS) {
    rows.push(`(showing the ${MAX_RESULTS} most recent, add a speaker or session to narrow it down)`);
  }
  return rows.join("\n");
}

// Cuts a long speech down to the part around the first word that was searched for.
function shorten(text, query) {
  if (text.length <= MAX_LINE_LENGTH) return text;

  const found = text.toLowerCase().indexOf(splitWords(query)[0]);
  const start = Math.max(0, Math.min(found - 40, text.length - MAX_LINE_LENGTH));
  const end = start + MAX_LINE_LENGTH;
  return `${start > 0 ? "…" : ""}${text.slice(start, end)}${end < text.length ? "…" : ""}`;
}

export default command;
