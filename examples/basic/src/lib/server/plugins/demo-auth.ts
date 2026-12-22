import { definePlugin } from '@pacha-cms/core';

/**
 * A fake "login" so the example depends on nothing else: the `role` cookie says who you are.
 * In a real project `@pacha-cms/chakana` replaces this plugin (see docs/quick-start.md).
 */
const ROLES: Record<string, string[]> = {
	viewer: [],
	editor: ['notes.entries.write']
};

export const demoAuth = definePlugin({
	name: 'demo-auth',
	handle: async ({ event, resolve }) => {
		const role = event.cookies.get('role');
		const permissions = role ? ROLES[role] : undefined;
		event.locals.user = permissions ? { name: role!, permissions } : null;
		event.locals.can = (permission) => event.locals.user?.permissions.includes(permission) ?? false;
		return resolve(event);
	}
});
