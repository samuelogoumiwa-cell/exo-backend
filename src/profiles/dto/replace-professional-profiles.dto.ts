import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsString, Length, ValidateNested } from 'class-validator';

export class ProfessionalProfileInputDto {
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsString()
  @Length(3, 80)
  title!: string;
}

export class ReplaceProfessionalProfilesDto {
  @IsArray()
  @ArrayMaxSize(5)
  @ValidateNested({ each: true })
  @Type(() => ProfessionalProfileInputDto)
  profiles!: ProfessionalProfileInputDto[];
}
