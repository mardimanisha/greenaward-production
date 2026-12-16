import { ArrayMinSize, ArrayUnique, IsArray, IsEmail, IsIn, IsOptional, IsString, Length } from 'class-validator';
import { ROLE_IDS, type RoleId } from '@gaf/access';
import type { SchemeKey } from '@gaf/checklist-schema';

/** Roles an administrator can give. Administrator itself is never given through the API. */
export const ASSIGNABLE_ROLES = ROLE_IDS.filter((r) => r !== 'admin');
const SCHEMES: SchemeKey[] = ['sea', 'inland'];

export class InviteStaffDto {
  @IsString() @Length(2, 120) name!: string;
  @IsEmail() email!: string;
  @IsArray() @ArrayMinSize(1) @ArrayUnique() @IsIn(ASSIGNABLE_ROLES, { each: true }) roles!: RoleId[];
  @IsArray() @ArrayMinSize(1) @ArrayUnique() @IsIn(SCHEMES, { each: true }) schemes!: SchemeKey[];
}

export class UpdateStaffDto {
  @IsOptional() @IsString() @Length(2, 120) name?: string;
  @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayUnique() @IsIn(ASSIGNABLE_ROLES, { each: true }) roles?: RoleId[];
  @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayUnique() @IsIn(SCHEMES, { each: true }) schemes?: SchemeKey[];
}

/** Approving a request can adjust what was asked for. */
export class ApproveStaffDto extends UpdateStaffDto {}
