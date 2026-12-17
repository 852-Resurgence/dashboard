import { parseLevelUpMessage, upsertLevel } from '../../services/levels.js';
import {
  checkCitizenRequirements,
  MIN_INTRO_LENGTH,
  sendTemporaryNotice,
} from '../../services/citizen.js';
import { getDb } from '../../db/client.js';
import logger from '../../logger.js';
import env from '../../config/env.js';

export default async function messageCreate(message) {
  if (!message.guild || !message.author || !message.member) return;

  // ── Arcane level-up parsing ───────────────────────────────────
  if (message.channel.id === env.discord.channels.levelUp && message.author.bot) {
    const mentionedUser = message.mentions.users.first();
    if (!mentionedUser) return;

    const parsed = parseLevelUpMessage(
      message.content,
      mentionedUser.id,
      mentionedUser.username
    );

    if (parsed) {
      upsertLevel(parsed);
      logger.info(`Level-up recorded: ${parsed.username} (${parsed.discordId}) -> level ${parsed.level}`);
    }
    return;
  }

  // ── Introduction validation ───────────────────────────────────
  if (message.guild.id === env.discord.guildId && message.channel.id === env.discord.channels.intro) {
    if (message.author.bot) return;

    if (message.content.length < MIN_INTRO_LENGTH) {
      await message.delete();
      await sendTemporaryNotice(
        message.channel, message.author.id,
        `Introductions must be at least ${MIN_INTRO_LENGTH} characters long.`
      );
      logger.info(
        `Rejected introduction from ${message.author.username} — too short (${message.content.length} chars)`
      );
      return;
    }

    const db = getDb();
    db.prepare(`
      UPDATE member_introductions SET is_current = 0
      WHERE discord_id = ? AND is_current = 1
    `).run(message.author.id);

    db.prepare(`
      INSERT INTO member_introductions (discord_id, username, content, message_id)
      VALUES (?, ?, ?, ?)
    `).run(message.author.id, message.author.username, message.content, message.id);

    if (message.member.roles.cache.has(env.ranks.citizen)) {
      logger.info(`Re-introduction recorded for ${message.author.username} (${message.author.id})`);
      return;
    }

    await checkCitizenRequirements(message.member);
  }
}
