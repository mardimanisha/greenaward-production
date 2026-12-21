import { ArrayUnique, IsArray, IsBoolean, IsDateString, IsIn, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { GHG_LABELS, INLAND_LEVELS, PLATINUM_LABELS, type PlatinumLabel } from '@gaf/checklist-schema';


export class IssueCertificateDto {
  @IsIn(['ship', 'office']) scope!: 'ship' | 'office';
  /** Ship certificates: the ship; the audit it was issued on must be an approved audit of this ship. */
  @IsOptional() @IsUUID() vesselId?: string;
  @IsOptional() @IsUUID() auditId?: string;
  /** Office certificates: the DOC holder. */
  @IsOptional() @IsUUID() companyId?: string;
  /** Inland: Bronze, Silver or Gold. Sea: always "Green Award". */
  @IsOptional() @IsString() @MaxLength(60) level?: string;
  /** Inland: the Platinum labels of the ship; none when left out. */
  @IsOptional() @IsArray() @ArrayUnique() @IsIn(PLATINUM_LABELS, { each: true }) platinum?: PlatinumLabel[];
  @IsOptional() @IsIn(GHG_LABELS) ghgLabel?: string;
  @IsOptional() @IsBoolean() intermediate?: boolean;
  /** Defaults to today. */
  @IsOptional() @IsDateString({ strict: true }) issuedOn?: string;
}

/** What is left out stays as it is. */
export class LabelsDto {
  @IsOptional() @IsIn(INLAND_LEVELS) level?: string;
  @IsOptional() @IsArray() @ArrayUnique() @IsIn(PLATINUM_LABELS, { each: true }) platinum?: PlatinumLabel[];
  /** Null: the ship has no GHG label. */
  @IsOptional() @IsIn(GHG_LABELS) ghgLabel?: string | null;
}

export class ExtendDto {
  /** The new expiry date. */
  @IsDateString({ strict: true }) until!: string;
  /** The day Green Award's management decided on the extension. */
  @IsDateString({ strict: true }) decidedOn!: string;
  /** The reason; staff and Finance see it. */
  @IsString() @MinLength(2) @MaxLength(500) note!: string;
}

export class RevokeDto {
  @IsDateString({ strict: true }) date!: string;
  @IsString() @MinLength(2) @MaxLength(500) note!: string;
}
