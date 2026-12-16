import definition from '@maxwell/core/modules/birthdays';
import { BirthdayStore } from '@maxwell/core/stores/birthdays';
import { defineBotModule } from '../../runtime/module.js';
import { nextSlot } from '../insights/recurring.js';
import { birthdayCommands } from './commands.js';
import { BirthdayParty } from './party.js';

const TICK = 10 * 60_000;

function text(value: unknown): string | null {
  return typeof value === 'string' && /^\d{1,21}$/.test(value) ? value : null;
}

export default defineBotModule({
  definition,
  setup(ctx) {
    const { services } = ctx;
    const { log } = services;
    const store = new BirthdayStore(services.sql);
    const party = new BirthdayParty(ctx, store);
    const scheduleTick = () => ctx.schedule('tick', nextSlot('birthdays.tick', TICK));

    ctx.job('tick', async () => {
      try {
        const celebrated = await party.tick();
        if (celebrated > 0) log.info({ celebrated }, 'birthdays celebrated');
      } finally {
        await scheduleTick();
      }
    });

    ctx.job('unrole', async (job) => {
      const userId = text(job.payload.userId);
      const roleId = text(job.payload.roleId);
      if (!job.guildId || !userId || !roleId) return;
      await party.unrole(job.guildId, userId, roleId);
    });

    ctx.on('memberLeave', ({ guildId, userId }) => store.remove(guildId, userId).then(() => {}), {
      always: true,
    });
    ctx.on('ready', () => scheduleTick().then(() => {}), { always: true });

    ctx.privacy({
      export: async (guildId, userId) => {
        const saved = await store.get(guildId, userId);
        return saved ? { birthday: { month: saved.month, day: saved.day } } : null;
      },
      forget: (guildId, userId) => store.remove(guildId, userId).then(() => {}),
    });

    return birthdayCommands(ctx, store, party);
  },
});
