import type { Command, CommandContext } from '../../commands/types.js';
import type { Embed } from '../../platform/types.js';
import { palette } from '../../ui/palette.js';
import { copy } from './copy.js';

export async function showAvatar(ctx: CommandContext, target: string): Promise<void> {
  const avatar = await ctx.platform.avatar(ctx.guildId, target);
  if (!avatar) {
    await ctx.reply({ content: copy.avatar.unknown, deleteAfter: 15_000 });
    return;
  }
  const main = avatar.server ?? avatar.global;
  const embeds: Embed[] = [
    {
      color: palette.north,
      title: avatar.name,
      url: main,
      imageUrl: main,
      footer: avatar.server ? copy.avatar.server : undefined,
    },
  ];
  if (avatar.server) {
    embeds.push({
      color: palette.north,
      url: avatar.global,
      imageUrl: avatar.global,
      footer: copy.avatar.global,
    });
  }
  await ctx.reply({ embeds });
}

export const avatarCommand: Command = {
  name: 'avatar',
  aliases: ['av', 'pfp'],
  description: copy.commands.avatar,
  cooldown: 3_000,
  args: [{ name: 'user', type: 'user', optional: true }],
  examples: ['avatar', 'avatar @alex'],
  run: (ctx) => showAvatar(ctx, ctx.args.string('user') ?? ctx.message.author.id),
};
