import { describe, expect, it, vi } from 'vitest';
import type { CommandContext } from '../../src/commands/types.js';
import { showAvatar } from '../../src/modules/general/avatar.js';
import type { AvatarRef, Embed } from '../../src/platform/types.js';

const lena = '300000000000000001';
const global = 'https://fluxerusercontent.com/avatars/1/a.png?size=1024';
const server = 'https://fluxerusercontent.com/guilds/9/users/1/avatars/b.png?size=1024';

function setup(avatar: AvatarRef | null) {
  const replies: { content?: string; embeds?: Embed[] }[] = [];
  const platform = { avatar: vi.fn(async () => avatar) };
  const ctx = {
    guildId: '900000000000000001',
    platform,
    reply: vi.fn(async (out: { content?: string; embeds?: Embed[] }) => {
      replies.push(out);
      return '1';
    }),
  } as unknown as CommandContext;
  return { ctx, replies, platform };
}

describe('avatar command', () => {
  it('shows the global avatar in full size', async () => {
    const { ctx, replies, platform } = setup({ name: 'Lena', global, server: null });
    await showAvatar(ctx, lena);
    expect(platform.avatar).toHaveBeenCalledWith('900000000000000001', lena);
    const embeds = replies[0]?.embeds ?? [];
    expect(embeds).toHaveLength(1);
    expect(embeds[0]).toMatchObject({ title: 'Lena', url: global, imageUrl: global });
    expect(embeds[0]?.footer).toBeUndefined();
  });

  it('shows the server avatar first and the global one below', async () => {
    const { ctx, replies } = setup({ name: 'Lena', global, server });
    await showAvatar(ctx, lena);
    const embeds = replies[0]?.embeds ?? [];
    expect(embeds.map((embed) => embed.imageUrl)).toEqual([server, global]);
    expect(embeds.map((embed) => embed.footer)).toEqual(['Server avatar', 'Global avatar']);
  });

  it('says so when the user does not exist', async () => {
    const { ctx, replies } = setup(null);
    await showAvatar(ctx, lena);
    expect(replies[0]?.content).toBe("I can't find that user.");
  });
});
