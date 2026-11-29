import { describe, it, expect } from 'vitest';
import { Wallet } from '../../src/wallet/domain/wallet.entity';
import { Money } from '../../src/common/domain/value-objects/money';

describe('Wallet', () => {
  describe('open', () => {
    it('should create a wallet with initial balance', () => {
      const initialBalance = Money.from({ amount: '100.00', currency: 'BRL' });

      const wallet = Wallet.open({
        playerId: 'player-123',
        initialBalance,
      });

      expect(wallet.playerId).toBe('player-123');
      expect(wallet.currency).toBe('BRL');
      expect(wallet.balance.equals(initialBalance)).toBe(true);
      expect(wallet.version).toBe(1);
    });

    it('should create a wallet with zero balance', () => {
      const initialBalance = Money.from({ amount: '0.00', currency: 'USD' });

      const wallet = Wallet.open({
        playerId: 'player-456',
        initialBalance,
      });

      expect(wallet.balance.toJSON().amount).toBe('0.00');
      expect(wallet.currency).toBe('USD');
    });
  });

  describe('debit', () => {
    it('should deduct amount from balance', () => {
      const initialBalance = Money.from({ amount: '100.00', currency: 'BRL' });
      const wallet = Wallet.open({ playerId: 'player-123', initialBalance });

      const debitAmount = Money.from({ amount: '30.00', currency: 'BRL' });
      wallet.debit(debitAmount);

      expect(wallet.balance.toJSON().amount).toBe('70.00');
    });

    it('should throw error for insufficient balance', () => {
      const initialBalance = Money.from({ amount: '50.00', currency: 'BRL' });
      const wallet = Wallet.open({ playerId: 'player-123', initialBalance });

      const debitAmount = Money.from({ amount: '100.00', currency: 'BRL' });

      expect(() => wallet.debit(debitAmount)).toThrow('INSUFFICIENT_BALANCE');
    });

    it('should throw error for currency mismatch', () => {
      const initialBalance = Money.from({ amount: '100.00', currency: 'BRL' });
      const wallet = Wallet.open({ playerId: 'player-123', initialBalance });

      const debitAmount = Money.from({ amount: '30.00', currency: 'USD' });

      expect(() => wallet.debit(debitAmount)).toThrow('CURRENCY_MISMATCH');
    });

    it('should allow debiting full balance', () => {
      const initialBalance = Money.from({ amount: '100.00', currency: 'BRL' });
      const wallet = Wallet.open({ playerId: 'player-123', initialBalance });

      const debitAmount = Money.from({ amount: '100.00', currency: 'BRL' });
      wallet.debit(debitAmount);

      expect(wallet.balance.toJSON().amount).toBe('0.00');
    });
  });

  describe('credit', () => {
    it('should add amount to balance', () => {
      const initialBalance = Money.from({ amount: '100.00', currency: 'BRL' });
      const wallet = Wallet.open({ playerId: 'player-123', initialBalance });

      const creditAmount = Money.from({ amount: '50.00', currency: 'BRL' });
      wallet.credit(creditAmount);

      expect(wallet.balance.toJSON().amount).toBe('150.00');
    });

    it('should throw error for currency mismatch', () => {
      const initialBalance = Money.from({ amount: '100.00', currency: 'BRL' });
      const wallet = Wallet.open({ playerId: 'player-123', initialBalance });

      const creditAmount = Money.from({ amount: '50.00', currency: 'USD' });

      expect(() => wallet.credit(creditAmount)).toThrow('CURRENCY_MISMATCH');
    });

    it('should credit to zero balance wallet', () => {
      const initialBalance = Money.from({ amount: '0.00', currency: 'BRL' });
      const wallet = Wallet.open({ playerId: 'player-123', initialBalance });

      const creditAmount = Money.from({ amount: '100.00', currency: 'BRL' });
      wallet.credit(creditAmount);

      expect(wallet.balance.toJSON().amount).toBe('100.00');
    });
  });
});
