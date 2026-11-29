import { describe, it, expect } from 'vitest';
import { Money } from '../../src/common/domain/value-objects/money';

describe('Money', () => {
  describe('from', () => {
    it('should create money from valid amount and currency', () => {
      const money = Money.from({ amount: '100.50', currency: 'BRL' });

      expect(money.toJSON()).toEqual({
        amount: '100.50',
        currency: 'BRL',
      });
    });

    it('should normalize currency to uppercase', () => {
      const money = Money.from({ amount: '100.00', currency: 'brl' });

      expect(money.currency).toBe('BRL');
    });

    it('should throw error for more than 2 decimal places', () => {
      expect(() => Money.from({ amount: '100.123', currency: 'BRL' }))
        .toThrow('maximum 2 decimal places');
    });

    it('should throw error for NaN', () => {
      expect(() => Money.from({ amount: 'invalid', currency: 'BRL' }))
        .toThrow('must be a valid decimal string');
    });

    it('should throw error for negative input', () => {
      expect(() => Money.from({ amount: '-10.00', currency: 'BRL' }))
        .toThrow('negative values not allowed');
    });
  });

  describe('add', () => {
    it('should add two money values', () => {
      const money1 = Money.from({ amount: '100.50', currency: 'BRL' });
      const money2 = Money.from({ amount: '50.25', currency: 'BRL' });

      const result = money1.add(money2);

      expect(result.toJSON().amount).toBe('150.75');
    });

    it('should throw error for different currencies', () => {
      const money1 = Money.from({ amount: '100.00', currency: 'BRL' });
      const money2 = Money.from({ amount: '50.00', currency: 'USD' });

      expect(() => money1.add(money2)).toThrow('Currency mismatch');
    });
  });

  describe('subtract', () => {
    it('should subtract two money values', () => {
      const money1 = Money.from({ amount: '100.50', currency: 'BRL' });
      const money2 = Money.from({ amount: '50.25', currency: 'BRL' });

      const result = money1.subtract(money2);

      expect(result.toJSON().amount).toBe('50.25');
    });

    it('should allow negative results', () => {
      const money1 = Money.from({ amount: '50.00', currency: 'BRL' });
      const money2 = Money.from({ amount: '100.00', currency: 'BRL' });

      const result = money1.subtract(money2);

      expect(result.isNegative()).toBe(true);
      expect(result.toJSON().amount).toBe('-50.00');
    });

    it('should throw error for different currencies', () => {
      const money1 = Money.from({ amount: '100.00', currency: 'BRL' });
      const money2 = Money.from({ amount: '50.00', currency: 'USD' });

      expect(() => money1.subtract(money2)).toThrow('Currency mismatch');
    });
  });

  describe('equals', () => {
    it('should return true for equal values', () => {
      const money1 = Money.from({ amount: '100.50', currency: 'BRL' });
      const money2 = Money.from({ amount: '100.50', currency: 'BRL' });

      expect(money1.equals(money2)).toBe(true);
    });

    it('should return false for different amounts', () => {
      const money1 = Money.from({ amount: '100.50', currency: 'BRL' });
      const money2 = Money.from({ amount: '100.51', currency: 'BRL' });

      expect(money1.equals(money2)).toBe(false);
    });

    it('should return false for different currencies', () => {
      const money1 = Money.from({ amount: '100.00', currency: 'BRL' });
      const money2 = Money.from({ amount: '100.00', currency: 'USD' });

      expect(money1.equals(money2)).toBe(false);
    });
  });

  describe('isNegative', () => {
    it('should return false for positive values', () => {
      const money = Money.from({ amount: '100.00', currency: 'BRL' });

      expect(money.isNegative()).toBe(false);
    });

    it('should return false for zero', () => {
      const money = Money.from({ amount: '0.00', currency: 'BRL' });

      expect(money.isNegative()).toBe(false);
    });

    it('should return true for negative values', () => {
      const positive = Money.from({ amount: '50.00', currency: 'BRL' });
      const larger = Money.from({ amount: '100.00', currency: 'BRL' });
      const negative = positive.subtract(larger);

      expect(negative.isNegative()).toBe(true);
    });
  });
});
