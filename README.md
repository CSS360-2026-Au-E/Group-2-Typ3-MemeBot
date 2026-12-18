# typ3 — CSS 360 Discord Bot

## About
Our group project for CSS 360, Autumn 2026.
We are using the course's JavaScript Discord Welcome
MemeBot example as our starting point.

## Current Status: v2.1
The typ3 Session Scribe is a D&D-themed Discord bot that records and transcribes tabletop sessions.

### Features
- D&D-themed welcome and ready messages
- `/start-recording`: bot joins your voice channel and starts a session
- `/end-recording`: bot leaves voice and reports the session length
- `/status`: shows whether a session is recording and for how long
- Live voice transcription with Whisper
- Timestamped transcripts: `transcript.txt` shows when the session started, and each line shows how far into the session it was said, in the order it was said
- `/play`: plays a YouTube video in voice, or adds it to the queue if a song is already playing
- `/queue`: shows the song that's playing and the songs coming up
- `/skip`: skips to the next song in the queue
- `/stop-music`: stops the music and clears the queue
- `/recap`: posts a short recap of the last saved session
- `/ask`: ask a question about the current or past sessions
- `/sessions`: lists the sessions saved on this server, with their dates and line counts
- `/search`: finds where something was said in the current or past sessions, with the time and speaker. You can narrow it to one speaker or one session (DM role only)

### Coming next
- Session summaries 

## Playing Music

### What you need to install
- [Node.js](https://nodejs.org) 22.12 or newer (check with `node --version`)
- [Python](https://www.python.org/downloads/) 3.10 or newer (check with `python3 --version`)

You don't need to install `yt-dlp` or FFmpeg yourself. `npm install` downloads both.
If you use a Codespace, rebuild the container to get the right versions.

### Setup
1. Run `npm install`. If you already ran it before music was added, run it again.
2. Copy `.env.example` to `.env` and fill in your values.
3. Make sure the bot has the **Connect** and **Speak** permissions in your voice channel.
4. Run `npm start`.

### How to use it
1. Join a voice channel, or start a recording with `/start-recording`.
2. Use `/play` with a YouTube link. The bot starts playing within about 10 seconds.
   If it's already in voice for a recording, it plays there, so you don't have to be in voice yourself.
3. Use `/play` again while a song is playing to add more songs. They play in order.
4. Use `/queue` to see what's coming up and `/skip` to move to the next song.
5. Use `/stop-music` to stop and clear the queue. The bot also leaves voice when the queue runs out, unless a session is being recorded.

Pasting a link in chat doesn't play it. Music only starts with `/play`.

Music works during a recording, and the bot's audio isn't transcribed. Players should wear headphones so the music doesn't reach their mic and end up in the transcript. The bot reminds everyone of this when a song starts during a recording.

### Troubleshooting
- **"Join a voice channel first":** join a voice channel, or start a recording, before using `/play`.
- **"That isn't a link to a YouTube video":** use a link to a single YouTube video.
- **"Playlists aren't supported":** open one video from the playlist and use its link. A link to a video inside a playlist plays just that video.
- **"I couldn't play that link":** the video may be private, removed, or blocked. If every link fails, run `npm rebuild youtube-dl-exec` to update `yt-dlp`, then restart the bot.
- **Links fail on Codespaces or a cloud host but work on your computer:** YouTube often blocks these servers. Run the bot on your own computer instead.

## Team Members
- Slavik Arushanyan
- Leo Kotok
- Dilshan
- Aaron

## Project Board
Feature ideas and tasks are tracked on our
[typ3 Kanban board](https://github.com/orgs/CSS360-2026-Au-E/projects/10).

