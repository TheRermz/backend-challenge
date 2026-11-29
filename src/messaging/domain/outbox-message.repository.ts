import { OutboxMessage } from './outbox-message.entity';

export interface OutboxMessageRepository {
  save(message: OutboxMessage): Promise<void>;
  findPendingMessages(limit: number): Promise<OutboxMessage[]>;
}
