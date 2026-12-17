import { channelLink, messageLink, ReactionType, RESTJSONErrorCodes } from 'discord.js';
import env from '../config/env.js';
import { getDb } from '../db/client.js';
import logger from '../logger.js';

export const MIN_INTRO_LENGTH = 160;

const introUrl = channelLink(env.discord.channels.intro, env.discord.guildId);
const rulesUrl = messageLink(env.discord.channels.rules, env.discord.rulesMessageId, env.discord.guildId);
export const introductionStep = `Post an introduction of at least ${MIN_INTRO_LENGTH} characters in [introductions](${introUrl}).`;
export const reactionStep = `React to [this message](${rulesUrl}) to show you have read the server rules.`;

export async function sendTemporaryNotice(channel, memberId, content) {
  const notice = await channel.send(`<@${memberId}> ${content}`);
  setTimeout(() => notice.delete().catch(() => {}), 15000).unref();
}

async function remind(member, step) {
  const content = `One step remains before you can access the rest of the server. ${step}`;
  try {
    await member.send(content);
  } catch (err) {
    logger.warn(`Could not DM ${member.id}: ${err.message}`);
    const channel = await member.guild.channels.fetch(env.discord.channels.intro);
    await sendTemporaryNotice(channel, member.id, content);
  }
}

async function hasIntroduction(member) {
  const intro = getDb().prepare(`
    SELECT message_id FROM member_introductions
    WHERE discord_id = ? AND is_current = 1 AND submitted_at >= datetime(?, 'unixepoch')
  `).get(member.id, Math.floor(member.joinedTimestamp / 1000));
  if (!intro) return false;
  if (!intro.message_id) return true; // Introductions recorded before message IDs were stored.

  const channel = await member.guild.channels.fetch(env.discord.channels.intro);
  try {
    const message = await channel.messages.fetch({ message: intro.message_id, force: true });
    return message.author.id === member.id && message.content.length >= MIN_INTRO_LENGTH;
  } catch (err) {
    if (err.code === RESTJSONErrorCodes.UnknownMessage) return false;
    throw err;
  }
}

async function hasReaction(member) {
  const channel = await member.guild.channels.fetch(env.discord.channels.rules);
  const message = await channel.messages.fetch({ message: env.discord.rulesMessageId, force: true });

  // Discord lists reactors in ID order. Start just before this member to avoid paging through the guild.
  const after = (BigInt(member.id) - 1n).toString();
  for (const reaction of message.reactions.cache.values()) {
    const types = [ReactionType.Normal];
    if (reaction.countDetails.burst) types.push(ReactionType.Burst);
    for (const type of types) {
      const users = await reaction.users.fetch({ after, limit: 1, type });
      if (users.has(member.id)) return true;
    }
  }
  return false;
}

// When events overlap, only the latest check should send a reminder or start a grant.
const pendingChecks = new Map();

export async function checkCitizenRequirements(member, { reactionAdded = false } = {}) {
  const { id, roles } = member;
  if (member.user.bot || roles.cache.has(env.ranks.citizen) || pendingChecks.get(id)?.granting) return;

  const check = { granting: false };
  pendingChecks.set(id, check);
  try {
    const complete = reactionAdded ? await hasIntroduction(member) : await hasReaction(member);
    if (pendingChecks.get(id) !== check || roles.cache.has(env.ranks.citizen)) return;

    if (!complete) {
      await remind(member, reactionAdded ? introductionStep : reactionStep);
      return;
    }

    check.granting = true;
    await roles.add(env.ranks.citizen);
    logger.info(`Citizen role granted to ${member.user.username} (${id})`);
  } catch (err) {
    logger.error(`Citizen onboarding failed for ${id}: ${err.message}`);
  } finally {
    if (pendingChecks.get(id) === check) pendingChecks.delete(id);
  }
}
