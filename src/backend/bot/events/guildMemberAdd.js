import { dmUser } from '../../services/discord.js';
import { introductionStep, reactionStep } from '../../services/citizen.js';
import { upsertMemberFromGuildMember } from '../../services/memberCache.js';
import logger from '../../logger.js';

export default async function guildMemberAdd(member) {
  upsertMemberFromGuildMember(member);

  await dmUser(
    member.id,
    'Welcome to **852 Resurgence**! ' +
    'To get access to the rest of the server, complete both steps in either order.\n\n' +
    `- ${reactionStep}\n- ${introductionStep}`
  );

  logger.info(`New member joined and cached: ${member.displayName ?? member.user.username} (${member.id})`);
}
