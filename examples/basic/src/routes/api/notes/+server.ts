import { error, json } from '@sveltejs/kit';
import { notes } from '$lib/server/pacha';

// An HTTP route that exposes the plugin's service. Reading is public; writing needs the plugin's permission.
export const GET = async () => json(await notes.list());

export const POST = async ({ request, locals }) => {
	if (!locals.can('notes.entries.write')) error(403, 'Missing the notes.entries.write permission');
	const body = await request.json();
	return json(
		await notes.create({ title: String(body.title ?? ''), body: String(body.body ?? '') }),
		{ status: 201 }
	);
};
