import { EndBehaviorType } from "@discordjs/voice";
import prism from "prism-media";
import { addLine, getSession, isStopping, trackClip } from "./sessions";
import { transcribe as whisperTranscribe } from "./whisper";
import { isWhisperFiller } from "./filler";

// 48,000 samples per second, 2 bytes each (mono)
const ONE_SECOND_OF_AUDIO = 48000 * 2;

// Discord sends a separate audio stream for each person,
// so we always know who said what.
export function listenToSpeakers(connection, guild) {
  const receiver = connection.receiver;

  receiver.speaking.on("start", (userId) => {
    // The bot can stay in voice for music after the session ends.
    // Nobody should be captured then.
    if (!getSession(guild.id)) return;

    // /end-recording is waiting for the last clips. Don't start new ones.
    if (isStopping(guild.id)) return;

    // We're already listening to this person.
    if (receiver.subscriptions.has(userId)) return;

    // Start of the clip, used for its timestamp.
    const saidAt = Date.now();

    // Tell /end-recording a clip is on its way, so it waits for it (#54).
    // Counted from when they start talking, because the clip isn't ready
    // to transcribe until they've been quiet for 1 second.
    let clipDone;
    trackClip(
      guild.id,
      new Promise((resolve) => {
        clipDone = resolve;
      })
    );

    // Listen until they've been quiet for 1 second.
    const opusAudio = receiver.subscribe(userId, {
      end: { behavior: EndBehaviorType.AfterSilence, duration: 1000 },
    });

    // Turn Discord's compressed audio into raw sound.
    const decoder = new prism.opus.Decoder({ rate: 48000, channels: 1, frameSize: 960 });
    const chunks = [];

    opusAudio.pipe(decoder);
    decoder.on("data", (chunk) => chunks.push(chunk));
    decoder.on("error", (error) => {
      console.error("Could not decode audio:", error);
      clipDone();
    });
    decoder.on("end", async () => {
      try {
        const member = await guild.members.fetch(userId);

        // Other bots (like music bots) aren't players, don't transcribe them.
        if (member.user.bot) return;

        await handleClip(
          guild.id,
          member.displayName,
          Buffer.concat(chunks),
          whisperTranscribe,
          saidAt
        );
      } catch (error) {
        console.error("Could not transcribe clip:", error);
      } finally {
        clipDone();
      }
    });
  });
}

export async function handleClip(
  guildId,
  speakerName,
  audio,
  transcribe = whisperTranscribe,
  saidAt = Date.now()
) {
  if (!getSession(guildId)) return;

  // Whisper makes up words when it only hears a short noise.
  if (audio.length < ONE_SECOND_OF_AUDIO) return;

  const text = (await transcribe(audio)).trim();
  if (!text) return;

  // Skip things like "Bye." that Whisper writes when someone only coughed.
  if (isWhisperFiller(text)) return;

  addLine(guildId, speakerName, text, saidAt);
  console.log(`${speakerName}: ${text}`);
}
