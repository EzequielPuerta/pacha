# Basic example

A small SvelteKit app that shows what a basic pacha site looks like: two plugins composed together, a plugin of our own with its data, permissions and menu, routes that expose its service, and where to swap the database. It has no dependencies besides pacha itself, so it runs anywhere.

## Run it

From the repository root:

```bash
pnpm install
pnpm build                     # builds pacha, which the example imports
cd examples/basic
pnpm dev                       # http://localhost:5173
pnpm test                      # the notes plugin's tests
```

Sign in at `/login` as **editor** (can write notes) or **viewer** (can only look) and compare the admin menu.

## What it shows

| Idea | Where |
|---|---|
| Composing plugins in order, with `requires` | [`src/lib/server/pacha.ts`](src/lib/server/pacha.ts) |
| Wiring every plugin's hook with one line | [`src/hooks.server.ts`](src/hooks.server.ts) |
| A plugin with a hook that fills `locals` | [`plugins/demo-auth.ts`](src/lib/server/plugins/demo-auth.ts) |
| A plugin with a schema, data, a permission, a menu entry and a service | [`plugins/notes.ts`](src/lib/server/plugins/notes.ts) |
| A plugin that only adds a menu entry | [`plugins/inspector.ts`](src/lib/server/plugins/inspector.ts) |
| Choosing the database in one line | `createPacha({ collections })` in `pacha.ts` |
| Testing a plugin | [`tests/notes.test.ts`](tests/notes.test.ts) |

## Routes

| Route | What it does | Pacha features |
|---|---|---|
| `/` | Public list of notes | `pacha.system(EntrySystem)` in a `load` |
| `/login`, `/logout` | Demo sign-in via a cookie | the `demo-auth` hook |
| `/admin` | Admin home; redirects to `/login` when signed out | `pacha.adminNav(can)` builds the menu |
| `/admin/notes` | Create and delete notes; 403 without `notes.entries.write` | permission check, form actions |
| `/admin/plugins` | Installed plugins and declared permissions | `pacha.plugins`, `pacha.permissions()` |
| `GET /api/notes` | JSON list, public | a route exposing a plugin's service |
| `POST /api/notes` | Create a note; 403 without `notes.entries.write` | the same service over HTTP |

## Make it yours

**Another database.** Install the adapter (`pnpm add @pacha-cms/adapter-sqlite`) and change `pacha.ts`:

```ts
import { DatabaseSync } from 'node:sqlite';
import { sqliteCollections } from '@pacha-cms/adapter-sqlite';
const collections = sqliteCollections(new DatabaseSync('./notes.db'));
```

The `notes` plugin does not change.

**Installing a real plugin.** `demo-auth` is a stand-in. To use real users, install [`@pacha-cms/chakana`](https://github.com/EzequielPuerta/pacha-chakana) and put its plugin first:

```ts
export const pacha = createPacha({ plugins: [chakana, notesPlugin, inspector], collections });
```

then replace `locals.can(...)` with `chakana.access`. See the chakana README for the login routes.

**Writing a plugin of your own:** start from `plugins/notes.ts` and read [writing plugins](../../docs/writing-plugins.md).
