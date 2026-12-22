import { error, fail } from '@sveltejs/kit';
import { notes } from '$lib/server/pacha';

export const load = async ({ locals }) => {
	if (!locals.can('notes.entries.write')) error(403, 'Missing the notes.entries.write permission');
	return { notes: await notes.list() };
};

export const actions = {
	create: async ({ request, locals }) => {
		if (!locals.can('notes.entries.write'))
			error(403, 'Missing the notes.entries.write permission');
		const form = await request.formData();
		try {
			await notes.create({
				title: String(form.get('title') ?? ''),
				body: String(form.get('body') ?? '')
			});
		} catch (e) {
			return fail(400, { message: (e as Error).message });
		}
	},
	remove: async ({ request, locals }) => {
		if (!locals.can('notes.entries.write'))
			error(403, 'Missing the notes.entries.write permission');
		await notes.remove(String((await request.formData()).get('id')));
	}
};
