import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { MikroORM } from '@mikro-orm/core';
import { PostgreSqlDriver } from '@mikro-orm/postgresql';
import config from '../../src/mikro-orm.config';
import { Wallet } from '../../src/wallet/domain/wallet.entity';
import { Money } from '../../src/common/domain/value-objects/money';

describe('Wallet Operations Integration', () => {
  let orm: MikroORM<PostgreSqlDriver>;

  beforeAll(async () => {
    orm = await MikroORM.init<PostgreSqlDriver>(config);
    await orm.schema.refreshDatabase();
  });

  afterAll(async () => {
    await orm.close();
  });

  beforeEach(async () => {
    await orm.schema.clearDatabase();
  });

  it('should create and persist a wallet', async () => {
    const em = orm.em.fork();

    const initialBalance = Money.from({ amount: '100.00', currency: 'BRL' });
    const wallet = Wallet.open({
      playerId: 'player-123',
      initialBalance,
    });

    em.persist(wallet);
    await em.flush();

    const found = await em.findOne(Wallet, { playerId: 'player-123', currency: 'BRL' });

    expect(found).toBeTruthy();
    expect(found!.balance.toJSON().amount).toBe('100.00');
    expect(found!.version).toBe(1);
  });

  it('should enforce unique constraint on player + currency', async () => {
    const em = orm.em.fork();

    const wallet1 = Wallet.open({
      playerId: 'player-123',
      initialBalance: Money.from({ amount: '100.00', currency: 'BRL' }),
    });

    em.persist(wallet1);
    await em.flush();

    const wallet2 = Wallet.open({
      playerId: 'player-123',
      initialBalance: Money.from({ amount: '200.00', currency: 'BRL' }),
    });

    em.persist(wallet2);

    await expect(em.flush()).rejects.toThrow();
  });

  it('should enforce non-negative balance constraint', async () => {
    const em = orm.em.fork();

    const wallet = Wallet.open({
      playerId: 'player-123',
      initialBalance: Money.from({ amount: '50.00', currency: 'BRL' }),
    });

    em.persist(wallet);
    await em.flush();

    const debitAmount = Money.from({ amount: '100.00', currency: 'BRL' });

    expect(() => wallet.debit(debitAmount)).toThrow('INSUFFICIENT_BALANCE');
  });

  it('should update version on balance change', async () => {
    const em = orm.em.fork();

    const wallet = Wallet.open({
      playerId: 'player-123',
      initialBalance: Money.from({ amount: '100.00', currency: 'BRL' });
    });

    em.persist(wallet);
    await em.flush();

    const initialVersion = wallet.version;

    wallet.credit(Money.from({ amount: '50.00', currency: 'BRL' }));
    await em.flush();

    expect(wallet.version).toBe(initialVersion + 1);
  });
});
