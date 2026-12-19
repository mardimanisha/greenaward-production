import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsNumber, IsOptional, IsString, Length, Max, MaxLength, Min, ValidateIf, ValidateNested } from 'class-validator';

export class TariffChangeDto {
  @IsString() @Length(1, 40) key!: string;
  /** Euros without VAT. Null: no fixed amount (for example charged at cost). */
  @ValidateIf((t: TariffChangeDto) => t.amount !== null) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) @Max(1_000_000) amount!: number | null;
  /** Left out: the note stays as it is. Empty: the note is removed. */
  @IsOptional() @IsString() @MaxLength(200) note?: string;
}

/** The tariff lines that changed; the others stay as they are. */
export class UpdateTariffsDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(50) @ArrayUnique((t: TariffChangeDto) => t?.key) @ValidateNested({ each: true }) @Type(() => TariffChangeDto)
  tariffs!: TariffChangeDto[];
}
