import { setTimeout as sleep } from 'node:timers/promises';
import { processUpdate } from './router.mjs';

export async function poll(state, telegram, signal) {
  while (!signal.aborted) {
    try {
      const updates = await telegram.request('getUpdates', { offset: state.data.offset, timeout: 30, allowed_updates: ['message'] });
      for (const update of updates) {
        if (update.update_id < state.data.offset) continue;
        await processUpdate(state, update, telegram);
        state.data.offset = update.update_id + 1;
        state.save();
      }
    } catch (error) {
      state.log('service', { time: new Date().toISOString(), error: error.message });
      if (!signal.aborted) await sleep(2000);
    }
  }
}
