// "Gorm  the Smith" -> ["gorm", "the", "smith"]
export function splitWords(text) {
  return text.toLowerCase().split(/\s+/).filter(Boolean);
}

// Every line that has all the words, in any order. Sessions and lines stay oldest first.
export function findMatches(sessions, words, speaker = null) {
  const matches = [];
  for (const { label, lines } of sessions) {
    for (const line of lines) {
      if (speaker && !includesText(line.speaker, speaker.trim())) continue;
      if (words.every((word) => includesText(line.text, word))) {
        matches.push({ label, line });
      }
    }
  }
  return matches;
}

function includesText(text, part) {
  return text.toLowerCase().includes(part.toLowerCase());
}
