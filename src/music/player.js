import {
  AudioPlayerStatus,
  StreamType,
  VoiceConnectionStatus,
  createAudioPlayer,
  createAudioResource,
  entersState,
  getVoiceConnection,
  joinVoiceChannel,
} from "@discordjs/voice";
import { getSession } from "../scribe/sessions";
import { addSong, clearQueue, currentSong, nextSong } from "./queue";
import { getVideoTitle, streamAudio } from "./youtube";

const START_TIMEOUT = 30000;
const PLAY_FAILED = "❌ I couldn't play that link. The video may be private, removed, or blocked.";
const JOIN_VOICE_FIRST = "Join a voice channel first, or start a recording so I know where to play.";

// Chat messages with video titles. Titles are written by strangers, so they must not ping anyone.
const NO_PINGS = { parse: [] };

// One audio player per server (guild), plus the download feeding it.
const music = new Map();

function getMusic(guildId) {
  if (!music.has(guildId)) {
    const player = createAudioPlayer();
    player.on("error", (error) => console.error("Music player error:", error));
    // A song ended, was skipped, or was stopped. Play whatever is next.
    player.on(AudioPlayerStatus.Idle, () => {
      playNext(guildId).catch((error) => console.error("Could not play next song:", error));
    });
    music.set(guildId, { player, download: null });
  }
  return music.get(guildId);
}

export function isMusicPlaying(guildId) {
  const status = music.get(guildId)?.player.state.status;
  return Boolean(status) && status !== AudioPlayerStatus.Idle;
}

// Stops the song and clears the queue. Returns false if nothing was playing.
export function stopMusic(guildId) {
  if (!currentSong(guildId) && !isMusicPlaying(guildId)) return false;

  clearQueue(guildId);
  // Going idle runs playNext, which finds the queue empty and cleans up.
  music.get(guildId)?.player.stop(true);
  return true;
}

// Skips to the next song. Returns the skipped song, or null if nothing was playing.
export function skipSong(guildId) {
  const skipped = currentSong(guildId);
  if (!skipped) return null;

  // Going idle runs playNext, which starts the next song.
  music.get(guildId)?.player.stop(true);
  return skipped;
}

// The bot can only be in one voice channel per server, and joining another
// would drag a recording or the music along with it.
export function isInOtherChannel(voiceChannel) {
  const connection = liveConnection(voiceChannel.guild.id);
  return Boolean(connection) && connection.joinConfig.channelId !== voiceChannel.id;
}

// The voice connection the bot is using right now, or undefined.
function liveConnection(guildId) {
  const connection = getVoiceConnection(guildId);
  if (!connection || connection.state.status === VoiceConnectionStatus.Disconnected) return;
  return connection;
}

// Plays the video now if nothing is playing, otherwise adds it to the queue.
// If the bot is already in voice (recording or playing), it plays there, so
// players who are only reading chat can add songs too.
// Returns the message to show in chat.
export async function playOrQueue({ guild, voiceChannel, textChannel }, videoId) {
  if (!liveConnection(guild.id) && !voiceChannel) return JOIN_VOICE_FIRST;

  let title;
  try {
    title = await getVideoTitle(videoId);
  } catch (error) {
    console.error(`Could not look up video ${videoId}:`, error);
    return PLAY_FAILED;
  }

  // Looking up the title takes a few seconds, so check the connection again.
  const connection = liveConnection(guild.id) ?? joinVoice(guild, voiceChannel);
  if (!connection) return JOIN_VOICE_FIRST;

  const song = { videoId, title, textChannel };
  const position = addSong(guild.id, song);
  if (position > 0) {
    return `📜 Added to the queue (#${position}): **${title}**`;
  }

  if (!(await startSong(guild.id, connection, song))) {
    giveUpOn(guild.id, song);
    return PLAY_FAILED;
  }
  return nowPlayingMessage(guild.id, song);
}

// It joins undeafened so /start-recording can use the same connection to hear people.
function joinVoice(guild, voiceChannel) {
  if (!voiceChannel) return null;
  return joinVoiceChannel({
    channelId: voiceChannel.id,
    guildId: guild.id,
    adapterCreator: guild.voiceAdapterCreator,
    selfDeaf: false,
  });
}

// Starts streaming the song. Returns true once it is actually playing.
async function startSong(guildId, connection, song) {
  const current = getMusic(guildId);
  current.download?.kill();
  current.download = streamAudio(song.videoId);
  current.player.play(
    createAudioResource(current.download.stdout, { inputType: StreamType.Arbitrary })
  );
  connection.subscribe(current.player);
  leaveWhenDisconnected(guildId, connection);

  try {
    await entersState(current.player, AudioPlayerStatus.Playing, START_TIMEOUT);
  } catch (error) {
    console.error(`Could not start video ${song.videoId}:`, error);
    return false;
  }
  // If it failed fast the queue may have moved on already.
  return currentSong(guildId) === song;
}

// How long to wait after a disconnect to see if the bot was only moved to another channel.
const MOVE_GRACE_MS = 5000;

// Connections we're already watching, so each one only gets one listener.
const watched = new WeakSet();

// When someone disconnects the bot from the call, Discord tells it not to
// reconnect, and the connection just sits there "disconnected". The paused song
// would block the queue and the next join would reuse the dead connection.
// So leave properly and clear the music. Being moved to another channel also
// disconnects first, but then reconnects within a few seconds, so wait for that.
function leaveWhenDisconnected(guildId, connection) {
  if (watched.has(connection)) return;
  watched.add(connection);

  connection.on(VoiceConnectionStatus.Disconnected, async () => {
    try {
      await Promise.race([
        entersState(connection, VoiceConnectionStatus.Signalling, MOVE_GRACE_MS),
        entersState(connection, VoiceConnectionStatus.Connecting, MOVE_GRACE_MS),
      ]);
      // It's reconnecting, so it was moved, not disconnected.
    } catch {
      if (connection.state.status !== VoiceConnectionStatus.Destroyed) connection.destroy();
    }
  });

  connection.on(VoiceConnectionStatus.Destroyed, () => stopMusic(guildId));
}

// Stops a song that couldn't start, which moves the queue on to the next one.
function giveUpOn(guildId, song) {
  if (currentSong(guildId) === song) music.get(guildId)?.player.stop(true);
}

// Called whenever the player goes idle. Plays the next song, or leaves voice
// when the queue is empty and no session is being recorded.
async function playNext(guildId) {
  const current = getMusic(guildId);
  current.download?.kill();
  current.download = null;

  const song = nextSong(guildId);
  const connection = liveConnection(guildId);
  if (!song || !connection) {
    clearQueue(guildId);
    if (!getSession(guildId)) getVoiceConnection(guildId)?.destroy();
    return;
  }

  if (await startSong(guildId, connection, song)) {
    await announce(song, nowPlayingMessage(guildId, song));
  } else {
    await announce(song, `❌ I couldn't play **${song.title}**, so I skipped it.`);
    giveUpOn(guildId, song);
  }
}

const RECORDING_WARNING =
  "🎙️ A session is being recorded. Wear headphones so the music isn't picked up by your mic and transcribed.";

// Warns during a recording, since music from a player's speakers can reach their mic.
export function nowPlayingMessage(guildId, song) {
  let message = `🎵 Now playing: **${song.title}**\nUse /skip to skip it or /stop-music to stop.`;
  if (getSession(guildId)) message += `\n${RECORDING_WARNING}`;
  return message;
}

// Posts in the channel where the song was added.
async function announce(song, content) {
  try {
    await song.textChannel?.send({ content, allowedMentions: NO_PINGS });
  } catch (error) {
    console.error("Could not post in chat:", error);
  }
}
