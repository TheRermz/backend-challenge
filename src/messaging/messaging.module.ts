import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { SqsConsumerService } from './infrastructure/sqs-consumer.service';
import { OutboxPublisherService } from './infrastructure/outbox-publisher.service';

@Module({
  imports: [ScheduleModule.forRoot()],
  providers: [SqsConsumerService, OutboxPublisherService],
})
export class MessagingModule {}
