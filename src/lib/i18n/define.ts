import type { Catalog, MessageSet, Text } from './types.js';

/** A catalog with the same keys as `C`, and functions that take the same arguments. */
type Same<C extends Catalog> = {
	[K in keyof C]: C[K] extends (...args: infer A) => string ? (...args: A) => string : string;
};

/**
 * The messages of a plugin. `es` is the reference: every other language must have the same keys and take the same arguments, and
 * TypeScript says so when one is missing. `en` is required; add more (`pt`) to ship them too.
 *
 *   export const khipuMessages = defineMessages('khipu', {
 *     es: { 'nav.datasets': 'Datasets', 'errors.inUse': (name: string) => `«${name}» está en uso` },
 *     en: { 'nav.datasets': 'Datasets', 'errors.inUse': (name: string) => `"${name}" is in use` }
 *   });
 *
 * The plugin asks for `'nav.datasets'`; the app sees and overrides `'khipu.nav.datasets'`.
 */
export function defineMessages<C extends Catalog>(
	namespace: string,
	catalogs: { es: C; en: NoInfer<Same<C>> } & { [locale: string]: Partial<NoInfer<Same<C>>> }
): MessageSet<C> {
	if (!/^[a-z][a-z0-9-]*$/.test(namespace))
		throw new Error(
			`Invalid messages namespace "${namespace}": use the plugin's name, lowercase letters, digits and dashes.`
		);
	for (const key of Object.keys(catalogs.es)) {
		if (!key) throw new Error(`The messages of "${namespace}" have an empty key.`);
	}
	return { namespace, catalogs: catalogs as Record<string, Partial<C>> };
}

/** A `Text` that asks for one message of a set: `label: msg(khipuMessages, 'nav.datasets')`. Resolved when it is shown. */
export function msg<C extends Catalog, K extends keyof C & string>(
	set: MessageSet<C>,
	key: K,
	...args: C[K] extends (...args: infer A) => string ? A : []
): Text {
	return (t) => t(`${set.namespace}.${key}`, ...args);
}
