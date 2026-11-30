import { IsString, IsNotEmpty, IsEnum, IsOptional, Length, Matches } from 'class-validator';
import { WagerTransactionKind } from '../../domain/wager-transaction-kind.enum';

export class ProcessWagerDto {
  @IsString()
  @IsNotEmpty()
  @Length(1, 100)
  providerId!: string;

  @IsString()
  @IsNotEmpty()
  @Length(1, 255)
  externalTransactionId!: string;

  @IsString()
  @IsNotEmpty()
  @Length(1, 255)
  roundId!: string;

  @IsString()
  @IsNotEmpty()
  @Length(1, 255)
  gameId!: string;

  @IsString()
  @IsNotEmpty()
  playerId!: string;

  @IsEnum(WagerTransactionKind)
  kind!: WagerTransactionKind;

  @IsString()
  @Matches(/^\d+(\.\d{1,2})?$/, { message: 'amount must be a decimal string (e.g. "25.00")' })
  amount!: string;

  @IsString()
  @Length(3, 3)
  @Matches(/^[A-Z]{3}$/)
  currency!: string;

  @IsOptional()
  @IsString()
  @Length(1, 255)
  referenceExternalTransactionId?: string;
}

export class ProcessWagerResponseDto {
  id!: string;
  status!: string;
  balance?: {
    amount: string;
    currency: string;
  };
  idempotentReplay?: boolean;
  failureCode?: string;
}
