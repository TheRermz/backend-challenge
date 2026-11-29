import { Controller, Post, Get, Body, Param, ConflictException, NotFoundException } from '@nestjs/common';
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
