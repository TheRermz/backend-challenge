import { WagerTransaction } from '../domain/wager-transaction.entity';
import { WagerTransactionKind } from '../domain/wager-transaction-kind.enum';
import { WagerTransactionRepository } from '../domain/wager-transaction.repository';
import { WalletRepository } from '../../wallet/domain/wallet.repository';
import { WalletLedgerEntryRepository } from '../../wallet/domain/wallet-ledger-entry.repository';
import { OutboxMessageRepository } from '../../messaging/domain/outbox-message.repository';
import { WalletLedgerEntry } from '../../wallet/domain/wallet-ledger-entry.entity';
import { OutboxMessage } from '../../messaging/domain/outbox-message.entity';
import { FailureCode } from '../../common/domain/failure-code';

export class ProcessWagerTransactionUseCase {
  constructor(
    private readonly transactionRepo: WagerTransactionRepository,
    private readonly walletRepo: WalletRepository,
    private readonly ledgerRepo: WalletLedgerEntryRepository,
    private readonly outboxRepo: OutboxMessageRepository,
  ) {}

  async execute(transactionId: string): Promise<void> {
    const transaction = await this.transactionRepo.findById(transactionId);

    if (!transaction) {
      throw new Error('TRANSACTION_NOT_FOUND');
    }

    if (transaction.isTerminal()) {
      return;
    }

    try {
      if (transaction.kind === WagerTransactionKind.Loss) {
        await this.processLoss(transaction);
      } else if (transaction.requiresReference()) {
        await this.processReferenceTransaction(transaction);
      } else {
        await this.processBalanceTransaction(transaction);
      }
    } catch (error) {
      await this.handleError(transaction);
      throw error;
    }
  }

  private async processLoss(transaction: WagerTransaction): Promise<void> {
    const now = new Date();
    transaction.markProcessed(undefined, now);
    await this.transactionRepo.save(transaction);

    const event = OutboxMessage.enqueue({
      aggregateId: transaction.id,
      eventType: 'WagerTransactionProcessed',
      payload: transaction.toJSON(),
      occurredAt: now,
    });
    await this.outboxRepo.save(event);
  }

  private async processBalanceTransaction(transaction: WagerTransaction): Promise<void> {
    const wallet = await this.walletRepo.findByIdWithLock(transaction.walletId);

    if (!wallet) {
      transaction.reject(FailureCode.WALLET_NOT_FOUND);
      await this.transactionRepo.save(transaction);
      return;
    }

    if (wallet.currency !== transaction.money.currency) {
      transaction.reject(FailureCode.CURRENCY_MISMATCH);
      await this.transactionRepo.save(transaction);
      return;
    }

    const balanceBefore = wallet.balance;
    const direction = transaction.ledgerDirectionFor();

    try {
      if (direction === 'DEBIT') {
        wallet.debit(transaction.money);
      } else {
        wallet.credit(transaction.money);
      }
    } catch (error) {
      if ((error as Error).message === 'INSUFFICIENT_BALANCE') {
        transaction.reject(FailureCode.INSUFFICIENT_BALANCE);
      } else {
        transaction.reject(FailureCode.INVALID_OPERATION);
      }
      await this.transactionRepo.save(transaction);
      return;
    }

    const balanceAfter = wallet.balance;
    const now = new Date();

    const ledgerEntry = WalletLedgerEntry.create({
      walletId: wallet.id,
      transactionId: transaction.id,
      direction,
      money: transaction.money,
      balanceBefore,
      balanceAfter,
    });

    await this.walletRepo.save(wallet);
    await this.ledgerRepo.save(ledgerEntry);

    transaction.markProcessed(undefined, now);
    await this.transactionRepo.save(transaction);

    const event = OutboxMessage.enqueue({
      aggregateId: transaction.id,
      eventType: 'WagerTransactionProcessed',
      payload: transaction.toJSON(),
      occurredAt: now,
    });
    await this.outboxRepo.save(event);
  }

  private async processReferenceTransaction(transaction: WagerTransaction): Promise<void> {
    const referenceTransaction = await this.transactionRepo.findByProviderAndExternalId(
      transaction.providerId,
      transaction.referenceExternalTransactionId!,
    );

    if (!referenceTransaction) {
      transaction.markPendingReference();
      await this.transactionRepo.save(transaction);
      return;
    }

    if (!referenceTransaction.isTerminal()) {
      transaction.markPendingReference();
      await this.transactionRepo.save(transaction);
      return;
    }

    if (referenceTransaction.status === 'REJECTED' || referenceTransaction.status === 'FAILED') {
      transaction.reject(FailureCode.REFERENCE_NOT_FOUND);
      await this.transactionRepo.save(transaction);
      return;
    }

    // Check if reference has already been reversed by the same operation type
    const existingReversal = await this.transactionRepo.findProcessedReversalByReference(
      referenceTransaction.id,
      transaction.kind,
    );

    if (existingReversal) {
      transaction.reject(FailureCode.REFERENCE_ALREADY_REVERSED);
      await this.transactionRepo.save(transaction);
      return;
    }

    const wallet = await this.walletRepo.findByIdWithLock(transaction.walletId);

    if (!wallet) {
      transaction.reject(FailureCode.WALLET_NOT_FOUND);
      await this.transactionRepo.save(transaction);
      return;
    }

    if (wallet.currency !== transaction.money.currency) {
      transaction.reject(FailureCode.CURRENCY_MISMATCH);
      await this.transactionRepo.save(transaction);
      return;
    }

    const balanceBefore = wallet.balance;
    const direction = transaction.ledgerDirectionFor(referenceTransaction);

    try {
      if (direction === 'DEBIT') {
        wallet.debit(transaction.money);
      } else {
        wallet.credit(transaction.money);
      }
    } catch (error) {
      if ((error as Error).message === 'INSUFFICIENT_BALANCE') {
        transaction.reject(FailureCode.INSUFFICIENT_BALANCE);
      } else {
        transaction.reject(FailureCode.INVALID_OPERATION);
      }
      await this.transactionRepo.save(transaction);
      return;
    }

    const balanceAfter = wallet.balance;
    const now = new Date();

    const ledgerEntry = WalletLedgerEntry.create({
      walletId: wallet.id,
      transactionId: transaction.id,
      direction,
      money: transaction.money,
      balanceBefore,
      balanceAfter,
    });

    await this.walletRepo.save(wallet);
    await this.ledgerRepo.save(ledgerEntry);

    transaction.markProcessed(referenceTransaction.id, now);
    await this.transactionRepo.save(transaction);

    const event = OutboxMessage.enqueue({
      aggregateId: transaction.id,
      eventType: 'WagerTransactionProcessed',
      payload: transaction.toJSON(),
      occurredAt: now,
    });
    await this.outboxRepo.save(event);
  }

  private async handleError(transaction: WagerTransaction): Promise<void> {
    transaction.fail(FailureCode.INTERNAL_ERROR);
    await this.transactionRepo.save(transaction);
  }
}
