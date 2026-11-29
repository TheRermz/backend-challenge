import { Controller, Post, Get, Body, Param, ConflictException, NotFoundException, BadRequestException, ForbiddenException } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import { ProcessWagerDto, ProcessWagerResponseDto } from './dtos/process-wager.dto';
import { WagerTransaction } from '../domain/wager-transaction.entity';
import { WagerTransactionKind } from '../domain/wager-transaction-kind.enum';
import { Wallet } from '../../wallet/domain/wallet.entity';
import { Money } from '../../common/domain/value-objects/money';
import { MikroOrmWagerTransactionRepository } from '../infrastructure/mikro-orm-wager-transaction.repository';
import { MikroOrmWalletRepository } from '../../wallet/infrastructure/mikro-orm-wallet.repository';
import { MikroOrmWalletLedgerEntryRepository } from '../../wallet/infrastructure/mikro-orm-wallet-ledger-entry.repository';
import { MikroOrmOutboxMessageRepository } from '../../messaging/infrastructure/mikro-orm-outbox-message.repository';
import { ProcessWagerTransactionUseCase } from '../application/process-wager-transaction.use-case';
import { User } from '../../auth';
import type { AuthenticatedUser } from '../../auth';
import { createHash } from 'crypto';

@Controller('wager')
export class WageringController {
  constructor(private readonly em: EntityManager) {}

  @Post('process')
  async processWager(
    @Body() dto: ProcessWagerDto,
    @User() user: AuthenticatedUser,
  ): Promise<ProcessWagerResponseDto> {
    return this.em.transactional(async (em) => {
      if (dto.kind === WagerTransactionKind.Opening) {
        throw new BadRequestException('OPENING transactions cannot be created via API');
      }

      // Validate that the authenticated provider matches the request providerId
      if (user.providerId !== dto.providerId) {
        throw new ForbiddenException('Provider ID in request does not match authenticated provider');
      }

      const payloadHash = createHash('sha256')
        .update(JSON.stringify(dto))
        .digest('hex');

      const idempotencyKey = `${dto.providerId}:${dto.externalTransactionId}`;

      const existingTx = await em.findOne(WagerTransaction, { idempotencyKey });

      if (existingTx) {
        if (!existingTx.matchesPayload(payloadHash)) {
          throw new ConflictException('IDEMPOTENCY_CONFLICT');
        }

        return {
          id: existingTx.id,
          status: existingTx.status,
          balance: existingTx.observedBalance?.toJSON(),
          idempotentReplay: true,
          failureCode: existingTx.failureCode,
        };
      }

      const wallet = await em.findOne(Wallet, { playerId: dto.playerId, currency: dto.currency });

      if (!wallet) {
        throw new NotFoundException('WALLET_NOT_FOUND');
      }

      const money = Money.from({
        amount: dto.amount.toFixed(2),
        currency: dto.currency,
      });

      const transaction = WagerTransaction.create({
        providerId: dto.providerId,
        externalTransactionId: dto.externalTransactionId,
        idempotencyKey,
        payloadHash,
        walletId: wallet.id,
        playerId: dto.playerId,
        roundId: dto.roundId,
        gameId: dto.gameId,
        kind: dto.kind,
        money,
        referenceExternalTransactionId: dto.referenceExternalTransactionId,
      });

      em.persist(transaction);
      await em.flush();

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

      const updatedWallet = await em.findOne(Wallet, { id: wallet.id });
      const updatedTx = await em.findOne(WagerTransaction, { id: transaction.id });

      // Store observed balance after processing
      if (updatedWallet && updatedTx) {
        updatedTx.setObservedBalance(updatedWallet.balance);
        await em.flush();
      }

      return {
        id: transaction.id,
        status: transaction.status,
        balance: updatedWallet ? updatedWallet.balance.toJSON() : undefined,
        idempotentReplay: false,
        failureCode: transaction.failureCode,
      };
    });
  }

  @Get('transactions/:transactionId')
  async getTransaction(@Param('transactionId') transactionId: string) {
    const transaction = await this.em.findOne(WagerTransaction, { id: transactionId });

    if (!transaction) {
      throw new NotFoundException('TRANSACTION_NOT_FOUND');
    }

    return {
      id: transaction.id,
      providerId: transaction.providerId,
      externalTransactionId: transaction.externalTransactionId,
      playerId: transaction.playerId,
      walletId: transaction.walletId,
      roundId: transaction.roundId,
      gameId: transaction.gameId,
      kind: transaction.kind,
      money: transaction.money.toJSON(),
      status: transaction.status,
      referenceExternalTransactionId: transaction.referenceExternalTransactionId,
      referenceTransactionId: transaction.referenceTransactionId,
      failureCode: transaction.failureCode,
      createdAt: transaction.createdAt.toISOString(),
      processedAt: transaction.processedAt?.toISOString(),
    };
  }

  @Get('providers/:providerId/transactions/:externalTransactionId')
  async getTransactionByProviderAndExternalId(
    @Param('providerId') providerId: string,
    @Param('externalTransactionId') externalTransactionId: string,
    @User() user: AuthenticatedUser,
  ) {
    // Provider isolation: só pode consultar suas próprias transações
    if (user.providerId !== providerId) {
      throw new ForbiddenException('Provider ID in request does not match authenticated provider');
    }

    const transaction = await this.em.findOne(WagerTransaction, {
      providerId,
      externalTransactionId,
    });

    if (!transaction) {
      throw new NotFoundException('TRANSACTION_NOT_FOUND');
    }

    return {
      id: transaction.id,
      providerId: transaction.providerId,
      externalTransactionId: transaction.externalTransactionId,
      playerId: transaction.playerId,
      walletId: transaction.walletId,
      roundId: transaction.roundId,
      gameId: transaction.gameId,
      kind: transaction.kind,
      money: transaction.money.toJSON(),
      status: transaction.status,
      referenceExternalTransactionId: transaction.referenceExternalTransactionId,
      referenceTransactionId: transaction.referenceTransactionId,
      failureCode: transaction.failureCode,
      createdAt: transaction.createdAt.toISOString(),
      processedAt: transaction.processedAt?.toISOString(),
    };
  }
}
