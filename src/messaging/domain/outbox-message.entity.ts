import { Entity, PrimaryKey, Property, Check, Index } from '@mikro-orm/decorators/legacy';
import { v7 as uuidv7 } from 'uuid';

@Entity({ tableName: 'outbox_messages' })
@Check({ expression: 'attempts >= 0' })
@Index({ name: 'idx_outbox_pending', properties: ['nextAttemptAt'], options: { where: 'published_at IS NULL' } })
export class OutboxMessage {
  @PrimaryKey({ type: 'uuid' })
  id: string;

  @Property({ type: 'uuid' })
  aggregateId: string;

  @Property({ length: 100 })
  eventType: string;

  @Property({ type: 'jsonb' })
  payload: Record<string, unknown>;

  @Property({ type: 'timestamptz' })
  occurredAt: Date;

  @Property({ type: 'integer', default: 0 })
  attempts: number = 0;

  @Property({ type: 'timestamptz', nullable: true })
  nextAttemptAt?: Date;

  @Property({ type: 'timestamptz', nullable: true })
  publishedAt?: Date;

  @Property({ type: 'timestamptz' })
  createdAt: Date = new Date();

  private constructor() {
    this.id = '';
    this.aggregateId = '';
    this.eventType = '';
    this.payload = {};
    this.occurredAt = new Date();
  }

  static enqueue(event: {
    aggregateId: string;
    eventType: string;
    payload: Record<string, unknown>;
    occurredAt: Date;
  }): OutboxMessage {
    const msg = new OutboxMessage();
    msg.id = uuidv7();
    msg.aggregateId = event.aggregateId;
    msg.eventType = event.eventType;
    msg.payload = event.payload;
    msg.occurredAt = event.occurredAt;
    msg.attempts = 0;
    msg.nextAttemptAt = new Date(); // Available immediately
    msg.createdAt = new Date();
    return msg;
  }

  static rehydrate(state: Partial<OutboxMessage>): OutboxMessage {
    const msg = new OutboxMessage();
    Object.assign(msg, state);
    return msg;
  }

  isPending(): boolean {
    return this.publishedAt === undefined || this.publishedAt === null;
  }

  isDue(now: Date): boolean {
    if (!this.isPending()) {
      return false;
    }

    if (!this.nextAttemptAt) {
      return false;
    }

    return this.nextAttemptAt <= now;
  }

  markPublished(at: Date): void {
    this.publishedAt = at;
  }

  scheduleRetry(now: Date): void {
    this.attempts += 1;

    // Exponential backoff: 2^attempts * 5 seconds, max 5 minutes
    const backoffSeconds = Math.min(Math.pow(2, this.attempts) * 5, 300);
    this.nextAttemptAt = new Date(now.getTime() + backoffSeconds * 1000);
  }
}
