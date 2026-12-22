import { defineSystem } from './token.js';

/**
 * "May this person do this?", as every plugin that needs to ask it sees it. The plugin that knows who people are and what their roles
 * grant (chakana) provides it; a plugin that protects something asks for it, and declares the permission it checks, so an administrator
 * can give that permission to a role. A plugin that needs it says so with `requires: [AuthorizerSystem]`, and pacha refuses to start without one.
 *
 *   if (!(await pacha.system(AuthorizerSystem).can(user, 'yuyay.log.read'))) error(403);
 */
export interface AuthorizerSystem {
	/** `false` for someone who does not exist or is inactive. Superusers may do anything. */
	can(user: { id?: string; email: string }, permission: string): Promise<boolean>;
}

/** The token for `AuthorizerSystem`. Named `pacha.authorizer`, so whichever plugin knows about people can provide it. */
export const AuthorizerSystem = defineSystem<AuthorizerSystem>('pacha.authorizer');
