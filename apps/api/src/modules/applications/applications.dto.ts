import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

export const DECISIONS = ['review', 'accept', 'ask', 'decline'] as const;
export type Decision = (typeof DECISIONS)[number];

export class DecideDto {
  /** review: start (or resume) the initial review; accept: initial review passed; ask: ask the client for more; decline. */
  @IsIn(DECISIONS) decision!: Decision;
  /** Required for ask and decline: what the client is told. */
  @IsOptional() @IsString() @MaxLength(2000) note?: string;
}
