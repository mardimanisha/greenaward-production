import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Put } from '@nestjs/common';
import type { SchemeKey } from '@gaf/checklist-schema';
import { RequirePermission } from '../../auth/access.decorators';
import { CurrentActor, type Actor } from '../../auth/actor';
import { ContactVesselsDto, CreateCompanyContactDto, CreateCompanyDto, CreateVesselContactDto, CreateVesselDto, UpdateCompanyContactDto, UpdateCompanyDto, UpdateVesselContactDto, UpdateVesselDto } from './register.dto';
import { RegisterService } from './register.service';

/** Companies, and changes to ships. Reading ships stays in vessels.controller.ts. */
@Controller()
export class RegisterController {
  constructor(private readonly register: RegisterService) {}

  @Get(':scheme/companies') @RequirePermission('register.view')
  companies(@Param('scheme') scheme: SchemeKey) { return this.register.companies(scheme); }

  @Get(':scheme/ship-types') @RequirePermission('register.view', 'checklists.manage', 'applications.view', 'results.view')
  shipTypes(@Param('scheme') scheme: SchemeKey) { return this.register.shipTypes(scheme); }

  @Post(':scheme/companies') @RequirePermission('register.manage')
  createCompany(@CurrentActor() a: Actor, @Param('scheme') scheme: SchemeKey, @Body() dto: CreateCompanyDto) { return this.register.createCompany(a, scheme, dto); }

  @Patch('companies/:id') @RequirePermission('register.manage')
  updateCompany(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateCompanyDto) { return this.register.updateCompany(a, id, dto); }

  @Post(':scheme/vessels') @RequirePermission('register.manage')
  createVessel(@CurrentActor() a: Actor, @Param('scheme') scheme: SchemeKey, @Body() dto: CreateVesselDto) { return this.register.createVessel(a, scheme, dto); }

  @Patch('vessels/:id') @RequirePermission('register.manage')
  updateVessel(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateVesselDto) { return this.register.updateVessel(a, id, dto); }

  @Put('company-contacts/:id/vessels') @RequirePermission('register.manage')
  setContactVessels(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ContactVesselsDto) {
    return this.register.setContactVessels(actor, id, dto);
  }

  @Post('companies/:id/contacts') @RequirePermission('register.manage')
  addCompanyContact(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateCompanyContactDto) { return this.register.addCompanyContact(a, id, dto); }

  @Patch('company-contacts/:id') @RequirePermission('register.manage')
  updateCompanyContact(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateCompanyContactDto) { return this.register.updateCompanyContact(a, id, dto); }

  @Delete('company-contacts/:id') @RequirePermission('register.manage')
  removeCompanyContact(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string) { return this.register.removeCompanyContact(a, id); }

  @Post('vessels/:id/contacts') @RequirePermission('register.manage')
  addVesselContact(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateVesselContactDto) { return this.register.addVesselContact(a, id, dto); }

  @Patch('vessel-contacts/:id') @RequirePermission('register.manage')
  updateVesselContact(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateVesselContactDto) { return this.register.updateVesselContact(a, id, dto); }

  @Delete('vessel-contacts/:id') @RequirePermission('register.manage')
  removeVesselContact(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string) { return this.register.removeVesselContact(a, id); }
}
