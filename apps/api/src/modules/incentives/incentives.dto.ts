import { Transform } from 'class-transformer';
import { ArrayUnique, IsArray, IsBoolean, IsEmail, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { INCENTIVE_KINDS, INCENTIVE_SHIP_TYPES, type IncentiveKind } from '@gaf/checklist-schema';

const trim = () => Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value));
/** Optional text; an empty field is the same as none. */
const text = (max: number) => (target: object, key: string) => {
  for (const d of [Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() || undefined : value ?? undefined)), IsOptional(), IsString(), MaxLength(max)]) d(target, key);
};

/** The whole record: an optional field that is left out is emptied. */
export class IncentiveProviderDto {
  @trim() @IsString() @IsNotEmpty() @MaxLength(200) name!: string;
  @IsIn(INCENTIVE_KINDS) kind!: IncentiveKind;
  @trim() @IsString() @IsNotEmpty() @MaxLength(4000) incentive!: string;
  @IsArray() @ArrayUnique() @IsIn(INCENTIVE_SHIP_TYPES, { each: true }) shipTypes!: string[];
  @text(500) address?: string;
  @text(80) country?: string;
  @text(60) phone?: string;
  @text(300) website?: string;
  @text(200) contact?: string;
  @text(4000) info?: string;
  @text(200) @IsEmail() email?: string;
  @IsBoolean() amendments!: boolean;
  @IsBoolean() active!: boolean;
  @text(2000) note?: string;
}

export class UpdateIncentiveProviderDto extends IncentiveProviderDto {
  /** The version that was opened. */
  @IsInt() @Min(1) version!: number;
}
