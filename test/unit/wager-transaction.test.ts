import { describe, it, expect } from 'vitest';
import { WagerTransaction } from '../../src/wagering/domain/wager-transaction.entity';
import { WagerTransactionKind } from '../../src/wagering/domain/wager-transaction-kind.enum';
import { WagerTransactionStatus } from '../../src/wagering/domain/wager-transaction-status.enum';
import { FailureCode } from '../../src/common/domain/failure-code';
import { Money } from '../../src/common/domain/value-objects/money';
import { LedgerDirection } from '../../src/wallet/domain/ledger-direction.enum';

describe('WagerTransaction', () => {
  describe('create', () => {
    it('should create a BET transaction', () => {
      const money = Money.from({ amount: '50.00', currency: 'BRL' });

      const tx = WagerTransaction.create({
        providerId: 'provider-1',
        externalTransactionId: 'ext-123',
        idempotencyKey: 'provider-1:ext-123',
        payloadHash: 'hash123',
        walletId: 'wallet-1',
        playerId: 'player-1',
        roundId: 'round-1',
        gameId: 'game-1',
        kind: WagerTransactionKind.Bet,
        money,
      });

      expect(tx.kind).toBe(WagerTransactionKind.Bet);
      expect(tx.status).toBe(WagerTransactionStatus.Pending);
      expect(tx.money.equals(money)).toBe(true);
    });

    it('should throw error when creating OPENING transaction', () => {
      const money = Money.from({ amount: '100.00', currency: 'BRL' });

      expect(() =>
        WagerTransaction.create({
          providerId: 'provider-1',
          externalTransactionId: 'ext-123',
          idempotencyKey: 'key',
          payloadHash: 'hash',
          walletId: 'wallet-1',
          playerId: 'player-1',
          roundId: 'round-1',
          gameId: 'game-1',
          kind: WagerTransactionKind.Opening,
          money,
        }),
      ).toThrow('OPENING transactions cannot be created via API');
    });

    it('should throw error when REFUND lacks reference', () => {
      const money = Money.from({ amount: '50.00', currency: 'BRL' });

      expect(() =>
        WagerTransaction.create({
          providerId: 'provider-1',
          externalTransactionId: 'ext-123',
          idempotencyKey: 'key',
          payloadHash: 'hash',
          walletId: 'wallet-1',
          playerId: 'player-1',
          roundId: 'round-1',
          gameId: 'game-1',
          kind: WagerTransactionKind.Refund,
          money,
        }),
      ).toThrow('REFUND requires referenceExternalTransactionId');
    });

    it('should throw error when ROLLBACK lacks reference', () => {
      const money = Money.from({ amount: '50.00', currency: 'BRL' });

      expect(() =>
        WagerTransaction.create({
          providerId: 'provider-1',
          externalTransactionId: 'ext-123',
          idempotencyKey: 'key',
          payloadHash: 'hash',
          walletId: 'wallet-1',
          playerId: 'player-1',
          roundId: 'round-1',
          gameId: 'game-1',
          kind: WagerTransactionKind.Rollback,
          money,
        }),
      ).toThrow('ROLLBACK requires referenceExternalTransactionId');
    });
  });

  describe('markProcessed', () => {
    it('should mark transaction as processed', () => {
      const money = Money.from({ amount: '50.00', currency: 'BRL' });
      const tx = WagerTransaction.create({
        providerId: 'provider-1',
        externalTransactionId: 'ext-123',
        idempotencyKey: 'key',
        payloadHash: 'hash',
        walletId: 'wallet-1',
        playerId: 'player-1',
        roundId: 'round-1',
        gameId: 'game-1',
        kind: WagerTransactionKind.Bet,
        money,
      });

      const now = new Date();
      tx.markProcessed(undefined, now);

      expect(tx.status).toBe(WagerTransactionStatus.Processed);
      expect(tx.processedAt).toEqual(now);
    });

    it('should throw error when already terminal', () => {
      const money = Money.from({ amount: '50.00', currency: 'BRL' });
      const tx = WagerTransaction.create({
        providerId: 'provider-1',
        externalTransactionId: 'ext-123',
        idempotencyKey: 'key',
        payloadHash: 'hash',
        walletId: 'wallet-1',
        playerId: 'player-1',
        roundId: 'round-1',
        gameId: 'game-1',
        kind: WagerTransactionKind.Bet,
        money,
      });

      tx.markProcessed(undefined, new Date());

      expect(() => tx.markProcessed(undefined, new Date()))
        .toThrow('INVALID_STATE_TRANSITION: transaction is already terminal');
    });
  });

  describe('reject', () => {
    it('should reject transaction with failure code', () => {
      const money = Money.from({ amount: '50.00', currency: 'BRL' });
      const tx = WagerTransaction.create({
        providerId: 'provider-1',
        externalTransactionId: 'ext-123',
        idempotencyKey: 'key',
        payloadHash: 'hash',
        walletId: 'wallet-1',
        playerId: 'player-1',
        roundId: 'round-1',
        gameId: 'game-1',
        kind: WagerTransactionKind.Bet,
        money,
      });

      tx.reject(FailureCode.INSUFFICIENT_BALANCE);

      expect(tx.status).toBe(WagerTransactionStatus.Rejected);
      expect(tx.failureCode).toBe(FailureCode.INSUFFICIENT_BALANCE);
    });
  });

  describe('affectsBalance', () => {
    it('should return true for BET', () => {
      const money = Money.from({ amount: '50.00', currency: 'BRL' });
      const tx = WagerTransaction.create({
        providerId: 'provider-1',
        externalTransactionId: 'ext-123',
        idempotencyKey: 'key',
        payloadHash: 'hash',
        walletId: 'wallet-1',
        playerId: 'player-1',
        roundId: 'round-1',
        gameId: 'game-1',
        kind: WagerTransactionKind.Bet,
        money,
      });

      expect(tx.affectsBalance()).toBe(true);
    });

    it('should return false for LOSS', () => {
      const money = Money.from({ amount: '0.00', currency: 'BRL' });
      const tx = WagerTransaction.create({
        providerId: 'provider-1',
        externalTransactionId: 'ext-123',
        idempotencyKey: 'key',
        payloadHash: 'hash',
        walletId: 'wallet-1',
        playerId: 'player-1',
        roundId: 'round-1',
        gameId: 'game-1',
        kind: WagerTransactionKind.Loss,
        money,
      });

      expect(tx.affectsBalance()).toBe(false);
    });
  });

  describe('ledgerDirectionFor', () => {
    it('should return DEBIT for BET', () => {
      const money = Money.from({ amount: '50.00', currency: 'BRL' });
      const tx = WagerTransaction.create({
        providerId: 'provider-1',
        externalTransactionId: 'ext-123',
        idempotencyKey: 'key',
        payloadHash: 'hash',
        walletId: 'wallet-1',
        playerId: 'player-1',
        roundId: 'round-1',
        gameId: 'game-1',
        kind: WagerTransactionKind.Bet,
        money,
      });

      expect(tx.ledgerDirectionFor()).toBe(LedgerDirection.Debit);
    });

    it('should return CREDIT for WIN', () => {
      const money = Money.from({ amount: '100.00', currency: 'BRL' });
      const tx = WagerTransaction.create({
        providerId: 'provider-1',
        externalTransactionId: 'ext-123',
        idempotencyKey: 'key',
        payloadHash: 'hash',
        walletId: 'wallet-1',
        playerId: 'player-1',
        roundId: 'round-1',
        gameId: 'game-1',
        kind: WagerTransactionKind.Win,
        money,
      });

      expect(tx.ledgerDirectionFor()).toBe(LedgerDirection.Credit);
    });

    it('should return CREDIT for REFUND', () => {
      const money = Money.from({ amount: '50.00', currency: 'BRL' });
      const tx = WagerTransaction.create({
        providerId: 'provider-1',
        externalTransactionId: 'ext-123',
        idempotencyKey: 'key',
        payloadHash: 'hash',
        walletId: 'wallet-1',
        playerId: 'player-1',
        roundId: 'round-1',
        gameId: 'game-1',
        kind: WagerTransactionKind.Refund,
        money,
        referenceExternalTransactionId: 'ref-123',
      });

      expect(tx.ledgerDirectionFor()).toBe(LedgerDirection.Credit);
    });

    it('should throw error for LOSS', () => {
      const money = Money.from({ amount: '0.00', currency: 'BRL' });
      const tx = WagerTransaction.create({
        providerId: 'provider-1',
        externalTransactionId: 'ext-123',
        idempotencyKey: 'key',
        payloadHash: 'hash',
        walletId: 'wallet-1',
        playerId: 'player-1',
        roundId: 'round-1',
        gameId: 'game-1',
        kind: WagerTransactionKind.Loss,
        money,
      });

      expect(() => tx.ledgerDirectionFor()).toThrow('LOSS does not affect ledger');
    });
  });
});
