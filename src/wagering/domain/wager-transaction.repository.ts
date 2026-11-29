import { WagerTransaction } from './wager-transaction.entity';
import { WagerTransactionKind } from './wager-transaction-kind.enum';

export interface WagerTransactionRepository {
  save(transaction: WagerTransaction): Promise<void>;
  findById(id: string): Promise<WagerTransaction | null>;
  findByIdempotencyKey(key: string): Promise<WagerTransaction | null>;
  findByProviderAndExternalId(providerId: string, externalId: string): Promise<WagerTransaction | null>;
  findPendingReferenceTransactions(limit: number): Promise<WagerTransaction[]>;
  findProcessedReversalByReference(referenceTransactionId: string, kind: WagerTransactionKind): Promise<WagerTransaction | null>;
}
