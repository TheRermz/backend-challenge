import { Entity, PrimaryKey, Property, Unique, Check, Index } from '@mikro-orm/decorators/legacy';
import { Money, MoneyProps } from '../../common/domain/value-objects/money';
import { v7 as uuidv7 } from 'uuid';

@Entity({ tableName: 'wallets' })
@Unique({ properties: ['playerId', 'currency'] })
@Check({ expression: 'balance_amount >= 0' })
export class Wallet {
  @PrimaryKey({ type: 'uuid' })
  id: string;

  @Index()
  @Property({ type: 'uuid' })
  playerId: string;

  @Property({ length: 3 })
  currency: string;

  @Property({ type: 'decimal', precision: 19, scale: 2, columnType: 'decimal(19,2)' })
  balanceAmount: string;

  @Property({ version: true })
  version: number = 1;

  @Property({ type: 'timestamptz' })
  createdAt: Date = new Date();

  @Property({ type: 'timestamptz', onUpdate: () => new Date() })
  updatedAt: Date = new Date();

  private constructor() {
    this.id = '';
    this.playerId = '';
    this.currency = '';
    this.balanceAmount = '0.00';
  }

  static open(props: {
    playerId: string;
    initialBalance: Money;
  }): Wallet {
    const wallet = new Wallet();
    wallet.id = uuidv7();
    wallet.playerId = props.playerId;
    wallet.currency = props.initialBalance.currency;
    wallet.balanceAmount = props.initialBalance.toJSON().amount;
    wallet.version = 1;
    wallet.createdAt = new Date();
    wallet.updatedAt = new Date();

    return wallet;
  }

  static rehydrate(state: {
    id: string;
    playerId: string;
    currency: string;
    balanceAmount: string;
    version: number;
    createdAt: Date;
    updatedAt: Date;
  }): Wallet {
    const wallet = new Wallet();
    wallet.id = state.id;
    wallet.playerId = state.playerId;
    wallet.currency = state.currency;
    wallet.balanceAmount = state.balanceAmount;
    wallet.version = state.version;
    wallet.createdAt = state.createdAt;
    wallet.updatedAt = state.updatedAt;

    return wallet;
  }

  get balance(): Money {
    return Money.from({
      amount: this.balanceAmount,
      currency: this.currency,
    });
  }

  debit(money: Money): void {
    this.assertSameCurrency(money);

    const currentBalance = this.balance;
    const newBalance = currentBalance.subtract(money);

    if (newBalance.isNegative()) {
      throw new Error('INSUFFICIENT_BALANCE');
    }

    this.balanceAmount = newBalance.toJSON().amount;
    // version is auto-incremented by MikroORM @Property({ version: true })
  }

  credit(money: Money): void {
    this.assertSameCurrency(money);

    const currentBalance = this.balance;
    const newBalance = currentBalance.add(money);

    this.balanceAmount = newBalance.toJSON().amount;
    // version is auto-incremented by MikroORM @Property({ version: true })
  }

  toJSON(): {
    id: string;
    playerId: string;
    balance: MoneyProps;
    version: number;
    createdAt: Date;
    updatedAt: Date;
  } {
    return {
      id: this.id,
      playerId: this.playerId,
      balance: this.balance.toJSON(),
      version: this.version,
      createdAt: this.createdAt,
      updatedAt: this.updatedAt,
    };
  }

  private assertSameCurrency(money: Money): void {
    if (this.currency !== money.currency) {
      throw new Error('CURRENCY_MISMATCH');
    }
  }
}
