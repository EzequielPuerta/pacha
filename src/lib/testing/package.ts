import { existsSync, readFileSync, statSync } from 'node:fs';
import { isBuiltin } from 'node:module';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

export interface PackageConformanceOptions {
	/** Subpaths the plugin offers besides `.`, `./client` and `./testing`, such as `./collab`. */
	extras?: string[];
}

const ENTRIES = ['.', './client', './testing'];

/** Value imports only: `import type` and `export type` are erased, so they are safe anywhere. */
function valueImports(file: string): string[] {
	let code = readFileSync(file, 'utf8');
	if (file.endsWith('.svelte'))
		code = [...code.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script(?:\s[^>]*)?>/gi)]
			.map((m) => m[1])
			.join('\n');
	const found: string[] = [];
	const from =
		/^[ \t]*(?:import|export)\s+(type\s+)?(\{[^}]*\}|\*(?:\s+as\s+[\w$]+)?|[\w$]+(?:\s*,\s*(?:\{[^}]*\}|\*\s+as\s+[\w$]+))?)\s*from\s*['"]([^'"]+)['"]/gm;
	for (const [, type, clause, specifier] of code.matchAll(from)) {
		const onlyTypes =
			clause.startsWith('{') &&
			clause
				.slice(1, -1)
				.split(',')
				.every((name) => !name.trim() || name.trim().startsWith('type '));
		if (!type && !onlyTypes) found.push(specifier);
	}
	for (const [, specifier] of code.matchAll(/^[ \t]*import\s*['"]([^'"]+)['"]/gm))
		found.push(specifier);
	// `import('x').Name` is a type; `import('x')` and `import('x').then` load code.
	for (const [, specifier] of code.matchAll(/\bimport\(\s*['"]([^'"]+)['"]\s*\)(?!\.(?!then\b))/g))
		found.push(specifier);
	return found;
}

function sourceFile(path: string): string | undefined {
	const candidates = [path, path.replace(/\.js$/, '.ts'), `${path}.ts`, join(path, 'index.ts')];
	return candidates.find((candidate) => existsSync(candidate) && statSync(candidate).isFile());
}

function local(specifier: string, importer: string, lib: string): string | undefined {
	if (specifier.startsWith('.')) return resolve(dirname(importer), specifier);
	if (specifier === '$lib' || specifier.startsWith('$lib/')) return join(lib, specifier.slice(5));
	return undefined;
}

function serverOnlyPackage(specifier: string): boolean {
	if (
		isBuiltin(specifier) ||
		specifier === '$app/server' ||
		/^\$env\/\w+\/private$/.test(specifier)
	)
		return true;
	// pacha's root, and every plugin's root, are server entries.
	return (
		/^@pacha-cms\/[a-z0-9-]+$/.test(specifier) ||
		specifier === '@pacha-cms/core/testing' ||
		specifier === '@pacha-cms/core/blobs/filesystem'
	);
}

/** Everything that would take server code to the browser, following the imports from `entry`. */
function leaks(entry: string, lib: string, serverFolders: string[]): string[] {
	const problems: string[] = [];
	const seen = new Set<string>();
	const visit = (file: string, chain: string[]) => {
		if (seen.has(file)) return;
		seen.add(file);
		const path = [...chain, relative(lib, file)];
		if (serverFolders.some((folder) => relative(lib, file).startsWith(folder + sep))) {
			problems.push(path.join(' → '));
			return;
		}
		if (!/\.(ts|js|svelte)$/.test(file)) return;
		for (const specifier of valueImports(file)) {
			const target = local(specifier, file, lib);
			if (target === undefined) {
				if (serverOnlyPackage(specifier)) problems.push([...path, specifier].join(' → '));
				continue;
			}
			const resolved = sourceFile(target);
			if (resolved) visit(resolved, path);
			else problems.push([...path, `${specifier} (not found)`].join(' → '));
		}
	};
	visit(entry, []);
	return problems;
}

function exportsFactory(file: string, lib: string, seen = new Set<string>()): boolean {
	if (seen.has(file)) return false;
	seen.add(file);
	const code = readFileSync(file, 'utf8');
	if (/^export\s+(?:async\s+)?(?:function|const)\s+create[A-Z]/m.test(code)) return true;
	if (/^export\s*\{[^}]*\bcreate[A-Z]\w*[^}]*\}/m.test(code)) return true;
	return [...code.matchAll(/^export\s*\*\s*from\s*['"]([^'"]+)['"]/gm)].some((match) => {
		const target = local(match[1], file, lib);
		const resolved = target && sourceFile(target);
		return !!resolved && exportsFactory(resolved, lib, seen);
	});
}

/** The source file behind a subpath of `exports`: `./dist/x.js` is built from `src/lib/x.ts`. */
function entrySource(root: string, target: unknown): string | undefined {
	const conditions = target as { svelte?: string; default?: string } | string;
	const built =
		typeof conditions === 'string' ? conditions : (conditions.svelte ?? conditions.default);
	return built ? sourceFile(join(root, built.replace(/^\.\/dist\//, 'src/lib/'))) : undefined;
}

/** The three rules of a plugin package, as lists of what breaks them. Empty lists mean it conforms. */
export function inspectPackage(root: string | URL, options: PackageConformanceOptions = {}) {
	const folder = root instanceof URL ? fileURLToPath(root) : resolve(root);
	const lib = join(folder, 'src', 'lib');
	const exports: Record<string, unknown> =
		JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8')).exports ?? {};
	const extras = options.extras ?? [];

	const unexpected = Object.keys(exports).filter(
		(key) => !ENTRIES.includes(key) && !extras.includes(key)
	);

	const main = entrySource(folder, exports['.'] ?? '');
	const factory =
		main && exportsFactory(main, lib)
			? []
			: ["the '.' entry must export the plugin's createX factory"];

	let leaked: string[] = [];
	if (exports['./client']) {
		const client = entrySource(folder, exports['./client']);
		const serverFolders = ['server', 'testing', ...extras.map((extra) => extra.slice(2))];
		leaked = client ? leaks(client, lib, serverFolders) : ["'./client' points to no source file"];
	}

	return { unexpected, factory, leaked };
}

/**
 * The entry points every pacha plugin has: `.` is the server, `./client` is the browser. Run it from a plugin's tests:
 * `packageConformance(new URL('..', import.meta.url))`.
 */
export function packageConformance(
	root: string | URL,
	options: PackageConformanceOptions = {}
): void {
	const inspect = () => inspectPackage(root, options);
	describe('Package conformance', () => {
		it("has no subpaths besides '.', './client', './testing' and the declared extras", () => {
			expect(inspect().unexpected).toEqual([]);
		});
		it("exports the plugin's factory from '.'", () => {
			expect(inspect().factory).toEqual([]);
		});
		it("reaches no server code from './client'", () => {
			expect(inspect().leaked).toEqual([]);
		});
	});
}
