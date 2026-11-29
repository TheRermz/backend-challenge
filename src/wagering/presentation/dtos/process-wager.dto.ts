import { IsString, IsNotEmpty, IsEnum, IsNumber, Min, IsOptional, Length, Matches } from 'class-validator';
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

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  amount!: number;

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
