/** One message: a string, or a function when it takes values (`(name, count) => …`), so plurals and word order are the translator's. */
export type MessageValue = string | ((...args: never[]) => string);

/** The messages of one plugin in one language, by key: `'nav.datasets'`. */
export type Catalog = Record<string, MessageValue>;

/** The messages of a plugin in every language it ships. Made with `defineMessages`. */
export interface MessageSet<C extends Catalog = Catalog> {
	/** The plugin's name. Every key is asked for as `<namespace>.<key>`, so it is clear where it comes from. */
	readonly namespace: string;
	/** By language. `es` and `en` are always there. */
	readonly catalogs: Readonly<Record<string, Partial<C>>>;
	/** Phantom: carries the keys and their arguments; does not exist at runtime. */
	readonly _keys?: C;
}

/** The catalog a `MessageSet` was made from: `ScopedTranslate<CatalogOf<typeof khipuMessages>>` is the type of its `t`. */
export type CatalogOf<S> = S extends MessageSet<infer C> ? C : never;

/** Translates a full key (`khipu.nav.datasets`). Returns the key itself when nobody has a message for it. */
export type Translate = (key: string, ...args: unknown[]) => string;

/** Translates the keys of one plugin without its name (`'nav.datasets'`), checking them and their arguments. */
export type ScopedTranslate<C extends Catalog> = <K extends keyof C & string>(
	key: K,
	...args: C[K] extends (...args: infer A) => string ? A : []
) => string;

/**
 * Something shown to people that may depend on the language: a plain string, or a function of `t`, which pacha calls when it is shown
 * (in the request being served), not when the plugin is created.
 */
export type Text = string | ((t: Translate) => string);

/** Every language the app offers, and how to pick one for a request. */
export interface LocaleOptions {
	/** The language used when nothing else says. Also where a missing message is looked up. @default 'es' */
	default?: string;
	/** @default 'es', 'en', and every language the app gives messages for */
	supported?: string[];
	/** The cookie that remembers the person's choice (`pacha.setLocale`). `false` to ignore cookies. @default 'pacha_locale' */
	cookie?: string | false;
	/**
	 * The app's own say, asked first: the language of the subdomain, of the signed-in person's profile… Return `undefined` to let pacha
	 * decide (the cookie, then the browser's `Accept-Language`, then the default).
	 */
	resolve?: (event: {
		url: URL;
		request: Request;
		cookies: { get(name: string): string | undefined };
		locals: Record<string, unknown>;
	}) => string | null | undefined;
}

/** Keeps `label` readable by whoever shows it: what a function of `t` produced. */
export type Resolved<T> = { [K in keyof T]: K extends 'label' ? string : T[K] };
