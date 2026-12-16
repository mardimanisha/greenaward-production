import { ArrayMaxSize, ArrayMinSize, IsArray, IsEmail, IsOptional, IsString, MaxLength } from 'class-validator';

/** Send a report to client contacts. Each address must be a contact of the vessel or its company. */
export class ShareDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(10) @IsEmail({}, { each: true }) to!: string[];
  /** A short message shown above the report. */
  @IsOptional() @IsString() @MaxLength(2000) message?: string;
}
