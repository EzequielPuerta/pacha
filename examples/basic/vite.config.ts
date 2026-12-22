import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
	plugins: [sveltekit()],
	// pacha comes from this same repo, so make sure there is a single copy of SvelteKit and Svelte.
	resolve: { dedupe: ['@sveltejs/kit', 'svelte'] },
	test: { include: ['tests/**/*.test.ts'] }
});
