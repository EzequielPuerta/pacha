import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { inspectPackage } from '../src/lib/testing/package.js';

const roots: string[] = [];
afterEach(() => {
	while (roots.length) rmSync(roots.pop()!, { recursive: true, force: true });
});

const entry = (path: string) => ({ default: `./dist/${path}` });
const valid = { '.': entry('index.js'), './client': entry('client/index.js') };

function plugin(files: Record<string, string>, exports: Record<string, unknown> = valid) {
	const root = mkdtempSync(join(tmpdir(), 'pacha-package-'));
	roots.push(root);
	const all = {
		'package.json': JSON.stringify({ exports }),
		'src/lib/index.ts': "export * from './server/index.js';",
		'src/lib/server/index.ts': 'export function createDemo() {}',
		'src/lib/client/index.ts': '',
		...files
	};
	for (const [path, content] of Object.entries(all)) {
		mkdirSync(dirname(join(root, path)), { recursive: true });
		writeFileSync(join(root, path), content);
	}
	return root;
}

const leaked = (client: string, files: Record<string, string> = {}) =>
	inspectPackage(plugin({ 'src/lib/client/index.ts': client, ...files })).leaked;

describe('package conformance', () => {
	it('accepts a plugin that follows the convention', () => {
		const root = plugin({
			'src/lib/client/index.ts': [
				"export { default as View } from './View.svelte';",
				"export { helper } from '../shared.js';",
				"import type { Demo } from '../server/index.js';",
				"import { type Other } from '../server/index.js';"
			].join('\n'),
			'src/lib/client/View.svelte':
				"<script lang=\"ts\">\n\timport { text } from '@pacha-cms/core/collections';\n\tlet x: import('@pacha-cms/core').Plugin;\n</script>\n<p>import fs from 'node:fs'</p>",
			'src/lib/shared.ts': 'export const helper = 1;'
		});
		expect(inspectPackage(root)).toEqual({ unexpected: [], factory: [], leaked: [] });
	});

	it('rejects a subpath nobody declared, and accepts it once declared', () => {
		const root = plugin({}, { ...valid, './systems': entry('systems/index.js') });
		expect(inspectPackage(root).unexpected).toEqual(['./systems']);
		expect(inspectPackage(root, { extras: ['./systems'] }).unexpected).toEqual([]);
	});

	it('rejects a root without a factory', () => {
		const root = plugin({ 'src/lib/index.ts': "export type { X } from './types.js';" });
		expect(inspectPackage(root).factory).toHaveLength(1);
	});

	it('follows imports down to a Node module', () => {
		const problems = leaked("export * from '../a.js';", {
			'src/lib/a.ts': "import { b } from './b.js';",
			'src/lib/b.ts': "import { x } from 'node:crypto';"
		});
		expect(problems).toEqual(['client/index.ts → a.ts → b.ts → node:crypto']);
	});

	it.each([
		["export { createDemo } from '../server/index.js';"],
		["export { createDemo } from '../index.js';"],
		["export { createPacha } from '@pacha-cms/core';"],
		["export { createOther } from '@pacha-cms/other';"],
		["import '$lib/server/index.js';"],
		["export const load = () => import('../server/index.js');"],
		["import { env } from '$env/dynamic/private';"],
		["import {\n\ttype A,\n\tcreateDemo\n} from '../server/index.js';"]
	])('rejects %s', (code) => {
		expect(leaked(code)).toHaveLength(1);
	});

	it('reports an import it cannot follow', () => {
		expect(leaked("export * from './missing.js';")[0]).toContain('not found');
	});
});
