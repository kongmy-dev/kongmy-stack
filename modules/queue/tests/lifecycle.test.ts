import { describe, expect, it } from 'bun:test';
import { pgbossQueueMemory } from '../src/pgboss.ts';

const TIMEOUT_MS = 60_000;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('queue lifecycle', () => {
  it(
    'applies retryLimit even when work() created the queue first',
    async () => {
      const queue = await pgbossQueueMemory();
      try {
        const name = `retry-after-work-${Date.now()}`;
        let attempts = 0;
        await queue.work(
          name,
          async () => {
            attempts++;
            throw new Error('always fails');
          },
          { pollIntervalMs: 500 }
        );
        await queue.enqueue(name, {}, { retryLimit: 4, retryDelaySeconds: 1 });

        const deadline = Date.now() + 20_000;
        while (attempts < 5 && Date.now() < deadline) await sleep(250);
        await sleep(2_500);
        expect(attempts).toBe(5);
      } finally {
        await queue.stop();
      }
    },
    TIMEOUT_MS
  );

  it(
    'runs a job once when no retryLimit is given',
    async () => {
      const queue = await pgbossQueueMemory();
      try {
        const name = `no-retry-${Date.now()}`;
        let attempts = 0;
        await queue.work(
          name,
          async () => {
            attempts++;
            throw new Error('always fails');
          },
          { pollIntervalMs: 500 }
        );
        await queue.enqueue(name, {});
        await sleep(5_000);
        expect(attempts).toBe(1);
      } finally {
        await queue.stop();
      }
    },
    TIMEOUT_MS
  );

  it(
    'stop() returns within its timeout while a handler never settles',
    async () => {
      const queue = await pgbossQueueMemory();
      const name = `stuck-${Date.now()}`;
      let started = false;
      await queue.work(
        name,
        async () => {
          started = true;
          await new Promise(() => {});
        },
        { pollIntervalMs: 500 }
      );
      await queue.enqueue(name, {});
      while (!started) await sleep(100);

      const outcome = await Promise.race([
        queue.stop().then(() => 'stopped'),
        sleep(20_000).then(() => 'hung')
      ]);
      expect(outcome).toBe('stopped');
    },
    TIMEOUT_MS
  );
});
