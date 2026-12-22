import type { MessageSet, MessageValue } from './types.js';

export interface MessagesDocOptions {
	/** Where the generating command is run, to tell people how to refresh the file. @default 'pnpm docs:messages' */
	command?: string;
}

/** A message as it fits in a table cell: a string as it is, a function as its source, so its arguments and its wording are both seen. */
function cell(value: MessageValue | undefined): string {
	if (value === undefined) return '—';
	const text =
		typeof value === 'function'
			? value.toString().replace(/\\"/g, '"').replace(/\s+/g, ' ').trim()
			: value;
	const escaped = text.replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\n/g, ' ');
	return escaped.includes('`') ? `\`\` ${escaped} \`\`` : `\`${escaped}\``;
}

/** The languages of a set, the two every plugin ships first. */
export function localesOf(set: MessageSet): string[] {
	const all = Object.keys(set.catalogs);
	return [
		...['es', 'en'].filter((locale) => all.includes(locale)),
		...all.filter((locale) => locale !== 'es' && locale !== 'en').sort()
	];
}

/**
 * The Markdown that lists every message of a plugin, by section, in every language it ships: what a person needs to change a text or
 * to add a language. It is made from the messages themselves, so it cannot say anything the plugin does not.
 */
export function messagesMarkdown(set: MessageSet, options: MessagesDocOptions = {}): string {
	const command = options.command ?? 'pnpm docs:messages';
	const locales = localesOf(set);
	const reference = set.catalogs.es ?? {};
	const sections = new Map<string, string[]>();
	for (const key of Object.keys(reference)) {
		const section = key.includes('.') ? key.slice(0, key.indexOf('.')) : key;
		sections.set(section, [...(sections.get(section) ?? []), key]);
	}
	const first = Object.keys(reference)[0] ?? 'nav.example';
	const total = Object.keys(reference).length;

	const lines = [
		`# ${set.namespace}: messages`,
		'',
		`<!-- Generated from the plugin's messages by \`${command}\`. Do not edit: change the messages, and run it again. A test fails while this file is out of date. -->`,
		'',
		`Everything ${set.namespace} says to people, in ${locales.join(', ')}. There are ${total} messages. Each key starts with the plugin's name, so it is clear where a text comes from.`,
		'',
		'## Change a text',
		'',
		"Give the app's own words in `createPacha({ messages })`, by language and full key. It wins over what the plugin ships:",
		'',
		'```ts',
		'createPacha({',
		`  plugins: [/* … */],`,
		`  messages: { en: { '${set.namespace}.${first}': 'My own text' } }`,
		'});',
		'```',
		'',
		'## Add a language',
		'',
		`Give \`messages\` the language and whatever you have of the keys below. What you leave out is shown in the default language, and \`pacha.missingMessages('pt')\` lists what is left. See [internationalization](https://github.com/EzequielPuerta/pacha/blob/main/docs/i18n.md).`,
		'',
		'A message that takes values is a function: write yours with the same arguments, in the order they are listed.',
		''
	];
	for (const [section, keys] of sections) {
		lines.push(
			`## ${section}`,
			'',
			`| Key | ${locales.join(' | ')} |`,
			`| --- | ${locales.map(() => '---').join(' | ')} |`
		);
		for (const key of keys)
			lines.push(
				`| \`${set.namespace}.${key}\` | ${locales.map((locale) => cell(set.catalogs[locale]?.[key])).join(' | ')} |`
			);
		lines.push('');
	}
	return lines.join('\n').replace(/\n+$/, '\n');
}
