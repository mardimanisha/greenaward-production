import { SetMetadata } from '@nestjs/common';
import type { Permission } from '@gaf/access';

/**
 * Every route must say who may call it, or the access guard refuses it:
 *   @Public()                         anyone, no sign-in (health check, invitation page)
 *   @HasSession()                     a valid sign-in, before the authenticator step and without a staff record
 *                                     (access check, access request, accepting an invitation)
 *   @SignedIn()                       any active staff member
 *   @RequirePermission('a', 'b')      active staff with at least one of these permissions
 *   @ClientSignIn()                   any client sign-in (email and password; no authenticator step), with a company
 *                                     or not yet (the portal's sign-in step, and applying in a new workspace)
 *   @ClientAccess()                   a client with an Active portal contact (no authenticator step); a `:scheme` must be one
 *                                     of their workspaces, and the route sees only that company's records
 */
export const ACCESS_RULE = 'gaf:access';
export type AccessRule =
  | { kind: 'public' } | { kind: 'session' } | { kind: 'signed-in' } | { kind: 'permission'; any: Permission[] }
  | { kind: 'client-sign-in' } | { kind: 'client' };

export const Public = () => SetMetadata(ACCESS_RULE, { kind: 'public' } satisfies AccessRule);
export const HasSession = () => SetMetadata(ACCESS_RULE, { kind: 'session' } satisfies AccessRule);
export const SignedIn = () => SetMetadata(ACCESS_RULE, { kind: 'signed-in' } satisfies AccessRule);
export const RequirePermission = (...any: [Permission, ...Permission[]]) => SetMetadata(ACCESS_RULE, { kind: 'permission', any } satisfies AccessRule);
export const ClientSignIn = () => SetMetadata(ACCESS_RULE, { kind: 'client-sign-in' } satisfies AccessRule);
export const ClientAccess = () => SetMetadata(ACCESS_RULE, { kind: 'client' } satisfies AccessRule);
