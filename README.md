<p align="center"><img src="assets/logos/pacha.png" alt="pacha" width="220" /></p>

# pacha

[![npm](https://img.shields.io/npm/v/pacha?label=npm&logo=npm&logoColor=white)](https://www.npmjs.com/package/pacha)
[![GitHub release (latest by date)](https://img.shields.io/github/v/release/EzequielPuerta/pacha?label=Latest%20Release&display_name=tag&logo=github&logoColor=white)](https://github.com/EzequielPuerta/pacha/releases/latest)
![GitHub License](https://img.shields.io/github/license/EzequielPuerta/pacha?label=License&logo=github&logoColor=white)
[![CI](https://img.shields.io/github/actions/workflow/status/EzequielPuerta/pacha/ci.yml?branch=main&label=CI&logo=githubactions&logoColor=white)](https://github.com/EzequielPuerta/pacha/actions/workflows/ci.yml)
[![CodeQL](https://img.shields.io/github/actions/workflow/status/EzequielPuerta/pacha/codeql.yml?branch=main&label=CodeQL&logo=github&logoColor=white)](https://github.com/EzequielPuerta/pacha/actions/workflows/codeql.yml)

A modular CMS for SvelteKit, built from plugins you install one by one. Pacha is the small core: it defines what a plugin is, composes them (request handlers, hooks, permissions, admin menu, assets, systems) and gives plugins two storage interfaces so they run on any database, with no ORM.

```ts
// src/lib/server/pacha.ts
import { createPacha } from 'pacha';
import { memoryCollections } from 'pacha/collections/memory';
import { MemoryBlobStore } from 'pacha/blobs/memory';
import { createChakana } from 'pacha-chakana';
import { createKhipu } from 'pacha-khipu';
import { createHarawi } from 'pacha-harawi';
import { env } from '$env/dynamic/private';

export const chakana = createChakana({
	secret: () => env.AUTH_SECRET!,
	roles: { editor: { label: 'Editor', permissions: ['khipu.datasets.write', 'harawi.documents.write'] } },
	sessions: { revocable: true },                                        // sessions you can end at any time
	superAdmin: { email: env.ADMIN_EMAIL, password: env.ADMIN_PASSWORD }   // created on the first request
});

export const khipu = createKhipu();

export const harawi = createHarawi({ secret: () => env.AUTH_SECRET! });

// One database and one file store for every plugin; any plugin, or any single system, can still take its own.
// Memory keeps this example self-contained: swap it for sqliteCollections(db) from pacha-adapter-sqlite,
// or mongooseCollections(mongoose) from pacha-adapter-mongoose, and nothing else changes.
// Harawi finds the assets the other plugins offer by itself.
export const pacha = createPacha({
	plugins: [chakana, khipu, harawi],
	collections: memoryCollections(),
	blobs: new MemoryBlobStore()
});
```

Every plugin has two entry points: `pacha-<name>` for the server and `pacha-<name>/client` for the browser (components and helpers).

Each plugin provides **systems** (users, datasets, documents…) behind typed names, and you ask pacha for them:

```ts
import { DatasetSystem } from 'pacha-khipu';

const datasets = pacha.system(DatasetSystem);   // typed; or khipu.datasets
await datasets.list({ visibility: 'public' });
```

```ts
// src/hooks.server.ts
import { pacha } from '$lib/server/pacha';

export const handle = pacha.handle; // every plugin's handler, in order
```

```ts
// src/routes/login/+page.server.ts
import { chakana } from '$lib/server/pacha';

export const { load, actions } = chakana.routes.login; // a ready-made login, one line
```

The [quick start](docs/quick-start.md) shows SQLite, and Mongo is the same one-line swap. Every plugin takes the same kind of storage (a collection factory, plus a blob store for files) and brings its own schemas, so changing database never means touching a plugin: see [storage](docs/storage.md). A replaceable system is also how you would swap one piece, such as the users, for your own, at your own risk: see [concepts](docs/concepts.md#systems).

<p align="center"><img src="assets/logos/family.png" alt="viracocha, pacha, chakana, khipu, harawi, yuyay and chasqui" width="760" /></p>

## The family

Each piece lives in its own repository.

### Plugins

What you install into `createPacha({ plugins })`. Every plugin needs `pacha` and some storage (an adapter, or your own `Collection`).

| Plugin | What it is | Requires | Repository |
|---|---|---|---|
| **pacha-chakana** | Users, roles, permissions, authentication, optional tenants | | [pacha-chakana](https://github.com/EzequielPuerta/pacha-chakana) |
| **pacha-yuyay** | Audit trail: who did what, and when | An `AuthorizerSystem` (chakana provides it) | [pacha-yuyay](https://github.com/EzequielPuerta/pacha-yuyay) |
| **pacha-khipu** | Datasets and charts | An `AuthorizerSystem` (chakana provides it) | [pacha-khipu](https://github.com/EzequielPuerta/pacha-khipu) |
| **pacha-harawi** | Collaborative rich-text editor with revisions | An `AuthorizerSystem` (chakana provides it) | [pacha-harawi](https://github.com/EzequielPuerta/pacha-harawi) |
| **pacha-chasqui** | Takes an asset (a document, a chart, a table) to an address and serves it, with rollback to an older version | An `AuthorizerSystem` (chakana provides it) | [pacha-chasqui](https://github.com/EzequielPuerta/pacha-chasqui) |

An `AuthorizerSystem` is the contract "may this person do this?": chakana provides it, and so could any plugin that knows who people are. pacha refuses to start if a plugin that needs one finds none, and says which. Plugins that share content do not depend on each other: khipu's charts and tables show up in harawi's editor when both are installed, and harawi works without khipu.

### Storage adapters

Where the plugins keep their data: you pass one to `createPacha({ collections })`, and no plugin changes when you swap it.

| Adapter | What it is | Repository |
|---|---|---|
| **pacha-adapter-sqlite** | SQLite storage: collections as real tables | [pacha-adapter-sqlite](https://github.com/EzequielPuerta/pacha-adapter-sqlite) |
| **pacha-adapter-mongoose** | MongoDB storage through Mongoose | [pacha-adapter-mongoose](https://github.com/EzequielPuerta/pacha-adapter-mongoose) |
| **pacha-adapter-http** | Collections in another service over HTTP (Node and FastAPI servers included) | [pacha-adapter-http](https://github.com/EzequielPuerta/pacha-adapter-http) |

### Viracocha

[**viracocha**](https://github.com/EzequielPuerta/viracocha) is a UI kit for admin screens (tables, forms, CRUD). The plugins' screens are built with it, but it is not a plugin and does not need pacha: you can use it in any SvelteKit app.

## Install

```bash
pnpm add pacha
```

Requires SvelteKit 2 (`@sveltejs/kit`) and Node 22 or newer.

## Documentation

| Document | What it covers |
|---|---|
| [What pacha is and what it solves](docs/what-is-pacha.md) | The problem, what pacha does and does not do, when it fits |
| [Quick start](docs/quick-start.md) | A minimal example and how to set up a starter project |
| [Concepts](docs/concepts.md) | Plugins, composition and order, permissions, admin menu, systems, assets, storage |
| [Storage](docs/storage.md) | `Collection`, `BlobStore`, the adapters, several databases, writing an adapter |
| [Pacha and viracocha](docs/viracocha.md) | How the plugins use viracocha, and why |
| [Writing plugins](docs/writing-plugins.md) | Build your own plugin and package it |
| [Official plugins](docs/plugins.md) | A map of chakana, khipu, harawi and yuyay |
| [Internationalization](docs/i18n.md) | Languages, what each request speaks, adding a language, writing translatable plugins |
| [Going to production](docs/production.md) | Build, secrets, `ORIGIN`, storage, collaboration |
| [Example app](examples/basic) | A working SvelteKit app: routes, a custom plugin, permissions, menu |

## Development

```bash
pnpm install
pnpm build                       # svelte-package + publint
pnpm check                       # types
pnpm test                        # needs no database: it runs the conformance suites on the memory adapter
```

The storage adapters for real databases live in their own repositories ([`pacha-adapter-sqlite`](https://github.com/EzequielPuerta/pacha-adapter-sqlite), [`pacha-adapter-mongoose`](https://github.com/EzequielPuerta/pacha-adapter-mongoose)) and run the same suites against their engine. The example app lives in `examples/basic` as a pnpm workspace member.

The logos (`assets/logos`) are generated: `python3 assets/logos/generate.py --png`.

## License

MIT © Ezequiel Puerta
