import { createHash } from 'node:crypto';
import { loadAvatar } from '../../cards/avatar.js';
import { renderShip } from '../../cards/ship.js';
import { mention } from '../../commands/mentions.js';
import type { GuildContext } from '../../commands/types.js';
import type { MemberRef } from '../../platform/types.js';
import { escapeMarkdown } from '../../ui/format.js';
import type { Games } from './service.js';
import { shipCopy } from './ship-copy.js';

const USAGE = 15_000;
const RECENT = 50;

export type ShipTier = 'none' | 'low' | 'meh' | 'maybe' | 'good' | 'great' | 'perfect';

function digest(a: string, b: string): Buffer {
  const [low, high] = BigInt(a) <= BigInt(b) ? [a, b] : [b, a];
  return createHash('sha256').update(`ship:${low}:${high}`).digest();
}

export function shipScore(a: string, b: string): number {
  if (a === b) return 100;
  return digest(a, b).readUInt32BE(0) % 101;
}

export function shipPick(a: string, b: string, count: number): number {
  if (count <= 0) return 0;
  return digest(a, b).readUInt32BE(4) % count;
}

export function shipTier(percent: number): ShipTier {
  if (percent >= 100) return 'perfect';
  if (percent >= 90) return 'great';
  if (percent >= 70) return 'good';
  if (percent >= 50) return 'maybe';
  if (percent >= 30) return 'meh';
  if (percent >= 10) return 'low';
  return 'none';
}

const VOWELS = /[aeiouyäöüáéíóúàèìòùâêîôûåæø]/;

function letters(name: string): string {
  return [...name.normalize('NFC')].filter((char) => /\p{L}/u.test(char)).join('');
}

function head(word: string): string {
  const lower = word.toLowerCase();
  let at = 0;
  while (at < lower.length && !VOWELS.test(lower[at] ?? '')) at++;
  while (at < lower.length && VOWELS.test(lower[at] ?? '')) at++;
  return word.slice(0, Math.max(at, 2));
}

export function shipName(first: string, second: string): string {
  const a = letters(first) || [...first.trim()].slice(0, 4).join('');
  const b = letters(second) || [...second.trim()].slice(0, 4).join('');
  const start = head(a);
  const rest = b.slice(head(b).length);
  const end = rest.length >= 3 ? rest : b;
  const joined = `${start}${end}`.toLowerCase();
  return joined.charAt(0).toUpperCase() + joined.slice(1);
}

function displayName(member: MemberRef): string {
  return member.nick ?? member.user.displayName;
}

export class Ship {
  constructor(private readonly games: Games) {}

  async run(ctx: GuildContext, first?: string, second?: string): Promise<void> {
    const config = await this.games.config(ctx.guildId);
    if (!(await this.games.allowed(ctx, config.ship.enabled, shipCopy.name))) return;
    const author = ctx.message.author.id;
    const noise = (content: string) => ctx.reply({ content, deleteAfter: USAGE, mentionUsers: [] });

    let pair: [string, string];
    let best = false;
    if (first && second) pair = [first, second];
    else if (first) pair = [author, first];
    else {
      const match = await this.#bestMatch(ctx);
      if (!match) return void (await noise(shipCopy.alone));
      pair = [author, match];
      best = true;
    }

    const selfId = ctx.platform.selfId;
    if (pair.includes(selfId ?? '')) return void (await ctx.reply(shipCopy.maxwell(author)));

    const optedOut = await this.games.store.shipOptedOut(ctx.guildId, pair);
    if (optedOut.has(author)) return void (await noise(shipCopy.youOptedOut(ctx.prefix)));

    const members = await Promise.all(pair.map((id) => ctx.platform.member(ctx.guildId, id)));
    const [left, right] = members;
    if (!left || !right) return void (await noise(shipCopy.unknownMember));
    if (left.user.bot || right.user.bot) return void (await ctx.reply(shipCopy.bot(author)));
    for (const member of [left, right]) {
      if (optedOut.has(member.user.id)) {
        return void (await noise(shipCopy.optedOut(escapeMarkdown(displayName(member)))));
      }
    }

    const self = left.user.id === right.user.id;
    const percent = shipScore(left.user.id, right.user.id);
    const lines = self ? shipCopy.self : shipCopy.tiers[shipTier(percent)];
    const verdict = lines[shipPick(left.user.id, right.user.id, lines.length)] ?? '';
    const title = self ? displayName(left) : shipName(displayName(left), displayName(right));
    const content = best
      ? shipCopy.best(right.user.id)
      : `${mention.user(left.user.id)} + ${mention.user(right.user.id)}`;

    const missing = await ctx.platform
      .missingBotPermissions(ctx.guildId, ctx.message.channelId, ['AttachFiles'])
      .catch(() => ['AttachFiles']);
    if (missing.length === 0) {
      const card = await this.#card(ctx.guildId, left, right, percent, title, verdict).catch(
        (error) => {
          ctx.services.log.warn({ err: error, guild: ctx.guildId }, 'ship card failed');
          return null;
        },
      );
      if (card) {
        await ctx.reply({ content, files: [{ name: 'ship.png', data: card }], mentionUsers: [] });
        return;
      }
    }
    await ctx.reply({
      content: `${content}\n${shipCopy.plain(escapeMarkdown(title), percent, verdict)}`,
      mentionUsers: [],
    });
  }

  async #bestMatch(ctx: GuildContext): Promise<string | null> {
    const author = ctx.message.author.id;
    const recent = await ctx.platform.recentMessages(ctx.message.channelId, RECENT).catch(() => []);
    const candidates = [
      ...new Set(
        recent
          .filter((message) => !message.author.bot && !message.fromWebhook)
          .map((message) => message.author.id)
          .filter((id) => id !== author && id !== ctx.platform.selfId),
      ),
    ];
    const optedOut = await this.games.store.shipOptedOut(ctx.guildId, candidates);
    let best: { id: string; score: number } | null = null;
    for (const id of candidates) {
      if (optedOut.has(id)) continue;
      const score = shipScore(author, id);
      if (!best || score > best.score) best = { id, score };
    }
    return best?.id ?? null;
  }

  async #card(
    guildId: string,
    left: MemberRef,
    right: MemberRef,
    percent: number,
    title: string,
    verdict: string,
  ): Promise<Uint8Array> {
    const style = await this.games.services.cards.forGuild(guildId);
    const [leftAvatar, rightAvatar] = await Promise.all(
      [left, right].map((member) =>
        loadAvatar(member.user.avatarUrl, displayName(member), style.theme),
      ),
    );
    if (!leftAvatar || !rightAvatar) throw new Error('avatar missing');
    return renderShip({
      left: { name: displayName(left), avatar: leftAvatar },
      right: { name: displayName(right), avatar: rightAvatar },
      percent,
      title,
      verdict,
      style,
    });
  }

  async toggle(ctx: GuildContext, on: boolean): Promise<void> {
    await this.games.store.setShip(ctx.guildId, ctx.message.author.id, on);
    await ctx.reply(on ? shipCopy.on : shipCopy.off(ctx.prefix));
  }
}
