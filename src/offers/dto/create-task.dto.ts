import { Transform } from 'class-transformer';
import { IsDateString, IsInt, IsOptional, IsString, Length, Max, MaxLength, Min } from 'class-validator';

const trim = ({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value;

export class CreateTaskDto {
  @Transform(trim)
  @IsString()
  @Length(5, 120)
  name!: string;

  @Transform(trim)
  @IsString()
  @Length(30, 5000)
  description!: string;

  @IsDateString({ strict: true })
  deadline!: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  slots?: number;
}
