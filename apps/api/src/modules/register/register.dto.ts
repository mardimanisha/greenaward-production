import { ArrayMaxSize, IsArray, IsBoolean, IsEmail, IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Max, MaxLength, Min } from 'class-validator';


export class CompanyFieldsDto {
  @IsOptional() @IsString() @MaxLength(80) country?: string;
  @IsOptional() @IsString() @MaxLength(400) address?: string;
  @IsOptional() @IsString() @MaxLength(400) postalAddress?: string;
  @IsOptional() @IsString() @MaxLength(400) invoiceAddress?: string;
  @IsOptional() @IsEmail() invoiceEmail?: string;
  @IsOptional() @IsString() @MaxLength(40) vat?: string;
  /** Chamber of Commerce or other company registration number. */
  @IsOptional() @IsString() @MaxLength(40) registration?: string;
  /** Seagoing: the IMO company number of the DOC holder. */
  @IsOptional() @IsString() @MaxLength(20) imoNumber?: string;
  @IsOptional() @IsString() @MaxLength(120) website?: string;
  @IsOptional() @IsString() @MaxLength(40) phone?: string;
  @IsOptional() @IsEmail() email?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(10) @IsEmail({}, { each: true }) moreEmails?: string[];
  @IsOptional() @IsArray() @ArrayMaxSize(10) @IsEmail({}, { each: true }) moreInvoiceEmails?: string[];
  /** Ship type codes the company is registered for. */
  @IsOptional() @IsArray() @ArrayMaxSize(30) @IsString({ each: true }) shipTypes?: string[];
  @IsOptional() @IsIn(['active', 'inactive']) state?: 'active' | 'inactive';
}

export class CreateCompanyDto extends CompanyFieldsDto {
  @IsString() @Length(2, 120) name!: string;
}

export class UpdateCompanyDto extends CompanyFieldsDto {
  @IsOptional() @IsString() @Length(2, 120) name?: string;
}

export class CreateVesselDto {
  @IsString() @Length(2, 60) name!: string;
  /** IMO number (sea), ENI number (inland) or terminal reference. */
  @IsString() @Length(3, 20) ref!: string;
  /** Ship type code from the workspace's list. */
  @IsString() @Length(1, 20) type!: string;
  @IsUUID() companyId!: string;
  @IsOptional() @IsString() @MaxLength(60) flag?: string;
  @IsOptional() @IsInt() @Min(1850) @Max(2100) built?: number;
  @IsOptional() @IsString() @MaxLength(60) homePort?: string;
  @IsOptional() @IsString() @MaxLength(120) owner?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(10) @IsEmail({}, { each: true }) invoiceEmails?: string[];
}

export class UpdateVesselDto {
  @IsOptional() @IsString() @Length(2, 60) name?: string;
  /** To correct a mistyped number: it is checked as for a new ship. */
  @IsOptional() @IsString() @Length(3, 20) ref?: string;
  @IsOptional() @IsString() @MaxLength(120) owner?: string;
  /** False: no longer in the programme. */
  @IsOptional() @IsBoolean() active?: boolean;
  /** Where this ship's invoices go instead of the company's invoice address. Empty: the company's. */
  @IsOptional() @IsArray() @ArrayMaxSize(10) @IsEmail({}, { each: true }) invoiceEmails?: string[];
  @IsOptional() @IsString() @Length(1, 20) type?: string;
  @IsOptional() @IsUUID() companyId?: string;
  @IsOptional() @IsString() @MaxLength(60) flag?: string;
  @IsOptional() @IsInt() @Min(1850) @Max(2100) built?: number;
  @IsOptional() @IsString() @MaxLength(60) homePort?: string;
}

/** Which of the company's vessels a company contact covers. */
export class ContactVesselsDto {
  @IsBoolean() allVessels!: boolean;
  /** Needed when allVessels is false: at least one vessel of the contact's company. */
  @IsOptional() @IsArray() @ArrayMaxSize(500) @IsUUID('4', { each: true }) vesselIds?: string[];
}

/** The company's own people. An email address may be missing: the register has some with only a phone number. */
export class CreateCompanyContactDto {
  @IsString() @Length(2, 120) name!: string;
  @IsOptional() @IsString() @MaxLength(80) role?: string;
  @IsOptional() @IsEmail() email?: string;
  @IsOptional() @IsString() @MaxLength(40) phone?: string;
  @IsOptional() @IsBoolean() main?: boolean;
}

export class UpdateCompanyContactDto {
  @IsOptional() @IsString() @Length(2, 120) name?: string;
  @IsOptional() @IsString() @MaxLength(80) role?: string;
  @IsOptional() @IsEmail() email?: string;
  @IsOptional() @IsString() @MaxLength(40) phone?: string;
  @IsOptional() @IsBoolean() main?: boolean;
}

export class CreateVesselContactDto {
  @IsString() @Length(2, 120) name!: string;
  /** Job title or role, like "Master" or "Technical superintendent". */
  @IsOptional() @IsString() @MaxLength(80) role?: string;
  @IsEmail() email!: string;
  @IsOptional() @IsString() @MaxLength(40) phone?: string;
  @IsOptional() @IsBoolean() main?: boolean;
}

export class UpdateVesselContactDto {
  @IsOptional() @IsString() @Length(2, 120) name?: string;
  @IsOptional() @IsString() @MaxLength(80) role?: string;
  @IsOptional() @IsEmail() email?: string;
  @IsOptional() @IsString() @MaxLength(40) phone?: string;
  @IsOptional() @IsBoolean() main?: boolean;
}
