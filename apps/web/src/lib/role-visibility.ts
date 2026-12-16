/**
 * Roles kept out of sight for now: not offered at sign-up, in the role editor or in the role preview.
 * Their rights stay defined (access.ts), so anyone who already has one keeps it. Empty this list to bring them back.
 */
export const HIDDEN_ROLES: string[] = ['research', 'business', 'viewer'];
export const isHiddenRole = (id: string) => HIDDEN_ROLES.includes(id);
