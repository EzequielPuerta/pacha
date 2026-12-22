import { redirect } from '@sveltejs/kit';

export const actions = {
	default: async ({ request, cookies }) => {
		const role = String((await request.formData()).get('role'));
		cookies.set('role', role, { path: '/', httpOnly: true, sameSite: 'lax', maxAge: 60 * 60 });
		redirect(303, '/admin');
	}
};
