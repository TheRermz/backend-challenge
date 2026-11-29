import { EntityManager } from '@mikro-orm/postgresql';
import { InboxMessage } from '../domain/inbox-message.entity';
import { WagerTransaction } from '../../wagering/domain/wager-transaction.entity';
import { WagerTransactionKind } from '../../wagering/domain/wager-transaction-kind.enum';
import { Wallet } from '../../wallet/domain/wallet.entity';
import { Money } from '../../common/domain/value-objects/money';
import { MikroOrmWagerTransactionRepository } from '../../wagering/infrastructure/mikro-orm-wager-transaction.repository';
import { MikroOrmWalletRepository } from '../../wallet/infrastructure/mikro-orm-wallet.repository';
import { MikroOrmWalletLedgerEntryRepository } from '../../wallet/infrastructure/mikro-orm-wallet-ledger-entry.repository';
import { MikroOrmOutboxMessageRepository } from '../infrastructure/mikro-orm-outbox-message.repository';
import { ProcessWagerTransactionUseCase } from '../../wagering/application/process-wager-transaction.use-case';
import { createHash } from 'crypto';

export interface WagerMessagePayload {
  providerId: string;
  externalTransactionId: string;
  roundId: string;
  gameId: string;
  playerId: string;
  kind: WagerTransactionKind;
  amount: number;
  currency: string;
  referenceExternalTransactionId?: string;
}

export class ProcessSqsMessageHandler {
  constructor(private readonly em: EntityManager) {}

  async handle(messageId: string, body: string): Promise<void> {
    return this.em.transactional(async (em) => {
      const payloadHash = createHash('sha256').update(body).digest('hex');

      const existingInbox = await em.findOne(InboxMessage, {
        messageId,
        consumerName: 'wager-processor',
      });

      if (existingInbox) {
        if (existingInbox.isProcessed()) {
          return;
        }

        if (existingInbox.payloadHash !== payloadHash) {
          throw new Error('INBOX_PAYLOAD_MISMATCH');
        }
      }

      const inboxMessage = existingInbox || InboxMessage.receive({
        messageId,
        consumerName: 'wager-processor',
        payloadHash,
      });

      if (!existingInbox) {
        em.persist(inboxMessage);
        await em.flush();
      }

      const payload: WagerMessagePayload = JSON.parse(body);

      if (payload.kind === WagerTransactionKind.Opening) {
        throw new Error('OPENING transactions cannot be created via queue');
      }

      const idempotencyKey = `${payload.providerId}:${payload.externalTransactionId}`;

      const existingTx = await em.findOne(WagerTransaction, { idempotencyKey });

      let transactionId: string;

      if (existingTx) {
        const txPayloadHash = createHash('sha256')
          .update(JSON.stringify(payload))
          .digest('hex');

        if (!existingTx.matchesPayload(txPayloadHash)) {
          throw new Error('IDEMPOTENCY_CONFLICT');
        }

        transactionId = existingTx.id;
      } else {
        const wallet = await em.findOne(Wallet, {
          playerId: payload.playerId,
          currency: payload.currency,
        });

        if (!wallet) {
          throw new Error('WALLET_NOT_FOUND');
        }

        const money = Money.from({
          amount: payload.amount.toFixed(2),
          currency: payload.currency,
        });

        const txPayloadHash = createHash('sha256')
          .update(JSON.stringify(payload))
          .digest('hex');

        const transaction = WagerTransaction.create({
          providerId: payload.providerId,
          externalTransactionId: payload.externalTransactionId,
          idempotencyKey,
          payloadHash: txPayloadHash,
          walletId: wallet.id,
          playerId: payload.playerId,
          roundId: payload.roundId,
          gameId: payload.gameId,
          kind: payload.kind,
          money,
          referenceExternalTransactionId: payload.referenceExternalTransactionId,
        });

        em.persist(transaction);
        await em.flush();

        transactionId = transaction.id;
      }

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

      await useCase.execute(transactionId);

      inboxMessage.markProcessed(new Date());
      await em.flush();
    });
  }
}
