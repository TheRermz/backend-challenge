import { Wallet } from './wallet.entity';

export interface WalletRepository {
  findByPlayerIdAndCurrencyWithLock(playerId: string, currency: string): Promise<Wallet | null>;
  findByIdWithLock(id: string): Promise<Wallet | null>;
  save(wallet: Wallet): Promise<void>;
}
