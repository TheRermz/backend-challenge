import { WalletLedgerEntry } from './wallet-ledger-entry.entity';

export interface WalletLedgerEntryRepository {
  save(entry: WalletLedgerEntry): Promise<void>;
  findByTransactionId(transactionId: string): Promise<WalletLedgerEntry | null>;
}
