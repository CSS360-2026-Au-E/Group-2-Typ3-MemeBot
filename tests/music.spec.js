import { expect } from "chai";
import commands from "../src/commands";
import { isMusicPlaying, nowPlayingMessage, skipSong, stopMusic } from "../src/music/player";
import {
  addSong,
  clearQueue,
  currentSong,
  nextSong,
  upcomingSongs,
} from "../src/music/queue";
import { findVideoId, isPlaylistLink } from "../src/music/youtube";
import { endSession, startSession } from "../src/scribe/sessions";
import { captureConsole } from "./helpers/captureConsole";

const VIDEO_ID = "aqz-KE-bpKQ";

describe("findVideoId", () => {
  const links = [
    `https://www.youtube.com/watch?v=${VIDEO_ID}`,
    `http://youtube.com/watch?v=${VIDEO_ID}`,
    `youtube.com/watch?v=${VIDEO_ID}`,
    `https://m.youtube.com/watch?v=${VIDEO_ID}`,
    `https://music.youtube.com/watch?v=${VIDEO_ID}&si=abc`,
    `https://www.youtube.com/watch?list=PL123&v=${VIDEO_ID}&t=30s`,
    `https://youtu.be/${VIDEO_ID}?si=abc`,
    `https://www.youtube.com/shorts/${VIDEO_ID}`,
    `https://www.youtube.com/live/${VIDEO_ID}`,
    `https://www.youtube.com/embed/${VIDEO_ID}`,
  ];

  links.forEach((link) => {
    it(`finds the video in ${link}`, () => {
      expect(findVideoId(link)).to.equal(VIDEO_ID);
    });
  });

  it("finds a link in the middle of a sentence", () => {
    expect(findVideoId(`tavern music: <https://youtu.be/${VIDEO_ID}> enjoy`)).to.equal(VIDEO_ID);
  });

  it("keeps ids that start with a dash", () => {
    expect(findVideoId("https://youtu.be/-abcdefghij")).to.equal("-abcdefghij");
  });

  const notVideos = [
    "I open the door.",
    "https://example.com/watch?v=aqz-KE-bpKQ",
    "https://notyoutube.com/watch?v=aqz-KE-bpKQ",
    "https://evil-youtube.com/watch?v=aqz-KE-bpKQ",
    "https://example.com/youtube.com/watch?v=aqz-KE-bpKQ",
    "https://www.youtube.com/playlist?list=PL1234567890",
    "https://www.youtube.com/watch?v=tooshort",
    "https://www.youtube.com/watch?v=aqz-KE-bpKQ-toolong",
  ];

  notVideos.forEach((text) => {
    it(`ignores ${text}`, () => {
      expect(findVideoId(text)).to.equal(null);
    });
  });
});

const findCommand = (name) => commands.find((command) => command.data.name === name);

// A pretend slash command interaction that remembers what the bot replied.
const fakeInteraction = ({ link = null, voiceChannel = "tavern", guildId = "g" } = {}) => {
  const interaction = {
    guild: { id: guildId },
    member: { voice: { channel: voiceChannel } },
    channel: "dice-and-tunes",
    options: { getString: () => link },
    deferred: false,
    replies: [],
    reply: async (reply) => interaction.replies.push(reply),
    deferReply: async () => {
      interaction.deferred = true;
    },
    editReply: async (reply) => interaction.replies.push(reply),
  };
  return interaction;
};

const song = (title) => ({ videoId: VIDEO_ID, title, textChannel: null });

describe("isPlaylistLink", () => {
  const playlists = [
    "https://www.youtube.com/playlist?list=PL1234567890",
    "youtube.com/playlist?list=PL1234567890",
    "https://music.youtube.com/playlist?list=OLAK5uy_abc",
    "https://m.youtube.com/playlist?si=abc&list=PL1234567890",
  ];

  playlists.forEach((link) => {
    it(`spots the playlist in ${link}`, () => {
      expect(isPlaylistLink(link)).to.equal(true);
    });
  });

  const notPlaylists = [
    "I open the door.",
    `https://youtu.be/${VIDEO_ID}`,
    "https://www.youtube.com/playlist",
    "https://example.com/playlist?list=PL1234567890",
    "https://evil-youtube.com/playlist?list=PL1234567890",
  ];

  notPlaylists.forEach((text) => {
    it(`doesn't call ${text} a playlist`, () => {
      expect(isPlaylistLink(text)).to.equal(false);
    });
  });
});

describe("nowPlayingMessage", () => {
  const GUILD = "now-playing-guild";
  afterEach(() => endSession(GUILD));

  it("names the song and how to skip or stop it", () => {
    expect(nowPlayingMessage(GUILD, song("Tavern Song"))).to.equal(
      "🎵 Now playing: **Tavern Song**\nUse /skip to skip it or /stop-music to stop."
    );
  });

  it("warns players to wear headphones during a recording", () => {
    startSession(GUILD);

    const message = nowPlayingMessage(GUILD, song("Tavern Song"));

    expect(message).to.include("🎙️ A session is being recorded.");
    expect(message).to.include("Wear headphones");
  });

  it("doesn't warn once the recording has ended", () => {
    startSession(GUILD);
    endSession(GUILD);

    expect(nowPlayingMessage(GUILD, song("Tavern Song"))).to.not.include("recorded");
  });
});

describe("music queue", () => {
  const GUILD = "queue-guild";
  beforeEach(() => clearQueue(GUILD));

  it("starts the first song right away", () => {
    expect(addSong(GUILD, song("Tavern Song"))).to.equal(0);
    expect(currentSong(GUILD).title).to.equal("Tavern Song");
    expect(upcomingSongs(GUILD)).to.deep.equal([]);
  });

  it("lines up songs added while one is playing, in order", () => {
    addSong(GUILD, song("Tavern Song"));

    expect(addSong(GUILD, song("Battle Theme"))).to.equal(1);
    expect(addSong(GUILD, song("Dragon Lair"))).to.equal(2);

    expect(currentSong(GUILD).title).to.equal("Tavern Song");
    expect(upcomingSongs(GUILD).map((s) => s.title)).to.deep.equal(["Battle Theme", "Dragon Lair"]);
  });

  it("moves on to the next song in order", () => {
    addSong(GUILD, song("Tavern Song"));
    addSong(GUILD, song("Battle Theme"));
    addSong(GUILD, song("Dragon Lair"));

    expect(nextSong(GUILD).title).to.equal("Battle Theme");
    expect(nextSong(GUILD).title).to.equal("Dragon Lair");
    expect(upcomingSongs(GUILD)).to.deep.equal([]);
  });

  it("is empty after the last song", () => {
    addSong(GUILD, song("Tavern Song"));

    expect(nextSong(GUILD)).to.equal(null);
    expect(currentSong(GUILD)).to.equal(null);
  });

  it("starts right away again once the queue has emptied", () => {
    addSong(GUILD, song("Tavern Song"));
    nextSong(GUILD);

    expect(addSong(GUILD, song("Battle Theme"))).to.equal(0);
  });

  it("forgets everything when cleared", () => {
    addSong(GUILD, song("Tavern Song"));
    addSong(GUILD, song("Battle Theme"));

    clearQueue(GUILD);

    expect(currentSong(GUILD)).to.equal(null);
    expect(upcomingSongs(GUILD)).to.deep.equal([]);
  });

  it("keeps each server's queue separate", () => {
    addSong(GUILD, song("Tavern Song"));
    clearQueue("other-guild");

    expect(addSong("other-guild", song("Battle Theme"))).to.equal(0);
    expect(currentSong(GUILD).title).to.equal("Tavern Song");
  });

  it("can't be changed from outside through upcomingSongs", () => {
    addSong(GUILD, song("Tavern Song"));
    addSong(GUILD, song("Battle Theme"));

    upcomingSongs(GUILD).pop();

    expect(upcomingSongs(GUILD)).to.have.length(1);
  });
});

describe("/play", () => {
  const play = findCommand("play");

  const fakePlayer = (reply = "🎵 Now playing: **@everyone**") => {
    const playOrQueue = async (where, videoId) => {
      playOrQueue.calls.push({ ...where, videoId });
      return reply;
    };
    playOrQueue.calls = [];
    return playOrQueue;
  };

  it("plays the video from the link", async () => {
    const player = fakePlayer();
    const interaction = fakeInteraction({ link: `https://youtu.be/${VIDEO_ID}?si=abc` });

    await play.execute(interaction, player);

    expect(player.calls).to.deep.equal([
      {
        guild: { id: "g" },
        voiceChannel: "tavern",
        textChannel: "dice-and-tunes",
        videoId: VIDEO_ID,
      },
    ]);
  });

  it("still asks the player when the person isn't in voice", async () => {
    // The bot may already be in voice for a recording, so the player decides.
    const player = fakePlayer();
    const interaction = fakeInteraction({ link: `https://youtu.be/${VIDEO_ID}`, voiceChannel: null });

    await play.execute(interaction, player);

    expect(player.calls[0].voiceChannel).to.equal(null);
  });

  it("doesn't let a video title ping anyone", async () => {
    const interaction = fakeInteraction({ link: `https://youtu.be/${VIDEO_ID}` });

    await play.execute(interaction, fakePlayer());

    expect(interaction.replies).to.deep.equal([
      { content: "🎵 Now playing: **@everyone**", allowedMentions: { parse: [] } },
    ]);
  });

  it("waits for the slow video lookup without timing out", async () => {
    const interaction = fakeInteraction({ link: `https://youtu.be/${VIDEO_ID}` });

    await play.execute(interaction, fakePlayer());

    expect(interaction.deferred).to.equal(true);
  });

  it("refuses text that isn't a YouTube video link", async () => {
    const player = fakePlayer();
    const interaction = fakeInteraction({ link: "I open the door." });

    await play.execute(interaction, player);

    expect(player.calls).to.deep.equal([]);
    expect(interaction.replies).to.deep.equal([
      { content: "That isn't a link to a YouTube video.", ephemeral: true },
    ]);
  });

  it("explains that playlists aren't supported", async () => {
    const player = fakePlayer();
    const interaction = fakeInteraction({ link: "https://www.youtube.com/playlist?list=PL1234567890" });

    await play.execute(interaction, player);

    expect(player.calls).to.deep.equal([]);
    expect(interaction.replies).to.deep.equal([
      {
        content: "📃 Playlists aren't supported. Use /play with a link to a single video.",
        ephemeral: true,
      },
    ]);
  });

  it("plays just the video from a link to a video inside a playlist", async () => {
    const player = fakePlayer();
    const interaction = fakeInteraction({
      link: `https://www.youtube.com/watch?v=${VIDEO_ID}&list=PL1234567890`,
    });

    await play.execute(interaction, player);

    expect(player.calls[0].videoId).to.equal(VIDEO_ID);
  });

  it("replies instead of hanging when playing throws", async () => {
    const interaction = fakeInteraction({ link: `https://youtu.be/${VIDEO_ID}` });
    const broken = async () => {
      throw new Error("yt-dlp missing");
    };

    const logged = await captureConsole(() => play.execute(interaction, broken));

    expect(interaction.replies[0].content).to.include("Something went wrong");
    expect(logged.error[0]).to.include("/play failed");
  });
});

describe("/queue", () => {
  const queueCommand = findCommand("queue");
  const GUILD = "queue-command-guild";
  beforeEach(() => clearQueue(GUILD));

  it("says so when nothing is playing", async () => {
    const interaction = fakeInteraction({ guildId: GUILD });

    await queueCommand.execute(interaction);

    expect(interaction.replies).to.deep.equal(["Nothing is playing. Use /play to add a song."]);
  });

  it("shows the current song when nothing else is queued", async () => {
    addSong(GUILD, song("Tavern Song"));
    const interaction = fakeInteraction({ guildId: GUILD });

    await queueCommand.execute(interaction);

    expect(interaction.replies[0].content).to.equal(
      "🎵 **Now playing:** Tavern Song\nNothing else is queued."
    );
  });

  it("lists the songs coming up in order", async () => {
    addSong(GUILD, song("Tavern Song"));
    addSong(GUILD, song("Battle Theme"));
    addSong(GUILD, song("Dragon Lair"));
    const interaction = fakeInteraction({ guildId: GUILD });

    await queueCommand.execute(interaction);

    expect(interaction.replies[0]).to.deep.equal({
      content:
        "🎵 **Now playing:** Tavern Song\n📜 **Up next:**\n1. Battle Theme\n2. Dragon Lair",
      allowedMentions: { parse: [] },
    });
  });

  it("only lists the first 10 and counts the rest", async () => {
    addSong(GUILD, song("Tavern Song"));
    for (let i = 1; i <= 13; i++) addSong(GUILD, song(`Song ${i}`));
    const interaction = fakeInteraction({ guildId: GUILD });

    await queueCommand.execute(interaction);

    const content = interaction.replies[0].content;
    expect(content).to.include("10. Song 10");
    expect(content).to.not.include("11. Song 11");
    expect(content).to.include("…and 3 more");
  });
});

describe("/skip", () => {
  const skip = findCommand("skip");

  it("says which song it skipped", async () => {
    const interaction = fakeInteraction();

    await skip.execute(interaction, () => song("Tavern Song"));

    expect(interaction.replies).to.deep.equal([
      { content: "⏭️ Skipped **Tavern Song**.", allowedMentions: { parse: [] } },
    ]);
  });

  it("says so when nothing is playing", async () => {
    const interaction = fakeInteraction({ guildId: "quiet-guild" });

    await skip.execute(interaction);

    expect(interaction.replies).to.deep.equal(["No music is playing."]);
  });

  it("has nothing to skip in a server that never played music", () => {
    expect(skipSong("quiet-guild")).to.equal(null);
  });
});

describe("/stop-music", () => {
  const stopMusicCommand = commands.find((command) => command.data.name === "stop-music");

  it("says so when no music is playing", async () => {
    const replies = [];

    await stopMusicCommand.execute({
      guild: { id: "quiet-guild" },
      reply: async (message) => replies.push(message),
    });

    expect(replies).to.deep.equal(["No music is playing."]);
  });

  it("has nothing to stop in a server that never played music", () => {
    expect(isMusicPlaying("quiet-guild")).to.equal(false);
    expect(stopMusic("quiet-guild")).to.equal(false);
  });
});
