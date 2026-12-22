# Concepts

## Plugin

A plugin is an object that says what it contributes. Everything except `name` is optional: a plugin only declares what applies.

```ts
interface Plugin {
	name: string;                 // lowercase letters, digits and dashes: /^[a-z][a-z0-9-]*$/
	handle?: Handle;              // SvelteKit handler, run on every request
	permissions?: PermissionDef[];
	roles?: RoleDef[];           // roles built from permissions, ready to assign
	adminNav?: NavItem[];
	requires?: Array<string | SystemToken>;  // a plugin name (installed earlier) or a system someone must provide
	assets?: AssetKind[];         // reusable things (a chart, a table, a document...): some are embedded by other assets, some embed others
	systems?: SystemProvider[];   // the plugin's public API, behind typed names
	hooks?: Hook[];               // ways to take part in what every system does: refuse, record, react
	storage?: PluginStorage;      // where its data lives, when it must not follow pacha's default
	onCompose?: (pacha: Pacha) => void;      // called once everything is built, with the finished `pacha`
}
```

`definePlugin(plugin)` validates the name and returns the same object. A plugin is usually built by a factory function that receives its configuration (for example, where to store its data) and returns the plugin together with whatever the app needs to import (routes, helpers). By convention the package is called `@pacha-cms/<name>` and the plugin `<name>`. Storage adapters are not plugins and are named differently: `@pacha-cms/adapter-<engine>` (see [storage](storage.md)).

## Composition: `createPacha`

```ts
const pacha = createPacha({
	plugins: [chakana, khipu, harawi],
	collections,                  // where every system keeps its data, unless told otherwise
	blobs                         // and its files
});
```

What you list can be a plugin, or what a plugin's factory returns (`createChakana(...)`), as it is: pacha takes its `plugin` from it.

On creation pacha validates the set, builds every system, and fails immediately (at startup, not in production) if:

- a plugin **requires** another that is not **earlier** in the list;
- a plugin name appears twice;
- two plugins declare the same permission;
- a plugin requires a system nobody provides, or two plugins provide the same one;
- a system needs `collections` or `blobs` and none were given at any level, or systems depend on each other in a circle.

What it returns:

| Member | What it is |
|---|---|
| `handle` | Every plugin's handler, composed with SvelteKit's `sequence` in list order |
| `plugins` | The installed list |
| `permissions()` | Every declared permission, plugins' and the host's, to show in role screens |
| `roles()` | Every role the plugins ship |
| `adminNav(can?)` | The panel menu, sorted, filtered by what `can` allows |
| `assetKinds()` | Every declared kind of asset (the assets themselves are `system(AssetSystem)`) |
| `system(token)` | The system behind a token, built once (throws, listing what exists, if nobody provides it) |
| `systems()` | Every system: its name, the plugin that provides it, and whether the host replaced it |
| `has(name)` | Whether a plugin with that name is installed |

### Order matters

Handlers run in list order. The plugin that identifies the user (`@pacha-cms/chakana`) goes first: the following ones already find `locals.user`. So that this does not depend on whoever builds the list remembering it, a plugin declares `requires: ['chakana']` and pacha complains if it is missing or comes later.

If your app has its own handlers, compose them with pacha's:

```ts
export const handle = sequence(pacha.handle, myHandle);
```

## Systems

A **system** is what a plugin offers to the rest of the app. It has three pieces, and a name for each:

- **`XSystem`, the contract:** an interface, what the system promises.
- **`XSystem`, the token:** a typed name (`<plugin>.<system>`), what everybody asks for. It has the same name as the contract, because you cannot have one without the other.
- **`XSystemImplementation`:** the class that does it, the one the plugin provides by default.

```ts
// the contract
export interface EntrySystem {
	list(): Promise<Note[]>;
	create(input: { title: string; body: string }): Promise<Note>;
	remove(id: string): Promise<boolean>;
}

// the token: "<plugin>.<system>"
export const EntrySystem = defineSystem<EntrySystem>('notes.entries');

// the implementation
export class EntrySystemImplementation implements EntrySystem {
	constructor(private readonly notes: Collection<Note>) {}
	list() { return this.notes.find({ orderBy: { field: 'createdAt', direction: 'desc' } }); }
	create({ title, body }: { title: string; body: string }) { return this.notes.create({ title, body, createdAt: new Date() }); }
	remove(id: string) { return this.notes.remove(id); }
}
```

A plugin **provides** it, and says how to build it once pacha knows where the data lives:

```ts
definePlugin({
	name: 'notes',
	systems: [
		provide(
			EntrySystem,
			({ collections }) => new EntrySystemImplementation(
				collections('notes_entries', { schema: noteSchema }))
		)
	]
});
```

Anyone asks for it with the token, and gets the type for free, never the class:

```ts
export const pacha = createPacha({ plugins: [notesPlugin], collections });
export const entries = pacha.system(EntrySystem);        // EntrySystem
```

Because everything goes through the token, a system can be **replaced** without touching the plugin that uses it. Say a host keeps its notes in another service and wants everything that asks for `EntrySystem` (the plugin's own screens included) to get that:

```ts
import { createPacha, provide } from '@pacha-cms/core';
import { EntrySystem } from 'notes';                 // the token, which is also the contract: list, create, remove

// Same promise, different implementation: the notes live in the company's API, not in a collection.
const remoteEntries: EntrySystem = {
	list: async () => (await fetch(`${env.NOTES_API}/notes`)).json(),
	create: async ({ title, body }) =>
		(await fetch(`${env.NOTES_API}/notes`, { method: 'POST', body: JSON.stringify({ title, body }) })).json(),
	remove: async (id) => (await fetch(`${env.NOTES_API}/notes/${id}`, { method: 'DELETE' })).ok
};

export const pacha = createPacha({
	plugins: [notesPlugin],
	systems: [provide(EntrySystem, () => remoteEntries)]   // wins over the plugin's own `provide`
});

pacha.system(EntrySystem) === remoteEntries;             // true, wherever it is asked for
```

That is your responsibility: it must honour what the plugin expects (plugins that care ship a conformance suite for their systems, to run against yours), and pacha does not recommend it unless you have to.

What the function you give to `provide` receives:

| Member | What it is |
|---|---|
| `collections` | The collection factory this system must use (see [storage](storage.md#where-systems-keep-their-data)) |
| `blobs` | The blob store this system must use |
| `system(token)` | Another system, built on demand: systems can depend on each other, in any order, but not in a circle |

> [!NOTE]
> A plugin can require a system instead of a plugin: `requires: [UserSystem]` means "any plugin, or the host, must provide it", wherever it appears in the list.

## Permissions

A permission is a `{ key, label, description? }` pair whose key reads `plugin.system.action`: the plugin that declares it, the system it protects and what it allows (`chakana.users.manage`, `harawi.documents.write`). Plugins **declare** them; pacha **gathers** them. Permissions you declare yourself, in `createPacha({ permissions })`, are yours to name: pacha only asks that keys are unique. Whoever **enforces** them is the users plugin (in chakana, `await chakana.access.require(locals.user, 'chakana.users.manage')`, or `can(user, permission)` on the client), because it knows which roles each person has. That is why the core does not authenticate.

Permissions are code: a person creating roles in a screen can combine the ones that exist, but cannot invent a new one, because nothing would check it. Besides the permissions of the plugins, the host can declare ones that belong to no plugin (those of a service that sits beside the app):

```ts
createPacha({ plugins, permissions: [{ key: 'pipelines.run', label: 'Run pipelines' }] })
```

A plugin that protects something does not check roles itself. It declares the permission and asks pacha's **authorizer**, which the users plugin provides:

```ts
definePlugin({ name: 'audit', requires: [AuthorizerSystem], permissions: [{ key: 'audit.read', label: 'Read the trail' }] });
// …in a route:  if (!(await pacha.system(AuthorizerSystem).can(user, 'audit.read'))) error(403);
```

So the permission shows up in the roles screen, an administrator gives it to a role, and the plugin never learns what a role is.

> [!WARNING]
> Without a plugin that provides the authorizer, pacha refuses to start.

**Roles** group permissions from any plugin, and come in two kinds, which the users plugin lists together:

- **Built-in roles** are code. The app defines them in the users plugin (chakana: `createChakana({ roles })`) and any plugin can ship its own, built from its permissions and anyone else's: `definePlugin({ name: 'blog', permissions, roles: [{ key: 'author', label: 'Author', permissions: ['blog.posts.write', 'khipu.charts.write'] }] })`.
- **Custom roles** are data: an administrator creates them in the roles screen and they live in a collection.

Pacha checks, when it starts, that every permission a role grants exists (or is `'*'`, all of them), and suggests the closest one when it does not: `Role "oops" of plugin "blog" grants "blog.writ", which no plugin declares. Did you mean "blog.write"?`

## Admin menu

Each plugin contributes entries `{ label, href, permission?, order?, icon? }`. `pacha.adminNav(can)` gathers everyone's, sorts them by `order` (100 when missing; lower goes first) and drops those that require a permission `can` does not grant. That is how each person's panel builds itself:

```ts
// the admin's +layout.server.ts
const access = await chakana.access.of(locals.user);
const nav = pacha.adminNav((permission) => access.can(permission)).map(({ label, href }) => ({ label, href }));
```

Icons (`icon`) are components, which cannot be serialized to the browser: pick them on the view side from `href` or `label`.

## Hooks

A hook lets you take part in what the systems do without changing them: refuse something, record it, react to it. This is how an audit trail (`@pacha-cms/yuyay`) watches every plugin, and how you add a rule of your own to a plugin you did not write.

A hook is a plain object with two ways to listen, and a plugin does not have to know about either:

- **What is written to collections** (`before`, `after`, `failed`). Pacha puts the hooks on **every collection** it hands to a system, whatever the database.
- **What a system says happened** (`onEvent`). A system announces something meaningful (`await emit('chakana.login-failed', { email })`) and every hook with `onEvent` hears it. Saying it is the system's job, because it is the one that knows what a login failure is; what to do about it is yours.

### Where hooks go

Two places, and it is the same kind of object in both. Pacha joins them: first the hooks of the plugins, in the order of the `plugins` list, then the host's.

```ts
// 1. The host's own, when composing the app
createPacha({ plugins, collections, hooks: [auditEverything] });

// 2. A plugin's, which travel with it wherever it is installed
definePlugin({ name: 'notes', systems: [...], hooks: [noEmptyTitles] });
```

### What a hook can do

- **`before`** can only refuse (by throwing), not change what is written. That keeps the result of a write independent of how many hooks there are, and in what order.
- **`after`** observes. If it fails the operation stands, and the failure goes to `onHookError` (`console.error` by default). `failed` runs instead of `after` when the operation itself threw.
- **What a hook sees:** the collection by the name the plugin asked for, the system that owns it, the operation, the id, the entity being written and, if the hook sets `needsPrevious`, what was there before (one extra read per write). One `operationId` ties `before`, `after` and `failed` of the same operation together.
- **Who did it:** `event.request` is the request being served (`currentRequest()` anywhere else), so a hook reads `locals.user` to know. It is `undefined` in a script or a job.
- **Something that must not be missed**, an audit trail say, writes its record in `before` and completes it in `after`: if it cannot be written, `before` throws and nothing changes. Collections have no transactions across them, so recording first is the only way to promise it.
- **Sensitive fields:** mark a field `text({ sensitive: true })` in its schema and anyone who records or shows an entity passes it through `redactEntity(schema, entity)`, which hides the value. Storage is not affected.

### Events: who says them, who listens

Listening is open to everyone: any hook, in a host or a plugin, can have `onEvent`. Saying is for whoever knows what happened. A system does it with the `emit` of its context, which names the event `<plugin>.<what>` and labels it with the system:

```ts
provide(EntrySystem, ({ collections, emit }) =>
	new EntrySystemImplementation(collections('notes_entries', { schema: noteSchema }), emit))

// inside the implementation, once the note is gone
async remove(id: string) {
	const removed = await this.notes.remove(id);
	if (removed) await this.emit('notes.entry-removed', { id });
	return removed;
}
```

Code that is not a system (the routes of your own plugin, a job) says it with `pacha.emit('notes.exported', { count }, 'notes')`; the third argument is who is saying it, as a hook will see it. Events never break whoever sends them: a hook that throws in `onEvent` goes to `onHookError`.

### Choosing the collections

`collections` says which ones a hook applies to: by the name the plugin asked for (not the one the host chose in the database), or by a predicate that also receives the collection's schema, to pick them by what they hold. Leave it out and the hook applies to all.

```ts
const hooks: Hook[] = [
	// a pattern: everything one plugin keeps
	{
		collections: /^khipu_/,
		// runs first. Throwing refuses the operation
		before: (event) => {
			if (event.operation === 'remove') throw new Error('Nothing is deleted from khipu');
		},
		// observes; if it throws, the change still stands
		after: (event) => console.log(event.operation, event.collection, event.id)
	},

	// exactly one collection
	{
		collections: 'chakana_users',
		// `event.previous` holds what was there (one extra read per write)
		needsPrevious: true,
		after: ({ operation, id, previous, entity }) => notifySecurity(operation, id, previous, entity),
		// runs instead of `after` when the write itself threw
		failed: ({ operation, id, error }) => alertOps(`${operation} on user ${id} failed`, error)
	},

	// a group of your choosing: any predicate over the name
	{
		collections: (name) => ['harawi_documents', 'khipu_charts', 'khipu_datasets'].includes(name),
		before: ({ operation, request }) => {
			// creating and saving need a signed-in person; deleting has its own rule
			if (operation === 'remove') return;
			// `request` is whoever is asking
			if (!request?.locals.user) throw new Error('Sign in to write content');
		}
	},

	// by what they hold: the predicate also gets the schema, whatever the collection ends up called
	{
		collections: (_name, schema) => schema === chartSchema,
		after: ({ operation, id }) => console.log('chart', operation, id)
	},

	// everything, including reads: by default only writes (`insert`, `put`, `remove`) reach a hook
	{
		operations: ['get', 'find', 'insert', 'put', 'remove'],
		after: ({ operation, collection }) => metrics.count(`${collection}.${operation}`)
	}
];

createPacha({ plugins, collections, hooks });
```

### A hook that ships with a plugin

A rule that belongs to a plugin of your own goes in its `definePlugin`, so it holds wherever the plugin is installed, and nobody has to remember to add it to `createPacha`:

```ts
export const notesPlugin = definePlugin({
	name: 'notes',
	systems: [
		provide(EntrySystem, ({ collections }) => new EntrySystemImplementation(collections('notes_entries', { schema: noteSchema })))
	],
	hooks: [
		{
			collections: 'notes_entries',
			before: ({ operation, entity }) => {
				// a rule about the data, whoever writes it: a screen, a script, another plugin
				if (operation === 'insert' && !String(entity?.title ?? '').trim()) throw new Error('A note needs a title');
			}
		},
		{
			// react to what any system announces, not only this plugin's
			onEvent: ({ type, data }) => {
				if (type === 'chakana.login-failed') console.warn('Failed login for', data.email);
			}
		}
	]
});
```

### Operations

Every hook event says what is being done in `event.operation`, one of these (the type is `CollectionOperation`, so an editor suggests them and flags a misspelling):

| Operation | What it is |
|---|---|
| `insert` | Writing a new entity: refused if the id is taken. It is also what a hook sees when a system uses `create` (the id is already there). |
| `put` | Writing an entity that may or may not exist: inserts it, or replaces the one with that id. |
| `remove` | Deleting an entity. |
| `get`, `find`, `count` | Reads. |

**Only the writes** (`insert`, `put`, `remove`) reach a hook by default. Reads are many, and most are a system looking something up, so a hook receives them only if it lists them in `operations`. To cover every way of writing, compare with all three: a rule about creating things has to consider `put`, which creates when the id is new.

## Assets: reusable things other assets embed

An **asset** is something made once and used in many places: a chart, a table, a quote. A plugin that owns a kind of asset declares it in `definePlugin({ assets })`. Another asset that composes content (a document, from `@pacha-cms/harawi` for example) refers to it by `{ kind, id }` and never knows what is behind it. Assets are part of pacha itself, not a plugin: the system `pacha.assets` (token `AssetSystem`) is always there, so no host can forget to install it.

```ts
definePlugin({
	name: 'khipu',
	assets: [{
		key: 'chart',                          // stored in documents: do not rename it once in use
		label: 'Graph',
		schema: chartSchema,                   // what they are: the schema of their collection, lets pacha protect them
		freeze: 'snapshot',                    // a published version keeps the chart as it was
		resolve: async (id) => charts.get(id), // what rendering needs, fetched on the server
		list: async (user) => [...]            // what a picker offers this person
	}]
});
```

| Field | What for |
|---|---|
| `key`, `label` | Stored in documents, and the insert-menu text |
| `schema` | The schema of the assets, the same one the plugin gives to `collections(name, { schema })`: whatever the host calls that collection, pacha knows it holds this kind. With it, removing an asset that is embedded somewhere throws `AssetInUseError` |
| `resolve(id, context)` | Fetches what the renderer needs (`null` when it no longer exists). A kind without it cannot be embedded or served (it can still embed others): harawi's `document` is like that until something needs to publish documents |
| `list(user, options)` | What a picker offers. Without it the kind cannot be picked from a list |
| `freeze` | `'live'` (default): readers see the current asset. `'snapshot'`: a version keeps the copy taken when it was created |
| `embeds` | For kinds that hold references to others: `refs(entity)`, pure, says which assets an entity of the `schema` embeds (typed by it); `kinds` limits which |
| `text` | Plain-text stand-in, for search and previews |

What pacha does with it, with nothing for plugins to remember:

- **Who embeds what.** A hook on every composer's collection keeps `pacha_asset_links` in step with what `embeds.refs` says. `assets.usedBy(ref)` answers who embeds an asset.
- **No broken references.** A `before` hook on each asset's collection refuses to remove one that is embedded.
- **Versions that do not change.** A system that makes versions announces them (`announceVersion(emit, { kind, id, version }, refs)`, in `pacha.version-created`), and for every `snapshot` kind pacha keeps what `resolve` returned in `pacha_asset_snapshots`. `assets.resolve(ref, { within: { kind, id, version } })` then returns that copy. If a version was never announced (it predates this, or the announcement failed), the first read freezes what is there then.
- **A kind graph that makes sense.** Kinds that embed each other in a circle make pacha refuse to start, and so does an `embeds` that names a kind nobody declares.

How a kind is drawn is not here (the core knows no Svelte): the plugin ships an `AssetUI` in the part of the package the browser loads, and `@pacha-cms/harawi` uses it. See [@pacha-cms/khipu](https://github.com/EzequielPuerta/pacha-khipu) for a producer and [@pacha-cms/harawi](https://github.com/EzequielPuerta/pacha-harawi) for a composer.

Permissions on single assets (this person may see this chart) are not here yet. `AuthorizerSystem.can` will take the asset as an optional third argument when they arrive, so plugins written now will not change.

## Storage: interfaces and adapters

Pacha has no query layer. Plugins talk to two interfaces, and each ships adapters:

- **`Collection`** (entities described by a schema, with indexes, unique constraints and comparisons by range) and **`BlobStore`** (files), in the core. Every system of every plugin (the users of `@pacha-cms/chakana`, the datasets of `@pacha-cms/khipu`, the documents of `@pacha-cms/harawi`) is written **once** against them, so it runs on memory, SQLite (as real tables with real columns), Mongo or whatever adapter you write. Adapters for real databases are separate packages, one per engine (`@pacha-cms/adapter-sqlite`, `@pacha-cms/adapter-mongoose`), so the core depends on no database.

There is one implementation of each system, not one per database: what varies between databases is the adapter, written once per engine, and a plugin never has to know which one it got.

The host chooses where data lives once, in `createPacha({ collections, blobs })`, and any plugin, or any single system, can be given another, so an app can keep users in Mongo, datasets in SQLite and files on disk. When you need the engine's own power, the adapters expose it explicitly. Details in [storage](storage.md).

## What pacha does not do

Authenticate, draw screens, pick your database, or host a server. If you are missing any of that, it is a plugin (or your app).
