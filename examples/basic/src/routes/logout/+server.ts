import { redirect } from '@sveltejs/kit';

export const GET = ({ cookies }) => {
	cookies.delete('role', { path: '/' });
	redirect(303, '/');
};
