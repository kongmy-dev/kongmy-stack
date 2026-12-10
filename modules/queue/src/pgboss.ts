/**
 * Queue implementation via pg-boss
 *
 * Handles two lanes:
 * 1. PostgreSQL server (via connection string)
 * 2. PGlite embedded (via instance or connection string)
 *
 * ADR-0012: PGlite lane uses pg-boss (Spike A verified conformance)
 * Versions: pg-boss v12.26.0, @electric-sql/pglite v0.5.4
 *
 * Key architecture:
 * - pg-boss's built-in fromPglite() adapter handles PGlite wiring
 * - Queue.name = pg-boss queue name (auto-created on first send/work)
 * - Job.id = pg-boss job ID (UUID or similar; prefixed per product needs)
 * - State vocabulary from pg-boss: created|active|completed|failed|retry|cancelled|expired
 * - Retry semantics: retryLimit applies to attempt count (1 initial + N retries)
 *
 * Caveats (ADR-0012, Implementation Notes section):
 * - PGlite is single-writer; concurrent writers to same database are unsafe
 * - Polling interval: 100-1000ms for embedded (battery/CPU), 1000-5000ms for server
 * - Restart durability: on process restart, jobs in-flight resume (via pg-boss schema)
 * - Scheduler stability: pg-boss background maintenance is transparent
 *
 * @see docs/adr/0012-queue-pglite-lane.md
 * @see tests/conformance.test.ts
 */

import { PgBoss, fromPglite } from 'pg-boss'
import type { JobWithMetadata, SchedulingOptions, SendOptions } from 'pg-boss'
import type {
  EnqueueOptions,
  Job,
  JobHandler,
  JobPayload,
  Queue,
  ScheduleOptions,
  WorkOptions,
} from './queue.js'

/**
 * PgBoss configuration input
 * Can accept either:
 * 1. Connection string (PG or PGlite)
 * 2. PGlite instance
 */
export interface PgBossConfig {
  connectionString?: string
  pglite?: object // PGlite instance
  newJobCheckInterval?: number // polling interval in ms for job checks (pg-boss api)
}

/**
 * Create a pg-boss Queue implementation
 *
 * @param config - Connection config or PGlite instance
 * @returns Queue instance
 *
 * Usage (server PG):
 *   const q = await pgbossQueue({connectionString: process.env.DATABASE_URL});
 *
 * Usage (PGlite in-memory):
 *   const q = await pgbossQueue({pglite: new PGlite()});
 *
 * Usage (PGlite file-backed):
 *   const q = await pgbossQueue({pglite: new PGlite("file://./queue.db")});
 */
export async function pgbossQueue(
  config: PgBossConfig,
  /** internal: helpers that construct the PGlite instance own its lifecycle */
  ownsPglite = false
): Promise<Queue> {
  // Build pg-boss config based on input
  interface BossConstructorOptions {
    db?: object
    connectionString?: string
    newJobCheckInterval?: number
  }
  const bossConfig: BossConstructorOptions = {}

  if (config.pglite) {
    // PGlite instance provided
    // Per ADR-0012 spike: fromPglite() is async and returns the db adapter
    const db = await fromPglite(config.pglite as unknown as Parameters<typeof fromPglite>[0])
    ;(bossConfig as Record<string, unknown>).db = db
  } else if (config.connectionString) {
    // Connection string (server PG)
    bossConfig.connectionString = config.connectionString
  } else {
    throw new Error('pgbossQueue: must provide either connectionString or pglite instance')
  }

  // Apply polling interval if specified
  if (config.newJobCheckInterval !== undefined) {
    bossConfig.newJobCheckInterval = config.newJobCheckInterval
  }

  // Create and start pg-boss instance
  // pg-boss types are loose; cast to any to work around type mismatches
  // Runtime behavior is proven by spike conformance suite
  const boss = new PgBoss(bossConfig as unknown as ConstructorParameters<typeof PgBoss>[0])
  await boss.start()

  // Implement Queue interface
  return {
    async enqueue<T extends JobPayload = JobPayload>(
      name: string,
      payload: T,
      options?: EnqueueOptions
    ): Promise<string> {
      // Retry policy rides the send, per job. createQueue is ON CONFLICT DO NOTHING, so a queue
      // policy set there is ignored whenever work() or an earlier send created the queue first,
      // and every job silently gets pg-boss's default of 2 retries.
      // Units: pg-boss retryDelay and numeric startAfter are SECONDS.
      const sendOptions: Partial<SendOptions> = {}
      if (options?.retryLimit !== undefined) {
        sendOptions.retryLimit = options.retryLimit
      }
      if (options?.retryDelay !== undefined) {
        sendOptions.retryDelay = options.retryDelay
      }
      if (options?.startAfter !== undefined) {
        // number = delay in seconds; ISO string = absolute time (pass as Date)
        sendOptions.startAfter =
          typeof options.startAfter === 'number' ? options.startAfter : new Date(options.startAfter)
      }
      if (options?.priority !== undefined) {
        sendOptions.priority = options.priority
      }

      // Idempotent; an error here is real (pg-boss rejects a name with a colon, for one).
      await boss.createQueue(name)

      // Enqueue and return job ID (per spike: boss.send signature)
      const jobId = await boss.send(name, payload, sendOptions)
      if (!jobId) {
        throw new Error(`Failed to enqueue job on queue ${name}`)
      }
      return jobId
    },

    async work<T extends JobPayload = JobPayload>(
      name: string,
      handler: JobHandler<T>,
      options?: WorkOptions
    ): Promise<string> {
      await boss.createQueue(name)

      // pg-boss takes polling as seconds and rejects anything under 500ms. Reject a too-fast
      // interval here rather than letting it be silently ignored or clamped: an option the caller
      // set and the lane quietly dropped is worse than an error.
      if (options?.pollIntervalMs !== undefined && options.pollIntervalMs < 500) {
        throw new Error(
          `pollIntervalMs must be >= 500 on the Postgres lanes, got ${options.pollIntervalMs}`
        )
      }
      if (
        options?.concurrency !== undefined &&
        (!Number.isInteger(options.concurrency) || options.concurrency < 1)
      ) {
        throw new Error(`concurrency must be an integer >= 1, got ${options.concurrency}`)
      }

      // `includeMetadata: true` must stay a literal type: pg-boss keys a conditional type off it to
      // decide whether the handler receives JobWithMetadata or plain Job. Widening this to
      // Record<string, unknown> silently selects the wrong branch.
      const workOptions: {
        includeMetadata: true
        batchSize: number
        pollingIntervalSeconds?: number
        localConcurrency?: number
      } = { includeMetadata: true, batchSize: 1 }

      if (options?.pollIntervalMs !== undefined) {
        workOptions.pollingIntervalSeconds = options.pollIntervalMs / 1000
      }
      if (options?.concurrency !== undefined) {
        // pg-boss v12 spawns N independent workers per queue for this.
        workOptions.localConcurrency = options.concurrency
      }

      // pg-boss v12 work() delivers a BATCH: the handler receives Job<T>[]
      // (batchSize defaults to 1). includeMetadata gives us the real
      // retryCount/state/timestamps — without it those fields don't exist.
      //
      // Iterate the whole batch. Resolving this callback completes EVERY job pg-boss handed us, so
      // reading only [0] would mark the rest done without ever running them — verified: batchSize 5
      // delivered 1 job to the handler and completed all 5. That made `batchSize: 1` the only thing
      // standing between this wrapper and silent job loss.
      return boss.work(name, workOptions, async (pgbossJobs: JobWithMetadata<T>[]) => {
        for (const pgbossJob of pgbossJobs) {
          const job: Job<T> = {
            id: pgbossJob.id,
            name: pgbossJob.name,
            data: pgbossJob.data,
            attempt_number: pgbossJob.retryCount + 1,
            retry_limit: pgbossJob.retryLimit,
            created_on: pgbossJob.createdOn.toISOString(),
            started_on: pgbossJob.startedOn?.toISOString() ?? null,
            state: pgbossJob.state,
          }

          await handler(job)
        }
      })
    },

    async unsubscribe(name: string): Promise<void> {
      try {
        await boss.offWork(name)
      } catch {
        // Silently ignore if already unsubscribed
      }
    },

    async schedule<T extends JobPayload = JobPayload>(
      name: string,
      payload: T,
      options: ScheduleOptions
    ): Promise<string> {
      await boss.createQueue(name)

      // Build schedule options - pg-boss supports cronPattern
      const scheduleOptions: Record<string, unknown> = {
        cronPattern: options.cron,
      }

      if (options.timezone) {
        scheduleOptions.timezone = options.timezone
      }

      // Per spike: boss.schedule(queueName, payload, options)
      // Cast payload and options to work around pg-boss type issues
      const scheduleId = await (
        boss.schedule as unknown as (
          name: string,
          payload: unknown,
          options: Record<string, unknown>
        ) => Promise<string>
      )(name, payload, scheduleOptions)

      return scheduleId ?? `schedule_${name}_${Date.now()}`
    },

    async cancelSchedule(scheduleId: string): Promise<void> {
      // pg-boss unschedule API is limited; best-effort only
      try {
        await boss.unschedule(scheduleId)
      } catch {
        // Silently fail; schedule cancellation is best-effort
      }
    },

    async stop(): Promise<void> {
      // No offWork() first: it waits for the active handler with no timeout, so one stuck job
      // hung shutdown forever. boss.stop() takes workers off itself and bounds the wait.

      // Fully drain before returning: without wait:true, pg-boss's poll loop
      // can fire after PGlite teardown — an async error AFTER the test run,
      // which bun test rightly reports as a dirty exit (observed as code 99).
      await boss.stop({ graceful: true, timeout: 10_000 })

      // Close a PGlite instance we created ourselves (helpers); never close
      // a caller-provided one.
      if (config.pglite && ownsPglite) {
        const closable = config.pglite as { close?: () => Promise<void> }
        await closable.close?.()
      }
    },
  }
}

/**
 * Helper: create a Queue for PGlite file-backed database
 *
 * Usage:
 *   const q = await pgbossQueueFile("./queue.db");
 *   await q.enqueue("task", {data: "value"});
 */
export async function pgbossQueueFile(filePath: string): Promise<Queue> {
  // Import PGlite dynamically to avoid hard dependency
  const { PGlite } = await import('@electric-sql/pglite')
  const pglite = new PGlite(`file://${filePath}`)

  // Recommended polling for file-backed: 500ms (balance latency vs file I/O)
  return pgbossQueue(
    {
      pglite,
      newJobCheckInterval: 500,
    },
    true
  )
}

/**
 * Helper: create a Queue for PGlite in-memory
 *
 * Usage:
 *   const q = await pgbossQueueMemory();
 *   await q.enqueue("task", {data: "value"});
 *
 * Note: jobs do NOT persist across process restart (by design)
 */
export async function pgbossQueueMemory(): Promise<Queue> {
  // Import PGlite dynamically to avoid hard dependency
  const { PGlite } = await import('@electric-sql/pglite')
  const pglite = new PGlite()

  // Recommended polling for in-memory: 100ms (low latency, minimal battery drain)
  return pgbossQueue(
    {
      pglite,
      newJobCheckInterval: 100,
    },
    true
  )
}
