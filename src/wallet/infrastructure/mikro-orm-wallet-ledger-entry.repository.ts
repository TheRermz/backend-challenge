import { EntityManager } from '@mikro-orm/postgresql';
import { WalletLedgerEntry } from '../domain/wallet-ledger-entry.entity';
import { WalletLedgerEntryRepository } from '../domain/wallet-ledger-entry.repository';

export class MikroOrmWalletLedgerEntryRepository implements WalletLedgerEntryRepository {
  constructor(private readonly em: EntityManager) {}

  async save(entry: WalletLedgerEntry): Promise<void> {
    this.em.persist(entry);
  }

  async findByTransactionId(transactionId: string): Promise<WalletLedgerEntry | null> {
    return this.em.findOne(WalletLedgerEntry, { transactionId });
  }
}
