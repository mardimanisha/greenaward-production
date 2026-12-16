import { IsOptional, IsUUID } from 'class-validator';

/** Raise the invoice for one thing that is waiting: an approved audit, or an accepted application's application fee. */
export class RaiseInvoiceDto {
  @IsOptional() @IsUUID() auditId?: string;
  @IsOptional() @IsUUID() applicationId?: string;
}
