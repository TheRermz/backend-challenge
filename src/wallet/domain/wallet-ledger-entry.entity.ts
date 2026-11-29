import { Entity, PrimaryKey, Property, Unique, Check, Index, ManyToOne } from '@mikro-orm/decorators/legacy';
import { Money, MoneyProps } from '../../common/domain/value-objects/money';
import { LedgerDirection } from './ledger-direction.enum';
import { Wallet } from './wallet.entity';
import { v7 as uuidv7 } from 'uuid';

@Entity({ tableName: 'wallet_ledger_entries' })
@Check({ expression: `direction in ('CREDIT', 'DEBIT')` })
@Index({ properties: ['walletId', 'createdAt'] })
export class WalletLedgerEntry {
  @PrimaryKey({ type: 'uuid' })
  readonly id: string;

  @ManyToOne(() => Wallet, { mapToPk: true, fieldName: 'wallet_id' })
  @Index()
  readonly walletId: string;

  @Property({ type: 'uuid' })
  @Unique()
  readonly transactionId: string;

  @Property({ length: 10 })
  readonly direction: LedgerDirection;

  @Property({ type: 'decimal', precision: 19, scale: 2, columnType: 'decimal(19,2)' })
  readonly moneyAmount: string;

  @Property({ length: 3 })
  readonly moneyCurrency: string;

  @Property({ type: 'decimal', precision: 19, scale: 2, columnType: 'decimal(19,2)' })
  readonly balanceBeforeAmount: string;

  @Property({ length: 3 })
  readonly balanceBeforeCurrency: string;

  @Property({ type: 'decimal', precision: 19, scale: 2, columnType: 'decimal(19,2)' })
  readonly balanceAfterAmount: string;

  @Property({ length: 3 })
  readonly balanceAfterCurrency: string;

  @Property({ type: 'timestamptz' })
  readonly createdAt: Date;

  private constructor() {
    this.id = '';
    this.walletId = '';
    this.transactionId = '';
    this.direction = LedgerDirection.Credit;
    this.moneyAmount = '0.00';
    this.moneyCurrency = '';
    this.balanceBeforeAmount = '0.00';
    this.balanceBeforeCurrency = '';
    this.balanceAfterAmount = '0.00';
    this.balanceAfterCurrency = '';
    this.createdAt = new Date();
  }

  static create(props: {
    walletId: string;
    transactionId: string;
    direction: LedgerDirection;
    money: Money;
    balanceBefore: Money;
    balanceAfter: Money;
  }): WalletLedgerEntry {
    const entry = new WalletLedgerEntry();

    // Cast to mutable to set values during construction
    (entry as { id: string }).id = uuidv7();
    (entry as { walletId: string }).walletId = props.walletId;
    (entry as { transactionId: string }).transactionId = props.transactionId;
    (entry as { direction: LedgerDirection }).direction = props.direction;

    const moneyJson = props.money.toJSON();
    (entry as { moneyAmount: string }).moneyAmount = moneyJson.amount;
    (entry as { moneyCurrency: string }).moneyCurrency = moneyJson.currency;

    const beforeJson = props.balanceBefore.toJSON();
    (entry as { balanceBeforeAmount: string }).balanceBeforeAmount = beforeJson.amount;
    (entry as { balanceBeforeCurrency: string }).balanceBeforeCurrency = beforeJson.currency;

    const afterJson = props.balanceAfter.toJSON();
    (entry as { balanceAfterAmount: string }).balanceAfterAmount = afterJson.amount;
    (entry as { balanceAfterCurrency: string }).balanceAfterCurrency = afterJson.currency;

    (entry as { createdAt: Date }).createdAt = new Date();

    // Validate arithmetic
    if (!entry.isBalanced()) {
      throw new Error('Invalid ledger entry: arithmetic does not balance');
    }

    return entry;
  }

  static rehydrate(state: {
    id: string;
    walletId: string;
    transactionId: string;
    direction: LedgerDirection;
    moneyAmount: string;
    moneyCurrency: string;
    balanceBeforeAmount: string;
    balanceBeforeCurrency: string;
    balanceAfterAmount: string;
    balanceAfterCurrency: string;
    createdAt: Date;
  }): WalletLedgerEntry {
    const entry = new WalletLedgerEntry();

    (entry as { id: string }).id = state.id;
    (entry as { walletId: string }).walletId = state.walletId;
    (entry as { transactionId: string }).transactionId = state.transactionId;
    (entry as { direction: LedgerDirection }).direction = state.direction;
    (entry as { moneyAmount: string }).moneyAmount = state.moneyAmount;
    (entry as { moneyCurrency: string }).moneyCurrency = state.moneyCurrency;
    (entry as { balanceBeforeAmount: string }).balanceBeforeAmount = state.balanceBeforeAmount;
    (entry as { balanceBeforeCurrency: string }).balanceBeforeCurrency = state.balanceBeforeCurrency;
    (entry as { balanceAfterAmount: string }).balanceAfterAmount = state.balanceAfterAmount;
    (entry as { balanceAfterCurrency: string }).balanceAfterCurrency = state.balanceAfterCurrency;
    (entry as { createdAt: Date }).createdAt = state.createdAt;

    return entry;
  }

  get money(): Money {
    return Money.from({
      amount: this.moneyAmount,
      currency: this.moneyCurrency,
    });
  }

  get balanceBefore(): Money {
    return Money.from({
      amount: this.balanceBeforeAmount,
      currency: this.balanceBeforeCurrency,
    });
  }

  get balanceAfter(): Money {
    return Money.from({
      amount: this.balanceAfterAmount,
      currency: this.balanceAfterCurrency,
    });
  }

  isBalanced(): boolean {
    const before = this.balanceBefore;
    const money = this.money;
    const after = this.balanceAfter;

    const expected = this.direction === LedgerDirection.Credit
      ? before.add(money)
      : before.subtract(money);

    return expected.equals(after);
  }

  toJSON(): {
    id: string;
    walletId: string;
    transactionId: string;
    direction: LedgerDirection;
    money: MoneyProps;
    balanceBefore: MoneyProps;
    balanceAfter: MoneyProps;
    createdAt: Date;
  } {
    return {
      id: this.id,
      walletId: this.walletId,
      transactionId: this.transactionId,
      direction: this.direction,
      money: this.money.toJSON(),
      balanceBefore: this.balanceBefore.toJSON(),
      balanceAfter: this.balanceAfter.toJSON(),
      createdAt: this.createdAt,
    };
  }
}
