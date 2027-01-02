import { Type } from 'class-transformer';
import { IsBoolean, IsDateString, IsIn, IsInt, IsNumber, IsOptional, IsString, Max, MaxLength, Min, ValidateIf, ValidateNested } from 'class-validator';
import { GHG_ACTIONS, GHG_CONSENTS, GHG_ENGINES, GHG_LABELS, GHG_METHANE, GHG_METHODS, type GhgAction, type GhgConsent, type GhgMethane } from '@gaf/checklist-schema';

const tonnes = () => (target: object, key: string) => {
  for (const d of [IsOptional(), IsNumber({ maxDecimalPlaces: 3 }), Min(0), Max(1_000_000)]) d(target, key);
};

export class GhgFuelsDto {
  @tonnes() dogo?: number;
  @tonnes() lfo?: number;
  @tonnes() hfo?: number;
  @tonnes() lpgPropane?: number;
  @tonnes() lpgButane?: number;
  @tonnes() lng?: number;
  @tonnes() methanol?: number;
  @tonnes() ethanol?: number;
}

/** The whole data block: what is left out is emptied. */
export class GhgDataDto {
  @IsOptional() @IsIn(GHG_ENGINES.map((e) => e.name)) engine?: string;
  @IsOptional() @IsBoolean() newShip?: boolean;
  @IsOptional() @ValidateNested() @Type(() => GhgFuelsDto) fuels?: GhgFuelsDto;
  @IsOptional() @IsIn(GHG_METHODS) method?: string;
  @IsOptional() @IsString() @MaxLength(60) verifier?: string;
  @IsOptional() @IsDateString({ strict: true }) from?: string;
  @IsOptional() @IsDateString({ strict: true }) to?: string;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 3 }) @Min(0) @Max(9999) cii?: number;
  @IsOptional() @IsString() @MaxLength(120) otherSource?: string;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(100) otherShare?: number;
  @IsOptional() @IsIn(GHG_METHANE) methane?: GhgMethane;
}

const DATED = ['request', 'refuse', 'exclude', 'inform', 'askConsent', 'consent', 'publish'];

/** One step on a ship's GHG record. Which fields count depends on `kind`. */
export class GhgActionDto {
  @IsIn(GHG_ACTIONS) kind!: GhgAction['kind'];
  /** The version the change was made on; 0 when there is no record yet. */
  @IsInt() @Min(0) version!: number;
  @ValidateIf((d: GhgActionDto) => d.kind === 'data') @ValidateNested() @Type(() => GhgDataDto) data?: GhgDataDto;
  @ValidateIf((d: GhgActionDto) => DATED.includes(d.kind)) @IsDateString({ strict: true }) on?: string;
  @IsOptional() @IsIn(['', ...GHG_LABELS]) label?: string;
  @IsOptional() @IsString() @MaxLength(500) reason?: string;
  @ValidateIf((d: GhgActionDto) => d.kind === 'consent') @IsIn(GHG_CONSENTS) answer?: GhgConsent;
  @ValidateIf((d: GhgActionDto) => d.kind === 'note') @IsString() @MaxLength(1000) note?: string;
}

export class GhgSettingsDto {
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(1) @Max(100) level2From!: number;
}
