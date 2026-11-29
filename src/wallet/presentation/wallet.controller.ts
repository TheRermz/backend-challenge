import { Controller, Post, Get, Body, Param, Query, ConflictException, NotFoundException } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import { OpenWalletDto, WalletResponseDto } from './dtos/open-wallet.dto';
import { Wallet } from '../domain/wallet.entity';
import { WagerTransaction } from '../../wagering/domain/wager-transaction.entity';
import { WagerTransactionKind } from '../../wagering/domain/wager-transaction-kind.enum';
import { WagerTransactionStatus } from '../../wagering/domain/wager-transaction-status.enum';
import { Money } from '../../common/domain/value-objects/money';
import { WalletLedgerEntry } from '../domain/wallet-ledger-entry.entity';
import { LedgerDirection } from '../domain/ledger-direction.enum';
import { Public } from '../../auth/public.decorator';
import { createHash, randomUUID } from 'crypto';

@Controller('wallet')
@Public()
export class WalletController {
  constructor(private readonly em: EntityManager) {}

  @Post('open')
  async openWallet(@Body() dto: OpenWalletDto): Promise<WalletResponseDto> {
    return this.em.transactional(async (em) => {
      const existing = await em.findOne(Wallet, {
        playerId: dto.playerId,
        currency: dto.currency,
      });

      if (existing) {
        throw new ConflictException('WALLET_ALREADY_EXISTS');
      }

      const initialBalance = Money.from({
        amount: dto.initialAmount.toFixed(2),
        currency: dto.currency,
      });

      const wallet = Wallet.open({
        playerId: dto.playerId,
        initialBalance,
      });

      em.persist(wallet);
      await em.flush();

      if (dto.initialAmount > 0) {
        const openingTxId = randomUUID();
        const payloadHash = createHash('sha256')
          .update(JSON.stringify({ walletId: wallet.id, initialAmount: dto.initialAmount }))
          .digest('hex');

        const openingTx = WagerTransaction.rehydrate({
          id: openingTxId,
          providerId: 'SYSTEM',
          externalTransactionId: `OPENING:${wallet.id}`,
          idempotencyKey: `OPENING:${wallet.id}`,
          payloadHash,
          walletId: wallet.id,
          playerId: dto.playerId,
          roundId: 'OPENING',
          gameId: 'OPENING',
          kind: WagerTransactionKind.Opening,
          moneyAmount: initialBalance.toJSON().amount,
          moneyCurrency: initialBalance.currency,
          status: WagerTransactionStatus.Processed,
          createdAt: new Date(),
          processedAt: new Date(),
          retryCount: 0,
        });

        const ledgerEntry = WalletLedgerEntry.create({
          walletId: wallet.id,
          transactionId: openingTx.id,
          direction: LedgerDirection.Credit,
          money: initialBalance,
          balanceBefore: Money.from({ amount: '0.00', currency: dto.currency }),
          balanceAfter: initialBalance,
        });

        em.persist(openingTx);
        em.persist(ledgerEntry);
        await em.flush();
      }

      return {
        id: wallet.id,
        playerId: wallet.playerId,
        balance: wallet.balance.toJSON(),
        version: wallet.version,
      };
    });
  }

  @Get('by-id/:walletId')
  async getWalletById(@Param('walletId') walletId: string): Promise<WalletResponseDto> {
    const wallet = await this.em.findOne(Wallet, { id: walletId });

    if (!wallet) {
      throw new NotFoundException('WALLET_NOT_FOUND');
    }

    return {
      id: wallet.id,
      playerId: wallet.playerId,
      balance: wallet.balance.toJSON(),
      version: wallet.version,
    };
  }

  @Get('by-id/:walletId/ledger')
  async getWalletLedger(
    @Param('walletId') walletId: string,
    @Query('cursor') cursor?: string,
    @Query('limit') limitStr?: string,
  ) {
    const wallet = await this.em.findOne(Wallet, { id: walletId });

    if (!wallet) {
      throw new NotFoundException('WALLET_NOT_FOUND');
    }

    const limit = Math.min(parseInt(limitStr || '50', 10), 100);
    const offset = cursor ? parseInt(Buffer.from(cursor, 'base64').toString('utf-8'), 10) : 0;

    const [entries, total] = await this.em.findAndCount(
      WalletLedgerEntry,
      { walletId },
      {
        orderBy: { createdAt: 'DESC' },
        limit,
        offset,
      },
    );

    const hasMore = offset + entries.length < total;
    const nextCursor = hasMore ? Buffer.from((offset + limit).toString()).toString('base64') : null;

    return {
      walletId,
      entries: entries.map((entry) => ({
        id: entry.id,
        transactionId: entry.transactionId,
        direction: entry.direction,
        money: entry.money.toJSON(),
        balanceBefore: entry.balanceBefore.toJSON(),
        balanceAfter: entry.balanceAfter.toJSON(),
        createdAt: entry.createdAt.toISOString(),
      })),
      pagination: {
        limit,
        total,
        hasMore,
        nextCursor,
      },
    };
  }

  @Post('by-id/:walletId/reconciliation')
  async reconcileWallet(@Param('walletId') walletId: string) {
    const wallet = await this.em.findOne(Wallet, { id: walletId });

    if (!wallet) {
      throw new NotFoundException('WALLET_NOT_FOUND');
    }

    // Get all ledger entries for this wallet
    const entries = await this.em.find(
      WalletLedgerEntry,
      { walletId },
      { orderBy: { createdAt: 'ASC' } },
    );

    // Recalculate balance from ledger
    let calculatedBalance = Money.zero(wallet.currency);

    for (const entry of entries) {
      if (entry.direction === LedgerDirection.Credit) {
        calculatedBalance = calculatedBalance.add(entry.money);
      } else {
        calculatedBalance = calculatedBalance.subtract(entry.money);
      }
    }

    const storedBalance = wallet.balance;
    const difference = storedBalance.subtract(calculatedBalance);
    const consistent = difference.isZero();

    return {
      walletId: wallet.id,
      storedBalance: storedBalance.toJSON(),
      calculatedBalance: calculatedBalance.toJSON(),
      difference: difference.toJSON(),
      consistent,
      checkedEntries: entries.length,
    };
  }

  @Get(':playerId/:currency')
  async getWallet(
    @Param('playerId') playerId: string,
    @Param('currency') currency: string,
  ): Promise<WalletResponseDto> {
    const wallet = await this.em.findOne(Wallet, {
      playerId,
      currency: currency.toUpperCase(),
    });

    if (!wallet) {
      throw new NotFoundException('WALLET_NOT_FOUND');
    }

    return {
      id: wallet.id,
      playerId: wallet.playerId,
      balance: wallet.balance.toJSON(),
      version: wallet.version,
    };
  }
}
