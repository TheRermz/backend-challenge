import { Decimal } from 'decimal.js';

export interface MoneyProps {
  amount: string;
  currency: string;
}

export class Money {
  private constructor(
    private readonly value: Decimal,
    public readonly currency: string,
  ) {}

  static from(props: MoneyProps): Money {
    const { amount, currency } = props;

    // Validate currency
    if (!currency || currency.length !== 3) {
      throw new Error('Invalid currency: must be ISO-4217 (3 characters)');
    }

    // Parse and validate amount
    let decimal: Decimal;
    try {
      decimal = new Decimal(amount);
    } catch {
      throw new Error('Invalid amount: must be a valid decimal string');
    }

    // Reject NaN and Infinity
    if (!decimal.isFinite()) {
      throw new Error('Invalid amount: NaN or Infinity not allowed');
    }

    // Validate scale (max 2 decimal places)
    if (decimal.decimalPlaces() > 2) {
      throw new Error('Invalid amount: maximum 2 decimal places allowed');
    }

    // Reject negative values in input (domain should handle sign explicitly)
    if (decimal.isNegative()) {
      throw new Error('Invalid amount: negative values not allowed in input');
    }

    return new Money(decimal, currency.toUpperCase());
  }

  static zero(currency: string): Money {
    return Money.from({ amount: '0.00', currency });
  }

  add(other: Money): Money {
    this.assertSameCurrency(other);
    return new Money(this.value.add(other.value), this.currency);
  }

  subtract(other: Money): Money {
    this.assertSameCurrency(other);
    return new Money(this.value.sub(other.value), this.currency);
  }

  negate(): Money {
    return new Money(this.value.negated(), this.currency);
  }

  isZero(): boolean {
    return this.value.isZero();
  }

  isPositive(): boolean {
    return this.value.isPositive();
  }

  isNegative(): boolean {
    return this.value.isNegative();
  }

  isLessThan(other: Money): boolean {
    this.assertSameCurrency(other);
    return this.value.lessThan(other.value);
  }

  isGreaterThan(other: Money): boolean {
    this.assertSameCurrency(other);
    return this.value.greaterThan(other.value);
  }

  equals(other: Money): boolean {
    return this.currency === other.currency && this.value.equals(other.value);
  }

  toJSON(): MoneyProps {
    return {
      amount: this.value.toFixed(2),
      currency: this.currency,
    };
  }

  toString(): string {
    return `${this.currency} ${this.value.toFixed(2)}`;
  }

  private assertSameCurrency(other: Money): void {
    if (this.currency !== other.currency) {
      throw new Error(`Currency mismatch: ${this.currency} vs ${other.currency}`);
    }
  }
}
