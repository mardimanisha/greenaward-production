import { Body, Controller, Delete, ForbiddenException, Get, HttpCode, NotFoundException, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ClientAccess, ClientSignIn, Public } from '../../auth/access.decorators';
import { ClientCompany, CurrentClaims, CurrentClient, type ClientActor, type ClientWorkspace } from '../../auth/actor';
import type { TokenClaims } from '../../auth/token-verifier';
import {
  AddFilesDto, Co2ReportDto, RegisterDto, ContactDto, RequestAuditChangeDto, RespondFindingDto, SubmitApplicationDto, UpdateContactDto, UpdateOrganisationDto,
} from './portal.dto';
import { PortalService } from './portal.service';

/**
 * Client Portal routes. A client sees and changes only their own company's records, one company per workspace.
 * The access guard checks the `:scheme` in the path against the workspaces the person has a company in.
 */
@Controller('portal')
export class PortalController {
  constructor(private readonly portal: PortalService) {}

  /** After email and password: links an invited contact, registers the sign-up's company if new, lists the person's companies. */
  @Post('sign-in')
  @HttpCode(200)
  @ClientSignIn()
  signIn(@CurrentClaims() claims: TokenClaims) {
    return this.portal.signIn(claims);
  }

  /**
   * Register your ship or vessel: open to anyone, like the form on greenaward.org. Creates the account (Supabase sends
   * a confirmation email), the company and the application. The person logs in afterwards to follow it.
   */
  @Post('register/:scheme')
  @Public()
  register(@Param('scheme') scheme: string, @Body() dto: RegisterDto) {
    if (scheme !== 'sea' && scheme !== 'inland') throw new NotFoundException();
    return this.portal.register(scheme, dto);
  }

  @Get('me')
  @ClientAccess()
  me(@CurrentClient() client: ClientActor) {
    return this.portal.me(client.userId, client.email);
  }

  /** Everything the portal shows for one workspace: organisation, vessels, applications, audits, findings, certificates, invoices, CO2. */
  @Get(':scheme')
  @ClientAccess()
  workspace(@ClientCompany() w: ClientWorkspace) {
    return this.portal.workspace(w);
  }

  /**
   * A new application. Open to any client sign-in: someone applying in a workspace where they have no company yet
   * gets the company from their sign-up form registered first.
   */
  @Post(':scheme/applications')
  @ClientSignIn()
  async apply(@CurrentClaims() claims: TokenClaims, @Param('scheme') scheme: string, @Body() dto: SubmitApplicationDto) {
    if (scheme !== 'sea' && scheme !== 'inland') throw new NotFoundException();
    const w = await this.portal.ensureCompany(claims, scheme);
    if ('problem' in w) throw new ForbiddenException(w.problem);
    return this.portal.submitApplication({ userId: claims.sub, email: claims.email }, w, dto);
  }

  @Post(':scheme/applications/:id/files')
  @ClientAccess()
  addFiles(@CurrentClient() client: ClientActor, @ClientCompany() w: ClientWorkspace, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AddFilesDto) {
    return this.portal.addApplicationFiles(client, w, id, dto);
  }

  @Post(':scheme/audits/:id/confirm')
  @HttpCode(200)
  @ClientAccess()
  confirmAudit(@CurrentClient() client: ClientActor, @ClientCompany() w: ClientWorkspace, @Param('id', ParseUUIDPipe) id: string) {
    return this.portal.confirmAudit(client, w, id);
  }

  @Post(':scheme/audits/:id/request-change')
  @HttpCode(200)
  @ClientAccess()
  requestAuditChange(@CurrentClient() client: ClientActor, @ClientCompany() w: ClientWorkspace, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RequestAuditChangeDto) {
    return this.portal.requestAuditChange(client, w, id, dto);
  }

  @Post(':scheme/findings/:id/respond')
  @HttpCode(200)
  @ClientAccess()
  respondFinding(@CurrentClient() client: ClientActor, @ClientCompany() w: ClientWorkspace, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RespondFindingDto) {
    return this.portal.respondFinding(client, w, id, dto);
  }

  @Post(':scheme/co2')
  @ClientAccess()
  addCo2(@CurrentClient() client: ClientActor, @ClientCompany() w: ClientWorkspace, @Body() dto: Co2ReportDto) {
    return this.portal.addCo2Report(client, w, dto);
  }

  @Patch(':scheme/organisation')
  @ClientAccess()
  updateOrganisation(@CurrentClient() client: ClientActor, @ClientCompany() w: ClientWorkspace, @Body() dto: UpdateOrganisationDto) {
    return this.portal.updateOrganisation(client, w, dto);
  }

  @Post(':scheme/contacts')
  @ClientAccess()
  addContact(@CurrentClient() client: ClientActor, @ClientCompany() w: ClientWorkspace, @Body() dto: ContactDto) {
    return this.portal.addContact(client, w, dto);
  }

  @Patch(':scheme/contacts/:id')
  @ClientAccess()
  updateContact(@CurrentClient() client: ClientActor, @ClientCompany() w: ClientWorkspace, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateContactDto) {
    return this.portal.updateContact(client, w, id, dto);
  }

  @Delete(':scheme/contacts/:id')
  @ClientAccess()
  removeContact(@CurrentClient() client: ClientActor, @ClientCompany() w: ClientWorkspace, @Param('id', ParseUUIDPipe) id: string) {
    return this.portal.removeContact(client, w, id);
  }
}
