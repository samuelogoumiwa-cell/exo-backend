import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class ConfirmEmailDto {
  @ApiProperty({ description: 'Jeton à usage unique envoyé par email' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  token!: string;
}
