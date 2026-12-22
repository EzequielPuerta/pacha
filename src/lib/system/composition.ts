import type { Pacha } from '../pacha/index.js';

/**
 * For plugin factories that hand out things built by `createPacha` (routes, helpers): the plugin passes the helper's `bind` as its
 * `onCompose`, and its getters read through its `pacha`, which explains itself if `createPacha` has not run yet. Going
 * through the token means a system the host replaced is the one you get.
 *
 *   const host = composition('notes');
 *   return { plugin: definePlugin({ name: 'notes', systems, onCompose: host.bind }), get notes() { return host.pacha.system(EntrySystem); } };
 */
export function composition(owner: string) {
	let pacha: Pacha | undefined;
	return {
		bind(value: Pacha) {
			pacha = value;
		},
		/**
		 * Something that is built from the finished `pacha` the first time it is asked for, and then kept (a plugin's routes, which are not a system
		 * but need the systems). Composing the plugin into another `pacha` builds it again.
		 */
		lazy<T>(build: (pacha: Pacha) => T): () => T {
			const built = new WeakMap<Pacha, T>();
			return () => {
				const current = this.pacha;
				if (!built.has(current)) built.set(current, build(current));
				return built.get(current)!;
			};
		},
		get pacha(): Pacha {
			if (!pacha)
				throw new Error(
					`${owner}: it has not been composed yet. Pass its plugin to createPacha({ plugins }) first: that is where its systems are built.`
				);
			return pacha;
		}
	};
}
