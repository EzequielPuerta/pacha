# Quick start

## A minimal example

A custom plugin from end to end, in about 30 lines: it stores notes, declares its permission and its menu entry, and provides a system. The database is chosen outside, with a single line.

```ts
// src/lib/server/notes.ts
import { defineSystem, definePlugin, provide } from '@pacha-cms/core';
import { datetime, defineSchema, text, uuid } from '@pacha-cms/core/collections';
import type { Infer } from '@pacha-cms/core/collections';

// The shape of a note, declared once: the `Note` type is inferred
// from it, and SQL databases get real columns from it.
export const noteSchema = defineSchema({
   id: uuid(),
   title: text(),
   createdAt: datetime()
});
export type Note = Infer<typeof noteSchema>;

// The contract: what the system promises.
export interface EntrySystem {
   list(): Promise<Note[]>;
   create(title: string): Promise<Note>;
}

// The token, named like the contract: what other code asks for, "<plugin>.<system>".
export const EntrySystem = defineSystem<EntrySystem>('notes.entries');

export const notesPlugin = definePlugin({
   name: 'notes',
   permissions: [{ key: 'notes.entries.write', label: 'Write notes' }],
   adminNav: [{
      label: 'Notes',
      href: '/admin/notes',
      permission: 'notes.entries.write'
   }],
   systems: [
      // `collections` is where the host decided data lives:
      // this plugin never names a database.
      provide(EntrySystem, ({ collections }): EntrySystem => {
         const notes = collections('notes_entries', { schema: noteSchema });
         return {
            list: () => notes.find({ orderBy: { field: 'createdAt', direction: 'desc' } }),
            // `create` makes the id
            create: (title) => notes.create({ title, createdAt: new Date() })
         };
      })
   ]
});
```

```ts
// src/lib/server/pacha.ts
import { createPacha } from '@pacha-cms/core';
import { memoryCollections } from '@pacha-cms/core/collections/memory';
import { notesPlugin, EntrySystem } from './notes';

export const pacha = createPacha({
	plugins: [notesPlugin],
   // the database: change only this line
	collections: memoryCollections()
});
export const notes = pacha.system(EntrySystem);
```

```ts
// src/hooks.server.ts
import { pacha } from '$lib/server/pacha';
// every plugin's handler, in order
export const handle = pacha.handle;
```

You can now call `notes.list()` from any `load`, and `pacha.adminNav(can)` to build the menu. To store in SQLite or Mongo, install the adapter (`@pacha-cms/adapter-sqlite` or `@pacha-cms/adapter-mongoose`) and swap `memoryCollections()` for `sqliteCollections(db)` or `mongooseCollections(mongoose)`; the plugin does not notice. The full example, with a demo login, routes and tests, is in [`examples/basic`](../examples/basic).

## Setting up a starter project

1. **Create the SvelteKit app** (Svelte 5, SvelteKit 2, Node 22 or newer):

   ```bash
   pnpm dlx sv create my-site && cd my-site
   ```

   Use `@sveltejs/adapter-node` for production.

2. **Install pacha and the plugins you need:**

   ```bash
   pnpm add @pacha-cms/core @pacha-cms/chakana        # core + users
   pnpm add @pacha-cms/adapter-sqlite       # storage (or @pacha-cms/adapter-mongoose)
   pnpm add @pacha-cms/khipu @pacha-cms/harawi   # optional: datasets/charts and editor
   ```

   Each plugin asks for `@pacha-cms/core` and `@sveltejs/kit` as *peer dependencies*.

3. **Create `src/lib/server/pacha.ts`**: this is where plugins are built and `createPacha` is called. It is the only place that knows which database each plugin uses.

   ```ts
   import { createPacha } from '@pacha-cms/core';
   import { createChakana } from '@pacha-cms/chakana';
   import { sqliteCollections } from '@pacha-cms/adapter-sqlite';
   import { DatabaseSync } from 'node:sqlite';
   import { env } from '$env/dynamic/private';

   const db = new DatabaseSync('./data.db');

   export const chakana = createChakana({
   	secret: () => env.AUTH_SECRET!,  // read lazily, only when used
   	roles: { editor: { label: 'Editor', permissions: ['notes.entries.write'] } },
   	paths: { login: '/login', home: '/admin', allowedRedirectPrefixes: ['/admin'] },
   	superAdmin: () => ({ email: env.ADMIN_EMAIL, password: env.ADMIN_PASSWORD })
   });

   // Order matters: the users plugin goes first, so the others already find `locals.user`.
   // `collections` and `blobs` are where every other plugin keeps its data.
   export const pacha = createPacha({
      plugins: [chakana /*, other plugins */],
      collections: sqliteCollections(db)
   });
   ```

4. **Wire the hook** in `src/hooks.server.ts`:

   ```ts
   import { sequence } from '@sveltejs/kit/hooks';
   import { pacha } from '$lib/server/pacha';

   export const handle = sequence(pacha.handle /*, your own handlers */);
   ```

5. **Declare the type of `locals.user`** in `src/app.d.ts`, so your routes and layouts know who is browsing. Chakana fills it in on every request, with `null` when nobody is signed in:

   ```ts
   // src/app.d.ts
   import type { SessionUser } from '@pacha-cms/chakana';

   declare global {
   	namespace App {
   		interface Locals {
   			user: SessionUser | null;
   		}
   	}
   }

   export {};
   ```

   If you use another users plugin, declare whatever it puts in `locals` (its README says what).

6. **Add routes.** A plugin's routes are one line each:

   ```ts
   // src/routes/login/+page.server.ts
   export const { load, actions } = chakana.routes.login;
   ```

7. **Environment variables:** `AUTH_SECRET` (required in production) and, if you use a superuser, `ADMIN_EMAIL` and `ADMIN_PASSWORD`.

> [!WARNING]
> Try the production build, not only `pnpm dev`: that is where duplicate copies of SvelteKit and `ORIGIN` problems show up (see [production](production.md)).

## Next steps

- [Concepts](concepts.md): how plugins, permissions and the menu fit together.
- [Storage](storage.md): `Collection`, `BlobStore` and how to change database.
- [Writing plugins](writing-plugins.md).
- [Official plugins](plugins.md).
