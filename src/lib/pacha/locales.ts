import type { Cookies, RequestEvent } from '@sveltejs/kit';
import { currentRequest } from '../hooks/index.js';
import {
	createTranslators,
	isLocaleCode,
	matchLocale,
	acceptedLocales,
	resolveText
} from '../i18n/index.js';
import type { Catalog, MessageSet, ScopedTranslate, Text, Translate } from '../i18n/index.js';
import type { Plugin } from '../plugins/plugin.js';
import type { PachaOptions } from './types.js';

const production = () => typeof process !== 'undefined' && process.env?.NODE_ENV === 'production';

/** Languages, messages and the language of each request: everything `createPacha` needs to speak to people. */
export function setupLocales(plugins: Plugin[], options: PachaOptions) {
	const sets: MessageSet[] = [];
	for (const plugin of plugins) {
		for (const set of [plugin.messages ?? []].flat()) {
			if (set.namespace !== plugin.name) {
				throw new Error(
					`Plugin "${plugin.name}" ships messages named "${set.namespace}": the keys of a plugin start with its own name, so anyone can tell where a message comes from.`
				);
			}
			if (sets.some((other) => other.namespace === set.namespace))
				throw new Error(`The messages of "${set.namespace}" are declared twice.`);
			sets.push(set);
		}
	}

	const overrides = options.messages ?? {};
	const config = options.locales ?? {};
	const defaultLocale = config.default ?? 'es';
	const known = new Set([
		'es',
		'en',
		...Object.keys(overrides),
		...sets.flatMap((set) => Object.keys(set.catalogs))
	]);
	const supported = config.supported ?? [...known];
	for (const locale of [defaultLocale, ...supported]) {
		if (!isLocaleCode(locale))
			throw new Error(`Invalid language "${locale}": use a code such as "es", "en" or "pt-BR".`);
	}
	if (!supported.includes(defaultLocale))
		throw new Error(
			`The default language "${defaultLocale}" is not among the supported ones (${supported.join(', ')}).`
		);
	for (const locale of Object.keys(overrides)) {
		if (!isLocaleCode(locale))
			throw new Error(
				`createPacha({ messages }) is keyed by language, and "${locale}" is not a language code.`
			);
	}

	const { translator, missing } = createTranslators({
		sets,
		overrides,
		defaultLocale,
		onMissing: (key, locale) => {
			if (!production())
				console.warn(`pacha: no message "${key}" in "${locale}" or in "${defaultLocale}".`);
		}
	});

	const cookieName = config.cookie === undefined ? 'pacha_locale' : config.cookie;

	/** The app's say, then the person's cookie, then the browser's, then the default. */
	function resolve(event: RequestEvent): string {
		const asked = config.resolve?.(event as never);
		const fromApp = matchLocale(asked, supported);
		if (fromApp) return fromApp;
		const fromCookie = cookieName
			? matchLocale(event.cookies?.get(cookieName), supported)
			: undefined;
		if (fromCookie) return fromCookie;
		for (const wanted of acceptedLocales(event.request?.headers?.get('accept-language'))) {
			const found = matchLocale(wanted, supported);
			if (found) return found;
		}
		return defaultLocale;
	}

	const current = () => {
		const locale = (currentRequest()?.locals as { locale?: unknown } | undefined)?.locale;
		return typeof locale === 'string' ? locale : defaultLocale;
	};
	const t: Translate = (key, ...args) => translator(current())(key, ...args);

	return {
		resolve,
		locale: current,
		locales: () => [...supported],
		t,
		scoped: <C extends Catalog>(set: MessageSet<C>) =>
			((key: string, ...args: unknown[]) =>
				t(`${set.namespace}.${key}`, ...args)) as ScopedTranslate<C>,
		translator: (locale: string) => translator(matchLocale(locale, supported) ?? defaultLocale),
		text: (value: Text) => resolveText(value, t),
		setLocale(cookies: Cookies, locale: string) {
			const chosen = matchLocale(locale, supported);
			if (!chosen)
				throw new Error(`The app does not offer "${locale}" (it offers ${supported.join(', ')}).`);
			if (!cookieName)
				throw new Error(
					'createPacha({ locales: { cookie: false } }) does not remember languages: there is no cookie to set.'
				);
			cookies.set(cookieName, chosen, {
				path: '/',
				maxAge: 60 * 60 * 24 * 365,
				sameSite: 'lax',
				httpOnly: false
			});
		},
		missingMessages: missing
	};
}
