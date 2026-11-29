import { IsString, IsNotEmpty, IsNumber, Min, Length, Matches } from 'class-validator';

export class OpenWalletDto {
  @IsString()
  @IsNotEmpty()
  playerId!: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  initialAmount!: number;

  @IsString()
  @Length(3, 3)
  @Matches(/^[A-Z]{3}$/)
  currency!: string;
}

export class WalletResponseDto {
  id!: string;
  playerId!: string;
  balance!: {
    amount: string;
    currency: string;
  };
  version!: number;
}
