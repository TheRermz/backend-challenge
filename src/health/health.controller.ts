import { Controller, Get } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import { SQSClient, GetQueueUrlCommand } from '@aws-sdk/client-sqs';
import { Public } from '../auth/public.decorator';

interface HealthStatus {
  status: 'ok' | 'error';
  timestamp: string;
  checks?: {
    database?: { status: 'ok' | 'error'; message?: string };
    sqs?: { status: 'ok' | 'error'; message?: string };
  };
}

@Controller('health')
@Public()
export class HealthController {
  private readonly sqsClient: SQSClient;

  constructor(private readonly em: EntityManager) {
    this.sqsClient = new SQSClient({
      region: process.env.AWS_REGION || 'us-east-1',
      endpoint: process.env.AWS_ENDPOINT || 'http://localhost:4566',
      credentials: {
        accessKeyId: process.env.AWS_ACCESS_KEY_ID || 'test',
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || 'test',
      },
    });
  }

  @Get('live')
  async liveness(): Promise<HealthStatus> {
    return {
      status: 'ok',
      timestamp: new Date().toISOString(),
    };
  }

  @Get('ready')
  async readiness(): Promise<HealthStatus> {
    const checks: HealthStatus['checks'] = {};

    // Check PostgreSQL
    try {
      await this.em.getConnection().execute('SELECT 1');
      checks.database = { status: 'ok' };
    } catch (error) {
      checks.database = {
        status: 'error',
        message: (error as Error).message,
      };
    }

    // Check SQS
    try {
      const queueName = process.env.SQS_QUEUE_URL?.split('/').pop() || 'wager-transactions.fifo';
      await this.sqsClient.send(
        new GetQueueUrlCommand({
          QueueName: queueName,
        }),
      );
      checks.sqs = { status: 'ok' };
    } catch (error) {
      checks.sqs = {
        status: 'error',
        message: (error as Error).message,
      };
    }

    const allOk = checks.database?.status === 'ok' && checks.sqs?.status === 'ok';

    return {
      status: allOk ? 'ok' : 'error',
      timestamp: new Date().toISOString(),
      checks,
    };
  }
}
