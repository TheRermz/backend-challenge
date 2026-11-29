import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { EntityManager } from '@mikro-orm/postgresql';
import { MikroOrmWagerTransactionRepository } from './mikro-orm-wager-transaction.repository';
import { MikroOrmWalletRepository } from '../../wallet/infrastructure/mikro-orm-wallet.repository';
import { MikroOrmWalletLedgerEntryRepository } from '../../wallet/infrastructure/mikro-orm-wallet-ledger-entry.repository';
import { MikroOrmOutboxMessageRepository } from '../../messaging/infrastructure/mikro-orm-outbox-message.repository';
import { ProcessWagerTransactionUseCase } from '../application/process-wager-transaction.use-case';
import { FailureCode } from '../../common/domain/failure-code';

@Injectable()
export class PendingReferenceWorkerService {
  private readonly logger = new Logger(PendingReferenceWorkerService.name);
  private isProcessing = false;

  constructor(private readonly em: EntityManager) {}

  @Interval(5000)
  async processPendingReferences() {
    if (this.isProcessing) {
      return;
    }

    this.isProcessing = true;

    try {
      const repo = new MikroOrmWagerTransactionRepository(this.em.fork());
      const pendingTransactions = await repo.findPendingReferenceTransactions(10);

      if (pendingTransactions.length === 0) {
        this.isProcessing = false;
        return;
      }

      this.logger.log(`Processing ${pendingTransactions.length} pending reference transactions`);

      for (const transaction of pendingTransactions) {
        try {
          await this.em.transactional(async (em) => {
            const transactionRepo = new MikroOrmWagerTransactionRepository(em);
            const walletRepo = new MikroOrmWalletRepository(em);
            const ledgerRepo = new MikroOrmWalletLedgerEntryRepository(em);
            const outboxRepo = new MikroOrmOutboxMessageRepository(em);

            const useCase = new ProcessWagerTransactionUseCase(
              transactionRepo,
              walletRepo,
              ledgerRepo,
              outboxRepo,
            );

            await useCase.execute(transaction.id);
            await em.flush();

            this.logger.log(`Processed pending reference transaction ${transaction.id}`);
          });
        } catch (error) {
          this.logger.error(
            `Failed to process transaction ${transaction.id}: ${(error as Error).message}`,
            (error as Error).stack,
          );

          await this.em.transactional(async (em) => {
            transaction.retryCount += 1;

            const maxRetries = 10;
            if (transaction.retryCount >= maxRetries) {
              transaction.fail(FailureCode.REFERENCE_TIMEOUT);
              this.logger.warn(`Transaction ${transaction.id} failed after ${maxRetries} retries`);
            } else {
              const backoffSeconds = Math.min(Math.pow(2, transaction.retryCount) * 5, 300);
              transaction.nextRetryAt = new Date(Date.now() + backoffSeconds * 1000);
            }

            em.persist(transaction);
            await em.flush();
          });
        }
      }
    } catch (error) {
      this.logger.error(`Failed to process pending references: ${(error as Error).message}`, (error as Error).stack);
    } finally {
      this.isProcessing = false;
    }
  }
}
