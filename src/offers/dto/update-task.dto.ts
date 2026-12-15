import { Transform } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsDateString, IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Max, MaxLength, Min } from 'class-validator';

const trim = ({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value;

export class UpdateTaskDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(5, 120)
  name?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(30, 5000)
  description?: string;

  @IsOptional()
  @IsDateString({ strict: true })
  deadline?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  slots?: number;

  @IsOptional()
  @IsIn(['beginner', 'intermediate', 'confirmed', 'expert'])
  requiredLevel?: 'beginner' | 'intermediate' | 'confirmed' | 'expert';

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  budgetMin?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  budgetMax?: number;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(8)
  @IsUUID('all', { each: true })
  skillIds?: string[];
}
