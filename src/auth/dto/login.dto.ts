import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, Length, MaxLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class LoginDto {
  @ApiProperty({ description: 'Email ou nom d’utilisateur', example: 'aicha@example.com' })
  @Transform(({ value }) => typeof value === 'string' ? value.trim().toLowerCase() : value)
  @IsString()
  @Length(1, 254)
  identifier!: string;

  @ApiProperty({ example: 'Motdepasse123' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  password!: string;
}
