import { Transform } from 'class-transformer';
import { IsOptional, IsString, IsUrl, Length, Matches, MaxLength } from 'class-validator';

const trim = ({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value;

export class UpdateProfileDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(2, 80)
  firstName?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(2, 80)
  lastName?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @Matches(/^\+[1-9]\d{7,14}$/)
  phone?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(2, 100)
  profession?: string;

  @IsOptional()
  @Transform(trim)
  @IsUrl({ require_protocol: true })
  @MaxLength(2048)
  avatarUrl?: string | null;
}
