import { ApiProperty } from '@nestjs/swagger';
import { IsNumberString, IsOptional, IsString, IsUUID, Length, Matches } from 'class-validator';

export class CreateTransferDto {
  @ApiProperty({
    description: 'Optional UUID of the investor. Defaults to the authenticated investor in the JWT.',
    format: 'uuid',
    required: false,
  })
  @IsOptional()
  @IsUUID()
  investorId?: string;

  @ApiProperty({ description: 'Asset symbol (e.g. USDC, ETH)', example: 'USDC' })
  @IsString()
  @Length(2, 20)
  @Matches(/^[A-Z0-9_-]+$/)
  asset: string;

  @ApiProperty({ description: 'Transfer amount as a numeric string (up to 10 decimal places)', example: '10.00' })
  @IsNumberString()
  amount: string;
}
