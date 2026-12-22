import { pacha } from '$lib/server/pacha';

export const load = () => ({
	plugins: pacha.plugins.map((p) => ({
		name: p.name,
		requires: p.requires ?? [],
		hasHook: Boolean(p.handle)
	})),
	permissions: pacha.permissions()
});
