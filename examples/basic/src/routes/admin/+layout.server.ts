import { redirect } from '@sveltejs/kit';
import { pacha } from '$lib/server/pacha';

export const load = ({ locals }) => {
	if (!locals.user) redirect(303, '/login');
	return {
		user: locals.user.name,
		// Plugins build the menu; each person sees only what their permissions allow.
		nav: pacha.adminNav(locals.can).map(({ label, href }) => ({ label, href }))
	};
};
