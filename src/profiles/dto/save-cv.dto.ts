import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

const trim = ({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value;

export class CvExperienceInputDto {
  @Transform(trim)
  @IsString()
  @Length(2, 160)
  name!: string;

  @IsInt()
  @Min(1)
  @Max(12)
  startMonth!: number;

  @IsInt()
  @Min(1900)
  @Max(9999)
  startYear!: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(12)
  endMonth?: number | null;

  @IsOptional()
  @IsInt()
  @Min(1900)
  @Max(9999)
  endYear?: number | null;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(2000)
  activity?: string;
}

export class CvSkillInputDto {
  @IsUUID()
  skillId!: string;

  @Transform(trim)
  @IsString()
  @Length(2, 120)
  context!: string;
}

export class SaveCvDto {
  @Transform(trim)
  @IsString()
  @Length(2, 120)
  functionTitle!: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(2000)
  biography?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => CvExperienceInputDto)
  experiences!: CvExperienceInputDto[];

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => CvSkillInputDto)
  skills!: CvSkillInputDto[];
}
