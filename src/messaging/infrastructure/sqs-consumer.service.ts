import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { EntityManager } from '@mikro-orm/postgresql';
import { SqsClientService } from './sqs-client';
import { ProcessSqsMessageHandler } from '../application/process-sqs-message.handler';

@Injectable()
export class SqsConsumerService {
  private readonly logger = new Logger(SqsConsumerService.name);
  private readonly sqsClient: SqsClientService;
  private isProcessing = false;

  constructor(private readonly em: EntityManager) {
    this.sqsClient = new SqsClientService();
  }

  @Interval(1000)
  async pollMessages() {
    if (this.isProcessing) {
      return;
    }

    this.isProcessing = true;

    try {
      const messages = await this.sqsClient.receiveMessages(10);

      if (messages.length === 0) {
        this.isProcessing = false;
        return;
      }

      this.logger.log(`Received ${messages.length} messages from SQS`);

      for (const message of messages) {
        try {
          const handler = new ProcessSqsMessageHandler(this.em.fork());
          await handler.handle(message.messageId, message.body);

          await this.sqsClient.deleteMessage(message.receiptHandle);
          this.logger.log(`Processed message ${message.messageId}`);
        } catch (error) {
          this.logger.error(
            `Failed to process message ${message.messageId}: ${(error as Error).message}`,
            (error as Error).stack,
          );
        }
      }
    } catch (error) {
      this.logger.error(`Failed to poll SQS: ${(error as Error).message}`, (error as Error).stack);
    } finally {
      this.isProcessing = false;
    }
  }
}
