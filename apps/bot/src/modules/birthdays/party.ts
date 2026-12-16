import {
  type BirthdaysConfig,
  type birthdaysConfig,
  celebratedOn,
  isoDate,
  localNow,
} from '@maxwell/core/modules/birthdays';
import { generalConfig } from '@maxwell/core/modules/general';
import type { BirthdayStore } from '@maxwell/core/stores/birthdays';
import { mention } from '../../commands/mentions.js';
import { inGuild, locale } from '../../i18n/language.js';
import type { MemberRef } from '../../platform/types.js';
import type { ModuleContext } from '../../runtime/module.js';
import { escapeMarkdown } from '../../ui/format.js';
import { render } from '../welcome/template.js';
import { reasons } from './copy.js';

type Ctx = ModuleContext<typeof birthdaysConfig>;

export const ROLE_HOURS = 24;
const PER_MESSAGE = 20;

export function unroleKey(guildId: string, userId: string, today: string): string {
  return `birthdays.unrole:${guildId}:${userId}:${today}`;
}

function list(items: readonly string[]): string {
  return new Intl.ListFormat(locale(), { type: 'conjunction' }).format(items);
}

export function wishes(template: string, members: readonly MemberRef[], server: string): string {
  return render(template, {
    user: list(members.map((member) => mention.user(member.user.id))),
    name: list(members.map((member) => escapeMarkdown(member.nick ?? member.user.displayName))),
    server: escapeMarkdown(server),
  }).slice(0, 2000);
}

export class BirthdayParty {
  constructor(
    private readonly ctx: Ctx,
    private readonly store: BirthdayStore,
  ) {}

  async tick(now = new Date()): Promise<number> {
    const { platform, log } = this.ctx.services;
    const saved = new Set(await this.store.guilds());
    let celebrated = 0;
    for (const guildId of platform.guildIds()) {
      if (!saved.has(guildId)) continue;
      celebrated += await this.celebrate(guildId, now).catch((error) => {
        log.warn({ err: error, guild: guildId }, 'birthdays failed');
        return 0;
      });
    }
    return celebrated;
  }

  async today(guildId: string, now = new Date()) {
    const general = await this.ctx.services.settings.config(guildId, 'general', generalConfig);
    return localNow(now, general.timezone);
  }

  async celebrate(guildId: string, now = new Date()): Promise<number> {
    if (!(await this.ctx.enabled(guildId))) return 0;
    const config = await this.ctx.config(guildId);
    if (!config.channelId && !config.roleId) return 0;
    const local = await this.today(guildId, now);
    if (local.hour < config.hour) return 0;
    const today = isoDate(local);
    const due = await this.store.due(guildId, celebratedOn(local), today);
    if (due.length === 0) return 0;
    await this.store.celebrate(guildId, due, today);

    const members = await this.#members(guildId, due, config);
    if (members.length === 0) return 0;
    if (config.roleId) await this.#grant(guildId, members, config.roleId, today, now);
    if (config.channelId) await inGuild(guildId, () => this.#announce(guildId, members, config));
    return members.length;
  }

  async #members(
    guildId: string,
    userIds: readonly string[],
    config: BirthdaysConfig,
  ): Promise<MemberRef[]> {
    const { platform } = this.ctx.services;
    const members: MemberRef[] = [];
    for (const userId of userIds) {
      if ((await platform.isMember(guildId, userId)) === false) {
        await this.store.remove(guildId, userId);
        continue;
      }
      const member = await platform.member(guildId, userId);
      if (!member || member.user.bot) continue;
      const required = config.requiredRoleIds;
      if (required.length > 0 && !member.roles.some((id) => required.includes(id))) continue;
      members.push(member);
    }
    return members;
  }

  async #grant(
    guildId: string,
    members: readonly MemberRef[],
    roleId: string,
    today: string,
    now: Date,
  ): Promise<void> {
    const { platform, log } = this.ctx.services;
    for (const member of members) {
      const userId = member.user.id;
      if (member.roles.includes(roleId)) continue;
      try {
        await platform.addRole(guildId, userId, roleId, reasons.birthday);
      } catch (error) {
        log.warn({ err: error, guild: guildId }, 'birthday role could not be added');
        return;
      }
      await this.ctx.schedule('unrole', {
        guildId,
        payload: { userId, roleId },
        runAt: new Date(now.getTime() + ROLE_HOURS * 3_600_000),
        dedupeKey: unroleKey(guildId, userId, today),
      });
    }
  }

  async #announce(
    guildId: string,
    members: readonly MemberRef[],
    config: BirthdaysConfig,
  ): Promise<void> {
    const { platform, log } = this.ctx.services;
    const channelId = config.channelId;
    if (!channelId || !config.message.trim()) return;
    const missing = await platform
      .missingBotPermissions(guildId, channelId, ['ViewChannel', 'SendMessages'])
      .catch(() => null);
    if (!missing || missing.length > 0) {
      log.warn({ guild: guildId, channel: channelId }, 'birthday channel not writable');
      return;
    }
    const server = (await platform.guild(guildId))?.name ?? '';
    for (let start = 0; start < members.length; start += PER_MESSAGE) {
      const group = members.slice(start, start + PER_MESSAGE);
      await platform
        .send(channelId, {
          content: wishes(config.message, group, server),
          mentionUsers: config.ping ? group.map((member) => member.user.id) : [],
        })
        .catch((error) =>
          log.warn({ err: error, guild: guildId, channel: channelId }, 'birthday send failed'),
        );
    }
  }

  async unrole(guildId: string, userId: string, roleId: string): Promise<void> {
    await this.ctx.services.platform
      .removeRole(guildId, userId, roleId, reasons.over)
      .catch((error) =>
        this.ctx.services.log.debug({ err: error, guild: guildId }, 'birthday role not removed'),
      );
  }
}
