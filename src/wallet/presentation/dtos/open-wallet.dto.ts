import { IsString, IsNotEmpty, Length, Matches } from 'class-validator';

export class OpenWalletDto {
  @IsString()
  @IsNotEmpty()
  playerId!: string;

  @IsString()
  @Matches(/^\d+(\.\d{1,2})?$/, { message: 'initialAmount must be a decimal string (e.g. "100.00")' })
  initialAmount!: string;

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
