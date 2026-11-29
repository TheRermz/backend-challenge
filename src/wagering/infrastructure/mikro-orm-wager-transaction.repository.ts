import { EntityManager } from '@mikro-orm/postgresql';
import { WagerTransaction } from '../domain/wager-transaction.entity';
import { WagerTransactionRepository } from '../domain/wager-transaction.repository';
import { WagerTransactionStatus } from '../domain/wager-transaction-status.enum';
import { WagerTransactionKind } from '../domain/wager-transaction-kind.enum';

export class MikroOrmWagerTransactionRepository implements WagerTransactionRepository {
  constructor(private readonly em: EntityManager) {}

  async save(transaction: WagerTransaction): Promise<void> {
    this.em.persist(transaction);
  }

  async findById(id: string): Promise<WagerTransaction | null> {
    return this.em.findOne(WagerTransaction, { id });
  }

  async findByIdempotencyKey(key: string): Promise<WagerTransaction | null> {
    return this.em.findOne(WagerTransaction, { idempotencyKey: key });
  }

  async findByProviderAndExternalId(providerId: string, externalId: string): Promise<WagerTransaction | null> {
    return this.em.findOne(WagerTransaction, {
      providerId,
      externalTransactionId: externalId
    });
  }

  async findPendingReferenceTransactions(limit: number): Promise<WagerTransaction[]> {
    const now = new Date();
    return this.em.find(
      WagerTransaction,
      {
        status: WagerTransactionStatus.PendingReference,
        nextRetryAt: { $lte: now },
      },
      { limit },
    );
  }

  async findProcessedReversalByReference(referenceTransactionId: string, kind: WagerTransactionKind): Promise<WagerTransaction | null> {
    return this.em.findOne(WagerTransaction, {
      referenceTransactionId,
      kind,
      status: WagerTransactionStatus.Processed,
    });
  }
}
