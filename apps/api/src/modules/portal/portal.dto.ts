import { Type } from 'class-transformer';
import {
  ArrayMaxSize, IsArray, IsBoolean, IsDateString, IsEmail, IsIn, IsInt, IsNumber, IsObject, IsOptional, IsString, IsUUID, Length, Matches, Max, MaxLength, Min,
  ValidateNested,
} from 'class-validator';

/** A file the client chose. Its details are recorded first; the content is then uploaded to PUT /portal/:scheme/documents/:id/content. */
export class FileInfoDto {
  @IsString() @Length(1, 200) name!: string;
  @IsOptional() @IsInt() @Min(0) @Max(16 * 1024 * 1024) size?: number;
  @IsOptional() @IsString() @MaxLength(120) contentType?: string;
}

export class VesselInputDto {
  /** A vessel already in the company's account. The other fields are then ignored. */
  @IsOptional() @IsUUID() id?: string;
  @IsOptional() @IsString() @Length(2, 60) name?: string;
  /** IMO number (sea), ENI number (inland) or terminal reference. */
  @IsOptional() @IsString() @Length(3, 20) ref?: string;
  /** Ship type code, as in the workspace's list. */
  @IsOptional() @IsString() @Length(1, 20) type?: string;
  @IsOptional() @IsString() @MaxLength(60) flag?: string;
  @IsOptional() @IsInt() @Min(1850) @Max(2100) built?: number;
  @IsOptional() @IsString() @MaxLength(60) homePort?: string;
  /** Other facts from the form, like tonnage or CEMT class. */
  @IsOptional() @IsObject() details?: Record<string, unknown>;
}

export class SubmitApplicationDto {
  @IsObject() @ValidateNested() @Type(() => VesselInputDto) vessel!: VesselInputDto;
  @IsString() programme!: string;
  /** The form's values, keyed by field id. */
  @IsObject() answers!: Record<string, unknown>;
  /** The form as the client saw it: [{ title, rows: [[label, value]] }]. Checked in the service. */
  @IsArray() @ArrayMaxSize(20) form!: unknown[];
  @IsOptional() @IsString() @MaxLength(120) contactName?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(10) @ValidateNested({ each: true }) @Type(() => FileInfoDto) files?: FileInfoDto[];
}

export class AddFilesDto {
  @IsArray() @ArrayMaxSize(10) @ValidateNested({ each: true }) @Type(() => FileInfoDto) files!: FileInfoDto[];
}

export class RequestAuditChangeDto {
  /** The date the client asks for, YYYY-MM-DD. */
  @IsDateString({ strict: true }) @Matches(/^\d{4}-\d{2}-\d{2}$/) date!: string;
  @IsString() @Length(3, 500) note!: string;
}

export class RespondFindingDto {
  @IsString() @Length(10, 2000) text!: string;
  @IsOptional() @IsArray() @ArrayMaxSize(10) @ValidateNested({ each: true }) @Type(() => FileInfoDto) files?: FileInfoDto[];
}

export class Co2ReportDto {
  @IsUUID() vesselId!: string;
  /** A year, a half year or a quarter: 2025, 2025-H1 or 2025-Q3. */
  @Matches(/^\d{4}(-(H[12]|Q[1-4]))?$/, { message: 'period must be a year like 2025, or 2025-H1 or 2025-Q3' }) period!: string;
  @IsString() @Length(2, 40) fuel!: string;
  @IsNumber({ maxDecimalPlaces: 3 }) @Min(0) @Max(1_000_000) fuelTonnes!: number;
  @IsNumber({ maxDecimalPlaces: 1 }) @Min(0) @Max(10_000_000) distance!: number;
  @IsNumber({ maxDecimalPlaces: 3 }) @Min(0) @Max(5_000_000) co2Tonnes!: number;
}

/** Company details a client may change. Name and country are changed by Green Award. */
export class UpdateOrganisationDto {
  @IsOptional() @IsString() @MaxLength(300) address?: string;
  @IsOptional() @IsString() @MaxLength(300) postalAddress?: string;
  @IsOptional() @IsString() @MaxLength(300) invoiceAddress?: string;
  @IsOptional() @IsEmail() invoiceEmail?: string;
  @IsOptional() @Matches(/^[A-Z]{2}[A-Z0-9]{2,13}$/, { message: 'vat must start with the country code, like NL001234567B01' }) vat?: string;
  @IsOptional() @IsString() @Length(3, 30) registration?: string;
  @IsOptional() @IsString() @MaxLength(120) website?: string;
  @IsOptional() @Matches(/^\+?[\d\s()-]{7,20}$/, { message: 'phone must have 7 to 15 digits' }) phone?: string;
  @IsOptional() @IsEmail() email?: string;
}

export class ContactDto {
  @IsString() @Length(2, 120) name!: string;
  @IsOptional() @IsString() @MaxLength(80) role?: string;
  @IsEmail() email!: string;
  @IsOptional() @Matches(/^\+?[\d\s()-]{7,20}$/, { message: 'phone must have 7 to 15 digits' }) phone?: string;
}

export class UpdateContactDto {
  @IsOptional() @IsString() @Length(2, 120) name?: string;
  @IsOptional() @IsString() @MaxLength(80) role?: string;
  @IsOptional() @Matches(/^\+?[\d\s()-]{7,20}$/, { message: 'phone must have 7 to 15 digits' }) phone?: string;
  /** Make this contact the company's main contact. */
  @IsOptional() @IsBoolean() main?: boolean;
}

/* ---------- registration (no account yet) ---------- */

export class AccountDto {
  @IsString() @Length(1, 60) firstName!: string;
  @IsString() @Length(1, 60) lastName!: string;
  @IsEmail() email!: string;
  /** Same rules as the portal: 12+ characters with upper and lower case, a number and a symbol. */
  @IsString() @Length(12, 128)
  @Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).*$/, { message: 'password needs an uppercase and a lowercase letter, a number and a symbol' })
  password!: string;
  @IsOptional() @IsString() @MaxLength(80) jobTitle?: string;
  @IsOptional() @Matches(/^\+?[\d\s()-]{7,20}$/, { message: 'phone must have 7 to 15 digits' }) phone?: string;
}

/** The applicant company, from the application form. */
export class RegisterCompanyDto extends UpdateOrganisationDto {
  @IsString() @Length(2, 120) name!: string;
  @IsOptional() @IsString() @MaxLength(60) country?: string;
  /** Sea: IMO company number of the DOC holder. */
  @IsOptional() @Matches(/^\d{7}$/, { message: 'imoNumber must have 7 digits' }) imoNumber?: string;
}

/** Register your ship or vessel: account, company and the first application in one go. */
export class RegisterDto {
  @IsObject() @ValidateNested() @Type(() => AccountDto) account!: AccountDto;
  @IsObject() @ValidateNested() @Type(() => RegisterCompanyDto) company!: RegisterCompanyDto;
  @IsObject() @ValidateNested() @Type(() => SubmitApplicationDto) application!: SubmitApplicationDto;
}
