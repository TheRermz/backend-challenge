import { EntityManager } from '@mikro-orm/postgresql';
import { OutboxMessage } from '../domain/outbox-message.entity';
import { OutboxMessageRepository } from '../domain/outbox-message.repository';

export class MikroOrmOutboxMessageRepository implements OutboxMessageRepository {
  constructor(private readonly em: EntityManager) {}

  async save(message: OutboxMessage): Promise<void> {
    this.em.persist(message);
  }

  async findPendingMessages(limit: number): Promise<OutboxMessage[]> {
    const now = new Date();
    return this.em.find(
      OutboxMessage,
      {
        publishedAt: null,
        nextAttemptAt: { $lte: now },
      },
      {
        limit,
        orderBy: { nextAttemptAt: 'ASC' },
      },
    );
  }
}
