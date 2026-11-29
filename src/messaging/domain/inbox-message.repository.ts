import { InboxMessage } from './inbox-message.entity';

export interface InboxMessageRepository {
  save(message: InboxMessage): Promise<void>;
  findByMessageIdAndConsumer(messageId: string, consumerName: string): Promise<InboxMessage | null>;
}
