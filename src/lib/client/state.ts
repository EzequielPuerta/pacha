import { createTranslators, matchLocale } from '../i18n/index.js';
import type { Catalog, MessageSet, ScopedTranslate } from '../i18n/index.js';

/** What the browser knows about the language: the one of this page, and what the app says itself. */
export interface I18nState {
	/** `data.locale`, from the root layout. */
	locale: string;
	/** The language everything falls back to. @default 'es' */
	default?: string;
	/** The same object the app gave to `createPacha({ messages })`: its overrides, and the languages it adds. */
	messages?: Record<string, Catalog>;
}

export const FALLBACK: I18nState = { locale: 'es' };

/** `t` for one plugin, reading the state each time it is called, so a change of language shows without remounting. */
export function messagesFor<C extends Catalog>(
	set: MessageSet<C>,
	read: () => I18nState
): ScopedTranslate<C> {
	let cached:
		{ state: I18nState; translate: (key: string, ...args: unknown[]) => string } | undefined;
	const translator = () => {
		const state = read();
		if (
			cached?.state.locale !== state.locale ||
			cached.state.messages !== state.messages ||
			cached.state.default !== state.default
		) {
			const { translator } = createTranslators({
				sets: [set as MessageSet],
				overrides: state.messages,
				defaultLocale: state.default ?? 'es',
				onMissing: (key, locale) => console.warn(`pacha: no message "${key}" in "${locale}".`)
			});
			cached = { state, translate: translator(state.locale) };
		}
		return cached.translate;
	};
	return ((key: string, ...args: unknown[]) =>
		translator()(`${set.namespace}.${key}`, ...args)) as ScopedTranslate<C>;
}

/** The language to format dates and numbers in: the page's, as a BCP 47 tag the browser understands. */
export function formatLocale(state: I18nState, supported?: string[]): string {
	return supported ? (matchLocale(state.locale, supported) ?? state.locale) : state.locale;
}
