# Writing your own plugins

A plugin can live inside your app (as `examples/basic` does with `notes`) or ship as its own package (`@pacha-cms/<name>`). The code is the same; packaging is the last step.

## 1. Declare it

```ts
import { definePlugin } from '@pacha-cms/core';

export const myPlugin = definePlugin({
	name: 'my-plugin',                       // lowercase, digits and dashes
	requires: ['chakana']                    // optional: must be installed before this one
});
```

Add only what applies. Each of these is optional.

## 2. What a plugin can contribute

**A handler.** SvelteKit's `handle`: it runs on every request, in plugin order. Use it to put something in `event.locals`:

```ts
handle: async ({ event, resolve }) => {
	event.locals.site = await loadSite(event.url.hostname);
	return resolve(event);
}
```

**Permissions.** Declare them; the users plugin enforces them. Name them `plugin.system.action` (the plugin, the system it protects, what it allows) so every key in a role reads the same.

```ts
permissions: [{ key: 'notes.entries.write', label: 'Write notes', description: 'Create, edit and delete notes' }]
```

Keys must be unique across all plugins, so prefix them with your plugin's name.

**Protecting something.** Declare the permission, require the authorizer and ask it. Never take a `canView` function as an option: the permission is what administrators already know how to give to a role.

```ts
permissions: [{ key: 'notes.entries.export', label: 'Export notes' }],
requires: [AuthorizerSystem],
// in a system or a route:  await authorizer.can(user, 'notes.entries.export')
```

**Hooks.** Ways your plugin takes part in what every system does: refuse, record, react. See [concepts](concepts.md#hooks):

```ts
hooks: [{ collections: /^orders_/, after: (event) => notify(event) }]
```

A system of yours can tell the hooks that something happened with `emit` (the context `provide` receives has it): `await emit('orders.shipped', { id })`. Name it `<plugin>.<what>`. If a field must never be shown or recorded as it is (a token, a password hash), declare it `text({ sensitive: true })`.

**Roles.** A bundle of permissions people can be given. Ship the ones that make sense for your plugin (an "author" who can write and use charts); they may use anyone's permissions, and pacha checks they exist when it starts:

```ts
roles: [{ key: 'author', label: 'Author', permissions: ['notes.entries.write', 'khipu.charts.write'] }]
```

**Menu entries.** Shown only to people who hold `permission`:

```ts
adminNav: [{ label: 'Notes', href: '/admin/notes', permission: 'notes.entries.write', order: 10 }]
```

**Systems.** The plugin's public API, each one behind a typed name and built once pacha knows where the data lives. Section 3 shows them in full:

```ts
systems: [provide(EntrySystem, ({ collections }) => makeNotes(collections))]
```

**Assets.** Reusable things that other assets can embed (a chart, a table, a quote), declared with `assets`; see [concepts](concepts.md#assets-reusable-things-other-assets-embed).

## 3. Provide systems, and let the app choose the database

Do not import a database, and do not take one as an argument. Declare the shape of your entities once with a schema, give the system a typed name, and `provide` it: pacha calls your function with the collection factory that applies to it (pacha's default, or the one the host chose for your plugin or for this system), and you ask it for collections by name. That is what lets the same plugin run on memory, SQLite or Mongo:

```ts
import { defineSystem, definePlugin, provide } from '@pacha-cms/core';
import { datetime, defineSchema, text } from '@pacha-cms/core/collections';
import type { Infer } from '@pacha-cms/core/collections';

export const noteSchema = defineSchema({ id: text(), title: text(), createdAt: datetime() });
export type Note = Infer<typeof noteSchema>;   // the type comes from the schema: no second definition

// The contract, and the token named like it. The token is "<plugin>.<system>": the plugin's name first, which pacha checks.
export interface EntrySystem { /* list, create, remove… */ }
export const EntrySystem = defineSystem<EntrySystem>('notes.entries');

export const notesPlugin = definePlugin({
	name: 'notes',
	systems: [
		provide(EntrySystem, ({ collections, blobs, system }) => {
			const notes = collections('notes_entries', { schema: noteSchema, indexes: [{ fields: ['createdAt'] }] });
			// `blobs` is the file store; `system(OtherSystem)` is another system, built on demand
			return makeNotes(notes);
		})
	]
});
```

`collections` and `blobs` throw, naming your system and where to set them, if the host gave none; a plugin that never touches them needs no storage at all. A system can ask for another one with `system(token)`, in any order; a circle is an error at startup. If a plugin requires a system rather than a plugin, put its token in `requires`.

**If your factory returns helpers** (the systems themselves, or the routes of your screens), they cannot hold the systems yet, because `createPacha` has not run when the factory returns. Use `composition(owner)`: pass its `bind` as your plugin's `onCompose`, and return getters that read through its `pacha` (going through the token means a system the host replaced is the one you get). Before composition they explain themselves instead of returning `undefined`. What you build from the systems and that stores nothing, like the `load` and `actions` of your screens, is not a system: build it once with `host.lazy`:

```ts
import { composition, definePlugin, provide } from '@pacha-cms/core';

export function createNotes() {
	const host = composition('notes');
	const routes = host.lazy((pacha) => makeRoutes({ notes: pacha.system(EntrySystem) }));   // built the first time it is asked for
	const plugin = definePlugin({ name: 'notes', onCompose: host.bind, systems: [provide(EntrySystem, (c) => makeNotes(c))] });
	return {
		plugin,
		get notes() { return host.pacha.system(EntrySystem); },
		get routes() { return routes(); }
	};
}
```

The schema is mandatory: SQL adapters build a real table from it and every adapter validates writes against it. Declare the indexes you rely on in the same call, and use `insert` when a duplicate must be refused: the database enforces uniqueness atomically, whatever it is. Catch `UniqueViolationError` and turn it into your own error. Name your collections with your plugin's name (`notes_posts`), so they never clash with the host's.

Write each system **once over `Collection`**, so it runs wherever a collection factory exists; do not write one version per database. When you need the engine's own power, use the adapter's explicit escape hatch and say so in your plugin's documentation. See [storage](storage.md#when-you-need-the-engine-itself).

Let the host override where your data lives: expose `collections`, `blobs` and `names` (the real collection names) as optional options of your factory, and pass them on as the plugin's `storage` (`storage: { collections: config.collections, blobs: config.blobs, names: config.names, systems: config.storage }`). Pacha resolves the rest, from the system, to the plugin, to its own default. See [where systems keep their data](storage.md#where-systems-keep-their-data).

## 4. Make your options easy to use

New users will find your factory through autocomplete, so help it: type the options object, put a doc comment on every option (with `@default`), and give the factory a `@example`. Then add one call at the top of the factory, so a mistake gets a message that says how to fix it even without TypeScript:

```ts
import { checkOptions } from '@pacha-cms/core';

export function createNotes(config: NotesConfig) {
	checkOptions('createNotes', config, {
		secret: { required: 'signs the notes feed: a string, or a function such as () => env.AUTH_SECRET' },
		collections: {},          // optional: pacha's default is used unless given
		pageSize: {},
		prefix: {},
		paths: { fields: { list: {}, editor: {} } },                                            // an option that is an object: list what it accepts
		roles: { each: { fields: { label: { required: 'the name shown' }, permissions: {} } } } // a map with free keys: say what each value looks like
	});
	// …
}
```

A missing required option names what to pass, and a misspelled one suggests the right name (`unknown option "pageSze". Did you mean "pageSize"?`). It looks inside nested options too and reports the full path (`unknown option "paths.edtor". Did you mean "paths.editor"?`). List every valid option, required or not, and what each nested object accepts.

## 5. Provide routes as one-liners

The most useful thing a plugin can do for the app is hand over ready-made SvelteKit route handlers, so the app decides the URL and the plugin owns the logic:

```ts
// in the plugin
const routes = {
	list: {
		load: async ({ locals }) => ({ notes: await pacha.system(EntrySystem).list() }),
		actions: {
			create: async ({ request, locals }) => { /* … */ }
		}
	}
};
return { plugin, routes, get notes() { return live.get('notes'); } };   // `live` as in section 3
```

```ts
// in the app: src/routes/admin/notes/+page.server.ts
export const { load, actions } = notes.routes.list;
```

Keep the handlers independent of any screen. If you also ship Svelte components, make them optional (declare Svelte and any UI kit as optional peer dependencies) so the server half can be used without them.

## 6. Return everything the app needs

By convention a plugin package exports a factory that returns an object:

```ts
const { plugin, routes } = createNotes(config);
const pacha = createPacha({ plugins: [chakana, plugin] });
```

## 7. Test it

- **Unit tests with vitest.** `createPacha` validates the plugin set, so a test that builds it already checks `requires`, duplicate names and duplicate permissions. See [`examples/basic/tests/notes.test.ts`](../examples/basic/tests/notes.test.ts).
- **Your adapters** must pass the conformance suites: `collectionConformance` and `blobStoreConformance` from `@pacha-cms/core/testing`, and, for a system other people may replace, a conformance suite of its own, like chakana's `userSystemConformance`. Run your system against every engine, as chakana's `tests/systems.test.ts` does. See [storage](storage.md#writing-an-adapter).
- **The handler:** SvelteKit's `sequence` needs a live request, so tests of `pacha.handle` usually mock `@sveltejs/kit/hooks` with a plain composition. [`tests/pacha.test.ts`](../tests/pacha.test.ts) shows how.
- **Production build.** Run `pnpm build` and start the server at least once; some problems (duplicate SvelteKit, `ORIGIN`) do not appear in `pnpm dev`. See [production](production.md).

## 8. Package it

For a plugin that ships as a package:

- Build with `svelte-package` and check with `publint`, as the official plugins do.
- Declare `@pacha-cms/core` and `@sveltejs/kit` as **peer dependencies**, never regular dependencies: the app must have a single copy of each.
- If the package imports SvelteKit or Svelte, add the **`"svelte": "./dist/index.js"`** field and the `svelte` condition in `exports`. Without it Vite treats the package as external and loads a second copy of SvelteKit, which breaks hooks at runtime (`Could not get the request store`).
- Make Svelte, UI kits, `mongoose` and `vitest` optional peers (`peerDependenciesMeta`), so people who do not use them are not forced to install them.
- Separate the entry points by environment, as below.
- Name it `@pacha-cms/<name>`.

### Entry points

Every plugin has the same ones, so nobody has to guess where something lives:

| Import | What it holds | Source |
|---|---|---|
| `@pacha-cms/<name>` | The server: `createX`, systems, errors, permissions, and every domain type | `src/lib/index.ts`, `src/lib/server/` |
| `@pacha-cms/<name>/client` | The browser: components, asset UIs and pure helpers | `src/lib/client/` |
| `@pacha-cms/<name>/testing` | Optional: conformance suites | `src/lib/testing/` |

What both sides use (schemas, pure functions) stays directly in `src/lib/`. A component that needs a type from the server entry uses `import type`, which is erased.

Inside `src/lib/server/`, every plugin is laid out the same way:

```
server/
  index.ts        what the package exports; nothing else
  create.ts       createX: puts the pieces together
  config.ts       XConfig and its defaults
  permissions.ts  PERMISSIONS
  kinds.ts        the asset kinds it declares, if any
  systems/        one file per system: contract, token and implementation
  routes/         one file per screen, and createRoutes in index.ts
```

What the plugin says to people (labels, errors, the text of its screens) is not written in the code: it lives in `src/lib/messages/`, in Spanish and English, and both the server and the browser read it. See [internationalization](i18n.md#what-a-plugin-does).

A folder holds the pieces it is named after and nothing else. What those pieces use without being one of them goes in a `shared/` folder inside it (`routes/shared/` has the form helpers and the guards that the screens share; it is not a screen). The same goes for `testing/`: the suites are the files, and the fixtures they share live in `testing/shared/`.

Add this test to the plugin, so CI holds the convention:

```ts
// tests/package.test.ts
import { packageConformance } from '@pacha-cms/core/testing';

packageConformance(new URL('..', import.meta.url));
```

It fails when `exports` has a subpath besides those three, when the root exports no `createX`, or when following the imports from `/client` reaches server code (`server/`, `node:*`, a value import of `pacha` or of another plugin's root). A plugin that needs one more entry, such as a separate process, declares it: `packageConformance(root, { extras: ['./collab'] })`.

## Checklist

- [ ] `name` is a lowercase slug, unique, and `requires` lists real dependencies.
- [ ] Permission keys are prefixed with the plugin name.
- [ ] Options are typed, every one documented with its default, and checked with `checkOptions`.
- [ ] No database imported: collections and blobs come in as arguments.
- [ ] Routes are exported as `{ load, actions }` handlers.
- [ ] Tests build `createPacha`, and adapters pass the conformance suites.
- [ ] Peer dependencies, `svelte` field and optional peers are set.
