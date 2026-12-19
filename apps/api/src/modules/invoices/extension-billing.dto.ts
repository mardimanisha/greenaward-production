import { IsNumber, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';

export class InvoiceExtensionDto {
  /** Euros without VAT. The tariffs have no line for extensions, so Finance gives the amount. */
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) @Max(1_000_000) net!: number;
}

export class NoChargeDto {
  /** Why the extension is not invoiced. */
  @IsString() @MinLength(2) @MaxLength(500) note!: string;
}
