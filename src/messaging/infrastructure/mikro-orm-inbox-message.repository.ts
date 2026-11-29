import { EntityManager } from '@mikro-orm/postgresql';
import { InboxMessage } from '../domain/inbox-message.entity';
import { InboxMessageRepository } from '../domain/inbox-message.repository';

export class MikroOrmInboxMessageRepository implements InboxMessageRepository {
  constructor(private readonly em: EntityManager) {}

  async save(message: InboxMessage): Promise<void> {
    this.em.persist(message);
  }

  async findByMessageIdAndConsumer(messageId: string, consumerName: string): Promise<InboxMessage | null> {
    return this.em.findOne(InboxMessage, { messageId, consumerName });
  }
}
