import { Controller, Get } from '@nestjs/common';
import { SignedIn } from '../../auth/access.decorators';
import { CurrentActor, type Actor } from '../../auth/actor';

@Controller('me')
export class MeController {
  /** The signed-in staff member: roles, workspaces and the permissions they add up to. */
  @Get()
  @SignedIn()
  me(@CurrentActor() actor: Actor) {
    return { id: actor.staffId, name: actor.name, email: actor.email, roles: actor.roles, schemes: actor.schemes, permissions: actor.perms };
  }
}
