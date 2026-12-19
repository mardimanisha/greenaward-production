import { IsBoolean, IsDateString, IsIn, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';

export const INLAND_LEVELS = ['Silver', 'Gold', 'Platinum', 'Platinum – Zero Emission'] as const;

export class IssueCertificateDto {
  @IsIn(['ship', 'office']) scope!: 'ship' | 'office';
  /** Ship certificates: the ship; the audit it was issued on must be an approved audit of this ship. */
  @IsOptional() @IsUUID() vesselId?: string;
  @IsOptional() @IsUUID() auditId?: string;
  /** Office certificates: the DOC holder. */
  @IsOptional() @IsUUID() companyId?: string;
  /** Inland: Silver, Gold, Platinum or Platinum – Zero Emission. Sea: always "Green Award". */
  @IsOptional() @IsString() @MaxLength(60) level?: string;
  @IsOptional() @IsString() @MaxLength(4) ghgLabel?: string;
  @IsOptional() @IsBoolean() intermediate?: boolean;
  /** Defaults to today. */
  @IsOptional() @IsDateString({ strict: true }) issuedOn?: string;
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
