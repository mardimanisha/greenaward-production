import { Type } from 'class-transformer';
import { SEVERITIES } from '@gaf/checklist-schema';
import { ArrayMaxSize, ArrayMinSize, ValidateIf, IsArray, IsDateString, IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Max, Min, ValidateNested, IsBoolean } from 'class-validator';

export const ANSWER_VALUES = ['yes', 'no', 'na', 'ok', 'nok', 'pts'] as const;
export const LEVELS = ['Unknown', 'CCR 1', 'CCR 2', 'EU Stage V', 'Zero'] as const;

/** A checklist made in the builder: published at once, and put into the matrix cells it covers. */
export class PublishChecklistDto {
  @IsString() @Length(1, 120) name!: string;
  /** An existing checklist this is a new version of (same family key). */
  @IsOptional() @IsUUID() from?: string;
  /** Question keys, in display order. */
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(3000) @IsString({ each: true }) items!: string[];
  @IsArray() @ArrayMinSize(1) @IsString({ each: true }) auditTypes!: string[];
  @IsArray() @ArrayMinSize(1) @IsString({ each: true }) shipTypes!: string[];
  /** First day the version is used (today or later). Left out: it replaces the old version at once. */
  @IsOptional() @IsDateString({ strict: true }) startsOn?: string;
}

/** Moves the start date of a version that has not started yet; null calls it off. */
export class MoveChecklistStartDto {
  @ValidateIf((o: MoveChecklistStartDto) => o.startsOn !== null) @IsDateString({ strict: true }) startsOn!: string | null;
}

/** One matrix cell: which checklist a ship type gets for an audit type (null empties it). */
export class AssignChecklistDto {
  @IsString() @Length(1, 40) shipType!: string;
  @IsString() @Length(1, 40) auditType!: string;
  @IsOptional() @IsUUID() checklistId?: string | null;
}

/** The period the shared calendar shows. */
export class CalendarQueryDto {
  @IsDateString({ strict: true }) from!: string;
  @IsDateString({ strict: true }) to!: string;
}

export class PlanAuditDto {
  @IsUUID() vesselId!: string;
  /** Audit type code, e.g. "ship" or "office". */
  @IsString() @Length(1, 40) auditType!: string;
  @IsDateString({ strict: true }) plannedDate!: string;
  @IsOptional() @IsUUID() auditorUserId?: string;
  @IsOptional() @IsString() @Length(0, 200) place?: string;
  @IsOptional() @IsInt() @Min(1) @Max(30) days?: number;
  /** Email the date to the client's contacts (default yes). */
  @IsOptional() @IsBoolean() notifyClient?: boolean;
}

export class RescheduleAuditDto {
  @IsOptional() @IsDateString({ strict: true }) plannedDate?: string;
  @IsOptional() @IsUUID() auditorUserId?: string;  @IsOptional() @IsString() @Length(0, 200) place?: string;
  @IsOptional() @IsInt() @Min(1) @Max(30) days?: number;
  /** Email the change to the client's contacts when the date, place or length changed (default yes). */
  @IsOptional() @IsBoolean() notifyClient?: boolean;
}

export class AnswerDto {
  /** The question's key in the bank (the id the console uses), e.g. "OB-101.1". */
  @IsString() @Length(1, 60) question!: string;
  @IsOptional() @IsIn([...ANSWER_VALUES, null]) value?: (typeof ANSWER_VALUES)[number] | null;
  /** Inland List B: points given (0 to the question's maximum), with value "pts". */
  @IsOptional() @IsInt() @Min(0) @Max(1000) pts?: number | null;
  @IsOptional() @IsString() @Length(0, 4000) remark?: string;
  @IsOptional() @IsInt() @Min(0) @Max(100) photos?: number;
  /** Seagoing: the crew roles or departments the question was asked to. */
  @IsOptional() @IsArray() @ArrayMaxSize(40) @IsString({ each: true }) @Length(1, 80, { each: true }) asked?: string[];
  /** The answer's version the screen last saw. A different one means somebody else saved first (409). */
  @IsOptional() @IsInt() @Min(1) version?: number;
}

export class SaveAnswersDto {
  @IsArray() @ArrayMaxSize(1000) @ValidateNested({ each: true }) @Type(() => AnswerDto) answers!: AnswerDto[];
}

export class EngineDto {
  @IsString() @Length(1, 120) name!: string;
  @IsString() @Length(1, 60) app!: string;
  @IsString() @Length(1, 80) fuel!: string;
  @IsString() @Length(1, 40) after!: string;
  @IsIn(LEVELS) nox!: (typeof LEVELS)[number];
  @IsIn(LEVELS) pm!: (typeof LEVELS)[number];
  @IsOptional() @IsString() @Length(0, 20) kw?: string;
  @IsOptional() @IsString() @Length(0, 20) hours?: string;
}

export class SaveEnginesDto {
  @IsArray() @ArrayMaxSize(30) @ValidateNested({ each: true }) @Type(() => EngineDto) engines!: EngineDto[];
}

export class RaiseFindingDto {
  @IsIn(SEVERITIES) severity!: (typeof SEVERITIES)[number];
  @IsString() @Length(3, 4000) text!: string;
  @IsOptional() @IsString() @Length(1, 60) question?: string;
  @IsOptional() @IsDateString({ strict: true }) dueDate?: string;
}

export class CloseFindingDto {
  @IsString() @Length(3, 2000) note!: string;
}

export class ReturnAuditDto {
  @IsOptional() @IsString() @Length(0, 2000) note?: string;
}

export const DOCUMENTS = ['agenda', 'note', 'report', 'letter'] as const;
/** Marks one of the audit's documents as done today, saves the notes, or both. */
export class SaveDocumentsDto {
  @IsOptional() @IsIn(DOCUMENTS) done?: (typeof DOCUMENTS)[number];
  @IsOptional() @IsString() @Length(0, 20000) notes?: string;
}

/** Sets or clears the finding on one question of an audit: a severity raises or changes it, null removes it. */
export class SetFindingDto {
  @ValidateIf((_, v) => v !== null) @IsIn(SEVERITIES) severity!: (typeof SEVERITIES)[number] | null;
}
