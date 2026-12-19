import { ArrayMaxSize, ArrayUnique, IsArray, IsBoolean, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';

const YMD = /^\d{4}-\d{2}-\d{2}$/;

export class StartWasteDto { @IsUUID() vesselId!: string }

export class PlanWasteDto {
  @Matches(YMD, { message: 'visitOn must be a date (yyyy-mm-dd).' }) visitOn!: string;
  @IsOptional() @IsString() @MaxLength(120) port?: string;
  @IsOptional() @IsUUID() verifierId?: string;
}

/** The result on board. Every criterion that is in neither list is recorded as not met. */
export class VerifyWasteDto {
  @Matches(YMD, { message: 'verifiedOn must be a date (yyyy-mm-dd).' }) verifiedOn!: string;
  @IsArray() @ArrayMaxSize(10) @ArrayUnique() @IsInt({ each: true }) @Min(1, { each: true }) @Max(10, { each: true }) met!: number[];
  @IsArray() @ArrayMaxSize(10) @ArrayUnique() @IsInt({ each: true }) @Min(1, { each: true }) @Max(10, { each: true }) na!: number[];
  @IsOptional() @IsString() @MaxLength(2000) remarks?: string;
}

export class WasteNoteDto { @IsString() @MinLength(1) @MaxLength(2000) note!: string }

export class WasteClientDto { @IsBoolean() agrees!: boolean }
