import { Client, GatewayIntentBits, Partials, Collection } from "discord.js";
import { loadEvents } from "./helpers";
import path from "path";

const TOKEN = process.env.TOKEN;

// The bot no longer reads chat messages, so it doesn't ask Discord for them.
const { Guilds, GuildMembers, GuildVoiceStates } = GatewayIntentBits;
const { User, Message, GuildMember, ThreadMember } = Partials;

const client = new Client({
  intents: [Guilds, GuildMembers, GuildVoiceStates],
  partials: [User, Message, GuildMember, ThreadMember],
});

client.events = new Collection();

loadEvents(client, path.join(__dirname, "events"));

client.login(TOKEN);
