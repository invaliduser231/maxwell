import {
  type birthdaysConfig,
  celebratedOn,
  isoDate,
  nextBirthday,
} from '@maxwell/core/modules/birthdays';
import type { BirthdayStore } from '@maxwell/core/stores/birthdays';
import { userId as parseUserId } from '../../commands/mentions.js';
import type { Command, GuildContext } from '../../commands/types.js';
import type { ModuleContext } from '../../runtime/module.js';
import { lines } from '../../ui/format.js';
import { chunk } from '../../ui/paginator.js';
import { palette } from '../../ui/palette.js';
import { audit, birthdayDate, copy } from './copy.js';
import { parseBirthday } from './parse.js';
import type { BirthdayParty } from './party.js';

const LIST_SIZE = 30;

type Ctx = ModuleContext<typeof birthdaysConfig>;

export function birthdayCommands(ctx: Ctx, store: BirthdayStore, party: BirthdayParty): Command[] {
  async function save(command: GuildContext, input: string): Promise<void> {
    const parsed = parseBirthday(input);
    if (parsed === 'ambiguous') {
      await command.reply(copy.ambiguous(command.prefix));
      return;
    }
    if (!parsed) {
      await command.reply(copy.invalid(command.prefix));
      return;
    }
    const config = await ctx.config(command.guildId);
    const required = config.requiredRoleIds;
    if (required.length > 0 && !command.message.memberRoles.some((id) => required.includes(id))) {
      await command.reply({ content: copy.notAllowed(required), mentionRoles: [] });
      return;
    }
    const local = await party.today(command.guildId);
    const today = celebratedOn(local).some(
      (entry) => entry.month === parsed.month && entry.day === parsed.day,
    );
    await store.set(
      command.guildId,
      command.message.author.id,
      parsed,
      today ? isoDate(local) : null,
    );
    await command.reply(today ? copy.savedToday(parsed) : copy.saved(parsed));
  }

  const remove: Command = {
    name: 'remove',
    aliases: ['delete', 'clear'],
    description: copy.commands.remove,
    guildOnly: true,
    args: [{ name: 'member', type: 'word', optional: true }],
    examples: ['birthday remove', 'birthday remove @member'],
    async run(command) {
      const author = command.message.author.id;
      const raw = command.args.string('member');
      const target = raw ? parseUserId(raw) : author;
      if (!target) {
        await command.reply(copy.staffOnly);
        return;
      }
      if (target !== author) {
        const staff = await command.platform
          .hasPermissions(command.guildId, author, null, ['ModerateMembers'])
          .catch(() => false);
        if (!staff) {
          await command.reply(copy.staffOnly);
          return;
        }
      }
      if (!(await store.remove(command.guildId, target))) {
        await command.reply(copy.nothingToRemove);
        return;
      }
      if (target === author) {
        await command.reply(copy.removed);
        return;
      }
      await ctx.record(command.guildId, { id: author }, 'remove', audit.removed, {
        before: { userId: target },
      });
      await command.reply({ content: copy.removedOther(target), mentionUsers: [] });
    },
  };

  const birthday: Command = {
    name: 'birthday',
    aliases: ['bday'],
    description: copy.commands.birthday,
    guildOnly: true,
    cooldown: 5_000,
    args: [{ name: 'date', type: 'text', optional: true }],
    examples: ['birthday 14.03', 'birthday March 14', 'birthday'],
    subcommands: [remove],
    async run(command) {
      const input = command.args.string('date')?.trim();
      if (input) {
        await save(command, input);
        return;
      }
      const saved = await store.get(command.guildId, command.message.author.id);
      await command.reply(saved ? copy.yours(saved) : copy.none(command.prefix));
    },
  };

  const birthdays: Command = {
    name: 'birthdays',
    aliases: ['bdays'],
    description: copy.commands.birthdays,
    guildOnly: true,
    cooldown: 5_000,
    async run(command) {
      const entries = await store.all(command.guildId);
      if (entries.length === 0) {
        await command.reply(
          command.services.voice.empty('birthdays.list', copy.empty(command.prefix), command.seed),
        );
        return;
      }
      const local = await party.today(command.guildId);
      const upcoming = entries
        .map((entry) => ({ ...entry, next: nextBirthday(entry, local) }))
        .sort((a, b) => a.next.days - b.next.days || a.userId.localeCompare(b.userId))
        .slice(0, LIST_SIZE);
      const when = (days: number) =>
        days === 0 ? copy.today : days === 1 ? copy.tomorrow : copy.inDays(days);
      const pages = chunk(upcoming, 15).map((group) => ({
        color: palette.north,
        title: copy.listTitle,
        description: lines(
          ...group.map((entry) =>
            copy.listLine(`**${birthdayDate(entry)}**, ${when(entry.next.days)}`, entry.userId),
          ),
        ),
      }));
      await command.services.pages.send(command, pages);
    },
  };

  return [birthday, birthdays];
}
