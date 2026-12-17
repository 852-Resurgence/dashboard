import env from '../../config/env.js';
import logger from '../../logger.js';
import { checkCitizenRequirements } from '../../services/citizen.js';

export default async function messageReactionAdd(reaction, user) {
  const { message } = reaction;
  if (user.bot || message.guildId !== env.discord.guildId) return;
  if (message.channelId !== env.discord.channels.rules || message.id !== env.discord.rulesMessageId) return;

  try {
    const member = await message.guild.members.fetch(user.id);
    await checkCitizenRequirements(member, { reactionAdded: true });
  } catch (err) {
    logger.error(`Could not fetch reacting member ${user.id}: ${err.message}`);
  }
}
