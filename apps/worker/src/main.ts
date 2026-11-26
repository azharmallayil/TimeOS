import { createSupabaseAdmin } from '@timeos/database';
import { Worker } from 'bullmq';
import IORedis from 'ioredis';
import { loadWorkerConfig } from './config';
import { Logger } from './logger';
import { AttendanceWorkerService, type RecalculateJobPayload } from './processor.service';
import { SupabaseAttendanceRepository } from './repository/supabase-attendance.repository';

const logger = new Logger('Worker');

async function bootstrap(): Promise<void> {
  const config = loadWorkerConfig();
  logger.info('TimeOS Worker starting...', {
    queue: config.ATTENDANCE_QUEUE_NAME,
    hasSupabase: Boolean(config.SUPABASE_URL && config.SUPABASE_SERVICE_ROLE_KEY),
    hasRedis: Boolean(config.REDIS_URL),
  });

  if (!config.SUPABASE_URL || !config.SUPABASE_SERVICE_ROLE_KEY) {
    logger.warn(
      'SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY missing; attendance processor waiting in idle mode.',
    );
  }

  let workerService: AttendanceWorkerService | null = null;
  let sweepTimer: NodeJS.Timeout | null = null;
  let bullWorker: Worker | null = null;
  let redisConnection: IORedis | null = null;

  if (config.SUPABASE_URL && config.SUPABASE_SERVICE_ROLE_KEY) {
    const supabase = createSupabaseAdmin(config.SUPABASE_URL, config.SUPABASE_SERVICE_ROLE_KEY);
    const repository = new SupabaseAttendanceRepository(supabase);
    workerService = new AttendanceWorkerService(repository);

    const runSweep = async () => {
      try {
        await workerService?.sweepPendingRawPunches();
      } catch (err) {
        logger.error(
          'Periodic raw attendance sweep failed',
          err instanceof Error ? err : new Error(String(err)),
        );
      }
    };

    void runSweep();
    sweepTimer = setInterval(() => void runSweep(), config.RAW_SWEEP_INTERVAL_MS);

    if (config.REDIS_URL) {
      redisConnection = new IORedis(config.REDIS_URL, { maxRetriesPerRequest: null });
      bullWorker = new Worker(
        config.ATTENDANCE_QUEUE_NAME,
        async (job) => {
          if (job.name === 'ingest-raw') {
            return workerService!.sweepPendingRawPunches();
          }
          if (job.name === 'recalculate-period') {
            return workerService!.recalculatePeriod(job.data as RecalculateJobPayload);
          }
          throw new Error(`Unsupported worker job name: ${job.name}`);
        },
        { connection: redisConnection },
      );

      bullWorker.on('failed', (job, err) => {
        logger.error('BullMQ attendance job failed', err, { jobId: job?.id, name: job?.name });
      });
    }
  }

  const shutdown = async (signal: string) => {
    logger.info(`Received ${signal}. Shutting down gracefully...`);
    if (sweepTimer) clearInterval(sweepTimer);
    if (bullWorker) await bullWorker.close();
    if (redisConnection) await redisConnection.quit();
    process.exit(0);
  };

  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}

bootstrap().catch((error) => {
  console.error('Worker failed to start:', error);
  process.exit(1);
});
