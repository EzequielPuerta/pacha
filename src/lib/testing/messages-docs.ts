import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { messagesMarkdown } from '../i18n/docs.js';
import type { MessageSet } from '../i18n/types.js';

export interface MessagesDocOptions {
	/** Where the file lives, from the package's root. @default 'docs/messages.md' */
	file?: string;
	/** The command that refreshes it, as the failure message tells it. @default 'pnpm docs:messages' */
	command?: string;
}

/**
 * Keeps a plugin's list of messages (`docs/messages.md`) in step with the messages themselves. The test fails when the file differs from
 * what the messages say, and `PACHA_UPDATE_DOCS=1` writes it instead: run it from a script, `"docs:messages": "PACHA_UPDATE_DOCS=1 vitest run tests/messages-docs.test.ts"`.
 *
 *   messagesDocConformance(new URL('..', import.meta.url), notesMessages);
 */
export function messagesDocConformance(
	root: string | URL,
	set: MessageSet,
	options: MessagesDocOptions = {}
): void {
	const folder = root instanceof URL ? fileURLToPath(root) : root;
	const path = join(folder, options.file ?? 'docs/messages.md');
	const command = options.command ?? 'pnpm docs:messages';
	describe('Messages documentation', () => {
		it(`${options.file ?? 'docs/messages.md'} lists every message, as they are now`, () => {
			const expected = messagesMarkdown(set, { command });
			if (process.env.PACHA_UPDATE_DOCS) {
				mkdirSync(dirname(path), { recursive: true });
				writeFileSync(path, expected);
				return;
			}
			const found = existsSync(path) ? readFileSync(path, 'utf8') : '';
			expect(
				found,
				`The list of messages is out of date. Run \`${command}\` and commit the result.`
			).toBe(expected);
		});
	});
}
