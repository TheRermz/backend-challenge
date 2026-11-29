import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { EntityManager } from '@mikro-orm/postgresql';
import { SQSClient, SendMessageCommand } from '@aws-sdk/client-sqs';
import { MikroOrmOutboxMessageRepository } from './mikro-orm-outbox-message.repository';

@Injectable()
export class OutboxPublisherService {
  private readonly logger = new Logger(OutboxPublisherService.name);
  private readonly sqsClient: SQSClient;
  private readonly eventQueueUrl: string;
  private isProcessing = false;

  constructor(private readonly em: EntityManager) {
    this.sqsClient = new SQSClient({
      region: process.env.AWS_REGION || 'us-east-1',
      endpoint: process.env.AWS_ENDPOINT || 'http://localhost:4566',
      credentials: {
        accessKeyId: process.env.AWS_ACCESS_KEY_ID || 'test',
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || 'test',
      },
    });

    this.eventQueueUrl = process.env.EVENT_QUEUE_URL || 'http://sqs.us-east-1.localhost.localstack.cloud:4566/000000000000/wager-events.fifo';
  }

  @Interval(2000)
  async publishPendingMessages() {
    if (this.isProcessing) {
      return;
    }

    this.isProcessing = true;

    try {
      const repo = new MikroOrmOutboxMessageRepository(this.em.fork());
      const pendingMessages = await repo.findPendingMessages(10);

      if (pendingMessages.length === 0) {
        this.isProcessing = false;
        return;
      }

      this.logger.log(`Publishing ${pendingMessages.length} outbox messages`);

      for (const message of pendingMessages) {
        try {
          await this.em.transactional(async (em) => {
            const command = new SendMessageCommand({
              QueueUrl: this.eventQueueUrl,
              MessageBody: JSON.stringify(message.payload),
              MessageGroupId: message.aggregateId,
              MessageDeduplicationId: message.id,
            });

            await this.sqsClient.send(command);

            message.markPublished(new Date());
            em.persist(message);
            await em.flush();

            this.logger.log(`Published outbox message ${message.id}`);
          });
        } catch (error) {
          this.logger.error(
            `Failed to publish message ${message.id}: ${(error as Error).message}`,
            (error as Error).stack,
          );

          await this.em.transactional(async (em) => {
            message.scheduleRetry(new Date());
            em.persist(message);
            await em.flush();
          });
        }
      }
    } catch (error) {
      this.logger.error(`Failed to publish outbox: ${(error as Error).message}`, (error as Error).stack);
    } finally {
      this.isProcessing = false;
    }
  }
}
