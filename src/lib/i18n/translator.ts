import { fallbackChain } from './locale.js';
import type { Catalog, MessageSet, MessageValue, ScopedTranslate, Translate } from './types.js';

export interface TranslatorConfig {
	/** What every plugin ships, by namespace. */
	sets: MessageSet[];
	/** What the app says, by language and full key (`khipu.nav.datasets`): it wins over the plugins' own, and may add a whole language. */
	overrides?: Record<string, Catalog>;
	/** Where a missing message is looked up. */
	defaultLocale: string;
	/** Told once for each message nobody has. */
	onMissing?: (key: string, locale: string) => void;
}

/** Looks messages up for a language: the app's override, then the plugin's, in the language, its base, and the default one. */
export function createTranslators({
	sets,
	overrides = {},
	defaultLocale,
	onMissing
}: TranslatorConfig) {
	const byNamespace = new Map(sets.map((set) => [set.namespace, set]));
	const told = new Set<string>();

	function find(locale: string, key: string): MessageValue | undefined {
		const dot = key.indexOf('.');
		const set = dot > 0 ? byNamespace.get(key.slice(0, dot)) : undefined;
		for (const where of fallbackChain(locale, defaultLocale)) {
			const own = overrides[where]?.[key];
			if (own !== undefined) return own;
			const shipped = set?.catalogs[where]?.[key.slice(dot + 1)];
			if (shipped !== undefined) return shipped as MessageValue;
		}
		return undefined;
	}

	const cache = new Map<string, Translate>();
	function translator(locale: string): Translate {
		let t = cache.get(locale);
		if (!t) {
			t = (key, ...args) => {
				const value = find(locale, key);
				if (value === undefined) {
					const id = `${locale}:${key}`;
					if (!told.has(id)) {
						told.add(id);
						onMissing?.(key, locale);
					}
					return key;
				}
				return typeof value === 'function'
					? (value as (...a: unknown[]) => string)(...args)
					: value;
			};
			cache.set(locale, t);
		}
		return t;
	}

	/** The keys the plugins ship in the default language that `locale` lacks, for whoever is adding a language. */
	function missing(locale: string): string[] {
		const keys = new Set<string>();
		for (const set of sets)
			for (const key of Object.keys(set.catalogs[defaultLocale] ?? {}))
				keys.add(`${set.namespace}.${key}`);
		for (const key of Object.keys(overrides[defaultLocale] ?? {})) keys.add(key);
		return [...keys].filter((key) => {
			const dot = key.indexOf('.');
			const set = byNamespace.get(key.slice(0, dot));
			return (
				overrides[locale]?.[key] === undefined &&
				set?.catalogs[locale]?.[key.slice(dot + 1)] === undefined
			);
		});
	}

	return { translator, missing };
}

/** `t` for one plugin's messages in a fixed language, outside any request (the default for code that may run in a script or a test). */
export function scopedTranslator<C extends Catalog>(
	set: MessageSet<C>,
	locale = 'es'
): ScopedTranslate<C> {
	const { translator } = createTranslators({ sets: [set as MessageSet], defaultLocale: 'es' });
	const t = translator(locale);
	return ((key: string, ...args: unknown[]) =>
		t(`${set.namespace}.${key}`, ...args)) as ScopedTranslate<C>;
}

/** `t` for one plugin: `scope(t, 'khipu')('nav.datasets')` asks for `khipu.nav.datasets`. */
export function scope(
	t: Translate,
	namespace: string
): (key: string, ...args: unknown[]) => string {
	return (key, ...args) => t(`${namespace}.${key}`, ...args);
}

/** A `Text` is shown as it is, or asked of `t`. */
export function resolveText(text: string | ((t: Translate) => string), t: Translate): string {
	return typeof text === 'function' ? text(t) : text;
}
