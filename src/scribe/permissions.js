import { PermissionFlagsBits } from "discord.js";

// Commands that record people or read their sessions. Only the DM can use them.
export const DM_ONLY_COMMANDS = ["start-recording", "end-recording", "ask", "search"];

// The role that counts as the DM. Can be changed with DM_ROLE in .env.
export const DM_ROLE = process.env.DM_ROLE || "DM";

export const NOT_DM_MESSAGE = `🔒 Only someone with the "${DM_ROLE}" role can use this command.`;

export function needsDM(commandName) {
  return DM_ONLY_COMMANDS.includes(commandName);
}

// True if the member has the DM role. Server admins also count, so the server
// owner can't lock themselves out before making the role.
export function isDM(member) {
  if (!member) return false;
  if (member.permissions?.has?.(PermissionFlagsBits.Administrator)) return true;
  return Boolean(member.roles?.cache?.some((role) => role.name === DM_ROLE));
}