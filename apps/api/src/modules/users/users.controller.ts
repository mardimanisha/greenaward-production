import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { HasSession, Public, RequirePermission, SignedIn } from '../../auth/access.decorators';
import { CurrentActor, CurrentClaims, type Actor } from '../../auth/actor';
import type { TokenClaims } from '../../auth/token-verifier';
import { ApproveStaffDto, InviteStaffDto, UpdateStaffDto } from './users.dto';
import { UsersService } from './users.service';

/** Users and roles, for the administrator. */
@Controller('users')
@RequirePermission('users.manage')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get() list() { return this.users.list(); }
  @Post() invite(@CurrentActor() a: Actor, @Body() dto: InviteStaffDto) { return this.users.invite(a, dto); }
  @Patch(':id') update(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateStaffDto) { return this.users.update(a, id, dto); }
  @Post(':id/approve') @HttpCode(200) approve(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ApproveStaffDto) { return this.users.approve(a, id, dto); }
  @Post(':id/decline') @HttpCode(200) decline(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string) { return this.users.decline(a, id); }
  @Post(':id/deactivate') @HttpCode(200) deactivate(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string) { return this.users.deactivate(a, id); }
  @Post(':id/reactivate') @HttpCode(200) reactivate(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string) { return this.users.reactivate(a, id); }
  @Post(':id/reinvite') @HttpCode(200) reinvite(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string) { return this.users.reinvite(a, id); }
  /** Permanently removes a deactivated person from the list. */
  @Delete(':id') @HttpCode(204) async remove(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string) { await this.users.remove(a, id); }
  /** Removes the person's authenticator app; their next sign-in asks them to connect one with a QR code. */
  @Post(':id/reset-2fa') @HttpCode(200) resetAuthenticator(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string) { return this.users.resetAuthenticator(a, id); }
}

/** What the console's sign-in, sign-up and invitation pages need. */
@Controller()
export class StaffAccessController {
  constructor(private readonly users: UsersService) {}

  /** Is the signed-in person approved? Asked right after the password, before the authenticator step. */
  @Get('staff-access') @HasSession()
  access(@CurrentClaims() c: TokenClaims) { return this.users.access(c); }

  /** A staff sign-up without a record asks for access. */
  @Post('staff-access/request') @HttpCode(200) @HasSession()
  request(@CurrentClaims() c: TokenClaims) { return this.users.requestAccess(c); }

  @Get('invites/:token') @Public()
  readInvite(@Param('token', ParseUUIDPipe) token: string) { return this.users.readInvite(token); }

  @Post('invites/:token/accept') @HttpCode(200) @HasSession()
  acceptInvite(@CurrentClaims() c: TokenClaims, @Param('token', ParseUUIDPipe) token: string) { return this.users.acceptInvite(c, token); }

  /** Records the sign-in date once the authenticator step is done. */
  @Post('me/sign-in') @HttpCode(204) @SignedIn()
  async signedIn(@CurrentActor() a: Actor) { await this.users.touchSignIn(a); }
}
