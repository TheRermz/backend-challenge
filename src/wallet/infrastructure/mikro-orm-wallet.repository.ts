import { LockMode } from '@mikro-orm/core';
import { EntityManager } from '@mikro-orm/postgresql';
import { Wallet } from '../domain/wallet.entity';
import { WalletRepository } from '../domain/wallet.repository';

export class MikroOrmWalletRepository implements WalletRepository {
  constructor(private readonly em: EntityManager) {}

  async findByPlayerIdAndCurrencyWithLock(playerId: string, currency: string): Promise<Wallet | null> {
    return this.em.findOne(
      Wallet,
      { playerId, currency },
      { lockMode: LockMode.PESSIMISTIC_WRITE },
    );
  }

  async findByIdWithLock(id: string): Promise<Wallet | null> {
    return this.em.findOne(
      Wallet,
      { id },
      { lockMode: LockMode.PESSIMISTIC_WRITE },
    );
  }

  async save(wallet: Wallet): Promise<void> {
    this.em.persist(wallet);
  }
}
