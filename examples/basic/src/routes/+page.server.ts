import { notes } from '$lib/server/pacha';

export const load = async ({ locals }) => ({
	notes: await notes.list(),
	user: locals.user?.name ?? null
});
