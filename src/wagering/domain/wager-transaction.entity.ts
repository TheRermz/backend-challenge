import { Entity, PrimaryKey, Property, Unique, Check, Index, ManyToOne } from '@mikro-orm/decorators/legacy';
import { Money, MoneyProps } from '../../common/domain/value-objects/money';
import { WagerTransactionKind } from './wager-transaction-kind.enum';
import { WagerTransactionStatus } from './wager-transaction-status.enum';
import { FailureCode } from '../../common/domain/failure-code';
import { LedgerDirection } from '../../wallet/domain/ledger-direction.enum';
import { Wallet } from '../../wallet/domain/wallet.entity';
import { v7 as uuidv7 } from 'uuid';

@Entity({ tableName: 'wager_transactions' })
@Unique({ name: 'wager_provider_external_unique', properties: ['providerId', 'externalTransactionId'] })
@Check({ name: 'wager_kind_check', expression: `kind in ('OPENING', 'BET', 'WIN', 'LOSS', 'REFUND', 'ROLLBACK')` })
@Check({ name: 'wager_status_check', expression: `status in ('PENDING', 'PENDING_REFERENCE', 'PROCESSED', 'REJECTED', 'FAILED')` })
@Check({ name: 'wager_retry_check', expression: 'retry_count >= 0' })
@Index({ name: 'idx_wager_pending_reference', properties: ['nextRetryAt'], options: { where: `status = 'PENDING_REFERENCE'` } })
@Index({ name: 'idx_wager_provider_reference', properties: ['providerId', 'referenceExternalTransactionId'] })
export class WagerTransaction {
  @PrimaryKey({ type: 'uuid' })
  id!: string;

  @Property({ length: 100 })
  providerId!: string;

  @Property({ length: 255 })
  externalTransactionId!: string;

  @Property({ length: 500 })
  @Unique()
  idempotencyKey!: string;

  @Property({ length: 64 })
  payloadHash!: string;

  @ManyToOne(() => Wallet, { mapToPk: true, fieldName: 'wallet_id' })
  @Index()
  walletId!: string;

  @Property({ type: 'uuid' })
  @Index()
  playerId!: string;

  @Property({ length: 255 })
  roundId!: string;

  @Property({ length: 255 })
  gameId!: string;

  @Property({ length: 20 })
  kind!: WagerTransactionKind;

  @Property({ type: 'decimal', precision: 19, scale: 2, columnType: 'decimal(19,2)' })
  moneyAmount!: string;

  @Property({ length: 3 })
  moneyCurrency!: string;

  @Property({ type: 'string', length: 255, nullable: true })
  referenceExternalTransactionId?: string;

  @Property({ type: 'uuid', nullable: true })
  referenceTransactionId?: string;

  @Property({ type: 'string', length: 20 })
  @Index()
  status!: WagerTransactionStatus;

  @Property({ type: 'string', length: 50, nullable: true })
  failureCode?: FailureCode;

  @Property({ type: 'uuid', nullable: true })
  refundedByTransactionId?: string;

  @Property({ type: 'uuid', nullable: true })
  rolledBackByTransactionId?: string;

  @Property({ type: 'integer' })
  retryCount: number = 0;

  @Property({ type: 'timestamptz', nullable: true })
  nextRetryAt?: Date;

  @Property({ type: 'timestamptz' })
  createdAt: Date = new Date();

  @Property({ type: 'timestamptz', nullable: true })
  processedAt?: Date;

  @Property({ type: 'decimal', precision: 19, scale: 2, columnType: 'decimal(19,2)', nullable: true })
  observedBalanceAmount?: string;

  @Property({ type: 'string', length: 3, nullable: true })
  observedBalanceCurrency?: string;

  private constructor() {
    this.id = '';
    this.providerId = '';
    this.externalTransactionId = '';
    this.idempotencyKey = '';
    this.payloadHash = '';
    this.walletId = '';
    this.playerId = '';
    this.roundId = '';
    this.gameId = '';
    this.kind = WagerTransactionKind.Bet;
    this.moneyAmount = '0.00';
    this.moneyCurrency = 'BRL';
    this.status = WagerTransactionStatus.Pending;
  }

  static create(props: {
    providerId: string;
    externalTransactionId: string;
    idempotencyKey: string;
    payloadHash: string;
    walletId: string;
    playerId: string;
    roundId: string;
    gameId: string;
    kind: WagerTransactionKind;
    money: Money;
    referenceExternalTransactionId?: string;
  }): WagerTransaction {
    const tx = new WagerTransaction();

    tx.id = uuidv7();
    tx.providerId = props.providerId;
    tx.externalTransactionId = props.externalTransactionId;
    tx.idempotencyKey = props.idempotencyKey;
    tx.payloadHash = props.payloadHash;
    tx.walletId = props.walletId;
    tx.playerId = props.playerId;
    tx.roundId = props.roundId;
    tx.gameId = props.gameId;
    tx.kind = props.kind;

    const moneyJson = props.money.toJSON();
    tx.moneyAmount = moneyJson.amount;
    tx.moneyCurrency = moneyJson.currency;

    tx.referenceExternalTransactionId = props.referenceExternalTransactionId;
    tx.status = WagerTransactionStatus.Pending;
    tx.createdAt = new Date();

    // Validate that OPENING cannot be created via this method
    if (props.kind === WagerTransactionKind.Opening) {
      throw new Error('OPENING transactions cannot be created via API');
    }

    // Validate that REFUND and ROLLBACK require reference
    if (tx.requiresReference() && !props.referenceExternalTransactionId) {
      throw new Error(`${props.kind} requires referenceExternalTransactionId`);
    }

    return tx;
  }

  static rehydrate(state: Partial<WagerTransaction>): WagerTransaction {
    const tx = new WagerTransaction();
    Object.assign(tx, state);
    return tx;
  }

  get money(): Money {
    return Money.from({
      amount: this.moneyAmount,
      currency: this.moneyCurrency,
    });
  }

  get observedBalance(): Money | undefined {
    if (!this.observedBalanceAmount || !this.observedBalanceCurrency) {
      return undefined;
    }
    return Money.from({
      amount: this.observedBalanceAmount,
      currency: this.observedBalanceCurrency,
    });
  }

  setObservedBalance(balance: Money): void {
    const json = balance.toJSON();
    this.observedBalanceAmount = json.amount;
    this.observedBalanceCurrency = json.currency;
  }

  markProcessed(referenceTransactionId: string | undefined, at: Date): void {
    if (this.isTerminal()) {
      throw new Error('INVALID_STATE_TRANSITION: transaction is already terminal');
    }

    this.status = WagerTransactionStatus.Processed;
    this.referenceTransactionId = referenceTransactionId;
    this.processedAt = at;
  }

  markPendingReference(): void {
    if (this.isTerminal()) {
      throw new Error('INVALID_STATE_TRANSITION: transaction is already terminal');
    }

    this.status = WagerTransactionStatus.PendingReference;
    this.retryCount = 0;
    this.nextRetryAt = new Date(Date.now() + 5000); // 5 seconds initial delay
  }

  reject(code: FailureCode): void {
    if (this.isTerminal()) {
      throw new Error('INVALID_STATE_TRANSITION: transaction is already terminal');
    }

    this.status = WagerTransactionStatus.Rejected;
    this.failureCode = code;
    this.processedAt = new Date();
  }

  fail(code: FailureCode): void {
    if (this.isTerminal()) {
      throw new Error('INVALID_STATE_TRANSITION: transaction is already terminal');
    }

    this.status = WagerTransactionStatus.Failed;
    this.failureCode = code;
    this.processedAt = new Date();
  }

  isTerminal(): boolean {
    return [
      WagerTransactionStatus.Processed,
      WagerTransactionStatus.Rejected,
      WagerTransactionStatus.Failed,
    ].includes(this.status);
  }

  affectsBalance(): boolean {
    // LOSS does not affect balance
    return this.kind !== WagerTransactionKind.Loss;
  }

  requiresReference(): boolean {
    return [
      WagerTransactionKind.Refund,
      WagerTransactionKind.Rollback,
    ].includes(this.kind);
  }

  matchesPayload(payloadHash: string): boolean {
    return this.payloadHash === payloadHash;
  }

  ledgerDirectionFor(reference?: WagerTransaction): LedgerDirection {
    switch (this.kind) {
      case WagerTransactionKind.Bet:
        return LedgerDirection.Debit;

      case WagerTransactionKind.Win:
      case WagerTransactionKind.Refund:
        return LedgerDirection.Credit;

      case WagerTransactionKind.Rollback:
        if (!reference) {
          throw new Error('ROLLBACK requires reference to determine direction');
        }
        // Invert the direction of the reference
        const refDirection = reference.ledgerDirectionFor();
        return refDirection === LedgerDirection.Debit
          ? LedgerDirection.Credit
          : LedgerDirection.Debit;

      case WagerTransactionKind.Loss:
        throw new Error('LOSS does not affect ledger');

      case WagerTransactionKind.Opening:
        return LedgerDirection.Credit;

      default:
        throw new Error(`Unknown transaction kind: ${this.kind}`);
    }
  }

  toJSON(): {
    id: string;
    providerId: string;
    externalTransactionId: string;
    idempotencyKey: string;
    walletId: string;
    playerId: string;
    roundId: string;
    gameId: string;
    kind: WagerTransactionKind;
    money: MoneyProps;
    referenceExternalTransactionId?: string;
    referenceTransactionId?: string;
    status: WagerTransactionStatus;
    failureCode?: FailureCode;
    createdAt: Date;
    processedAt?: Date;
  } {
    return {
      id: this.id,
      providerId: this.providerId,
      externalTransactionId: this.externalTransactionId,
      idempotencyKey: this.idempotencyKey,
      walletId: this.walletId,
      playerId: this.playerId,
      roundId: this.roundId,
      gameId: this.gameId,
      kind: this.kind,
      money: this.money.toJSON(),
      referenceExternalTransactionId: this.referenceExternalTransactionId,
      referenceTransactionId: this.referenceTransactionId,
      status: this.status,
      failureCode: this.failureCode,
      createdAt: this.createdAt,
      processedAt: this.processedAt,
    };
  }
}
