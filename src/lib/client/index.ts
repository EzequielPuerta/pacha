import { getContext, setContext } from 'svelte';
import type { Catalog, MessageSet, ScopedTranslate } from '../i18n/index.js';
import { FALLBACK, messagesFor } from './state.js';
import type { I18nState } from './state.js';

export type { I18nState } from './state.js';
export { defineMessages, msg } from '../i18n/index.js';
export type { MessageSet, ScopedTranslate } from '../i18n/index.js';

const KEY = Symbol('pacha-i18n');

/**
 * Says which language the page speaks, to every component below. Call it once, in the root layout; give it a function so a change of
 * language (`data.locale`) is followed:
 *
 *   setI18n(() => ({ locale: data.locale, messages }));
 */
export function setI18n(state: () => I18nState): void {
	setContext(KEY, state);
}

// Outside a component (a module, a test) there is no context to ask: the fallback language answers, instead of an error.
const read = (): (() => I18nState) => {
	try {
		return getContext<(() => I18nState) | undefined>(KEY) ?? (() => FALLBACK);
	} catch {
		return () => FALLBACK;
	}
};

/**
 * `t` for one plugin's messages, with the page's language. Call it while a component is being created (anywhere else it answers in the default language):
 *
 *   const t = useMessages(khipuMessages);      // <button>{t('actions.create')}</button>
 */
export function useMessages<C extends Catalog>(set: MessageSet<C>): ScopedTranslate<C> {
	return messagesFor(set, read());
}

/** The language of this page, for `Intl` (dates, numbers). A function, because it can change. */
export function useLocale(): () => string {
	const state = read();
	return () => state().locale;
}
