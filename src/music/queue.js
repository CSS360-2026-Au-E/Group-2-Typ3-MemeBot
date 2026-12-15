// The song playing and the songs waiting, one queue per server (guild).
// This file only keeps the list. player.js does the actual playing.
const queues = new Map();

function getQueue(guildId) {
  if (!queues.has(guildId)) {
    queues.set(guildId, { current: null, upcoming: [] });
  }
  return queues.get(guildId);
}

// Adds a song. Returns 0 if nothing was playing, so it should start now.
// Otherwise returns its place in line (1 = plays next).
export function addSong(guildId, song) {
  const queue = getQueue(guildId);
  if (!queue.current) {
    queue.current = song;
    return 0;
  }
  queue.upcoming.push(song);
  return queue.upcoming.length;
}

// Moves to the next song and returns it, or null when the queue is empty.
export function nextSong(guildId) {
  const queue = getQueue(guildId);
  queue.current = queue.upcoming.shift() ?? null;
  return queue.current;
}

export function currentSong(guildId) {
  return getQueue(guildId).current;
}

export function upcomingSongs(guildId) {
  return [...getQueue(guildId).upcoming];
}

export function clearQueue(guildId) {
  queues.set(guildId, { current: null, upcoming: [] });
}
