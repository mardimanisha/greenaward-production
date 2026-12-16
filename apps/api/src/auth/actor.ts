import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Permission, RoleId } from '@gaf/access';
import type { SchemeKey } from '@gaf/checklist-schema';
import type { TokenClaims } from './token-verifier';

/** The signed-in, active staff member making the request. */
export interface Actor {
  userId: string;
  staffId: string;
  name: string;
  email: string;
  roles: RoleId[];
  schemes: SchemeKey[];
  perms: Permission[];
}

/** A client company the signed-in person is an Active portal contact of, in one workspace. */
export interface ClientWorkspace {
  scheme: SchemeKey;
  companyId: string;
  companyName: string;
  contactId: string;
}

/** The signed-in Client Portal user: one company per workspace at most. */
export interface ClientActor {
  userId: string;
  email?: string;
  workspaces: ClientWorkspace[];
  /** The workspace named by `:scheme` in the path, when the route has one. */
  current?: ClientWorkspace;
}

export interface ActorRequest {
  headers: Record<string, string | string[] | undefined>;
  params?: Record<string, string>;
  claims?: TokenClaims;
  actor?: Actor;
  client?: ClientActor;
}

/** Puts the request's Actor into a route handler argument. Only on routes that are not @Public(). */
export const CurrentActor = createParamDecorator((_: unknown, ctx: ExecutionContext): Actor => {
  const actor = ctx.switchToHttp().getRequest<ActorRequest>().actor;
  if (!actor) throw new Error('CurrentActor used on a route without a signed-in staff member.');
  return actor;
});

/** The checked sign-in token. On @HasSession() routes and every route that needs a staff member. */
export const CurrentClaims = createParamDecorator((_: unknown, ctx: ExecutionContext): TokenClaims => {
  const claims = ctx.switchToHttp().getRequest<ActorRequest>().claims;
  if (!claims) throw new Error('CurrentClaims used on a route without a sign-in.');
  return claims;
});

/** The signed-in client, on @ClientAccess() routes. */
export const CurrentClient = createParamDecorator((_: unknown, ctx: ExecutionContext): ClientActor => {
  const client = ctx.switchToHttp().getRequest<ActorRequest>().client;
  if (!client) throw new Error('CurrentClient used on a route without @ClientAccess().');
  return client;
});

/** The client's company in the `:scheme` of the path, on @ClientAccess() routes with a `:scheme`. */
export const ClientCompany = createParamDecorator((_: unknown, ctx: ExecutionContext): ClientWorkspace => {
  const current = ctx.switchToHttp().getRequest<ActorRequest>().client?.current;
  if (!current) throw new Error('ClientCompany used on a route without @ClientAccess() and :scheme.');
  return current;
});
