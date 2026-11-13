import { Transform } from 'class-transformer';
import { Equals, IsBoolean, IsEmail, IsEnum, IsString, Length, Matches, MaxLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import type { UserRole } from '../auth.types';

const trim = ({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value;

export class RegisterDto {
  @ApiProperty({ example: 'Aïcha' })
  @Transform(trim)
  @IsString()
  @Length(2, 80)
  firstName!: string;

  @ApiProperty({ example: 'Kouassi' })
  @Transform(trim)
  @IsString()
  @Length(2, 80)
  lastName!: string;

  @ApiProperty({ example: '+22997000000' })
  @Transform(trim)
  @IsString()
  @Matches(/^\+[1-9]\d{7,14}$/, { message: 'Le téléphone doit être au format international, par exemple +22997000000.' })
  phone!: string;

  @ApiProperty({ example: 'aicha@example.com' })
  @Transform(({ value }) => typeof value === 'string' ? value.trim().toLowerCase() : value)
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @ApiProperty({ example: 'Développeuse web' })
  @Transform(trim)
  @IsString()
  @Length(2, 100)
  profession!: string;

  @ApiProperty({ minLength: 8, example: 'Motdepasse123' })
  @IsString()
  @Length(8, 128)
  @Matches(/^(?=.*\p{L})(?=.*\d).+$/u, { message: 'Le mot de passe doit contenir au moins une lettre et un chiffre.' })
  password!: string;

  @ApiProperty({ enum: ['delegator', 'collaborator'], example: 'collaborator' })
  @IsEnum({ delegator: 'delegator', collaborator: 'collaborator' })
  role!: UserRole;

  @ApiProperty({ example: true })
  @IsBoolean()
  @Equals(true, { message: 'Vous devez accepter les conditions générales d’utilisation.' })
  acceptTerms!: boolean;
}
