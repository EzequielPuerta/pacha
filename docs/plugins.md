# Official plugins

Each plugin lives in its own repository and documents itself in depth in its own README. This page is only a map.

| Plugin | Repository | What it gives you |
|---|---|---|
| **@pacha-cms/chakana** | [EzequielPuerta/pacha-chakana](https://github.com/EzequielPuerta/pacha-chakana) | Users, roles (built in and created by administrators), permissions, sessions, password reset, optional tenants and public sign-up. Its systems run on any pacha collection adapter. |
| **@pacha-cms/khipu** | [EzequielPuerta/pacha-khipu](https://github.com/EzequielPuerta/pacha-khipu) | Datasets (CSV or JSON) and charts as serializable configuration, with a full chart editor and a `chart` asset documents can embed. |
| **@pacha-cms/harawi** | [EzequielPuerta/pacha-harawi](https://github.com/EzequielPuerta/pacha-harawi) | Collaborative rich-text documents, drafts and immutable numbered revisions, a light renderer, and the assets other plugins contribute (charts, tables…). |
| **@pacha-cms/chasqui** | [EzequielPuerta/pacha-chasqui](https://github.com/EzequielPuerta/pacha-chasqui) | Takes an asset (a document, a chart, a table) to an address the app chooses and serves it: the latest version by default, or an older one pinned for a rollback. A screen in the menu and a panel to publish from inside another plugin's editor. |
| **@pacha-cms/yuyay** | [EzequielPuerta/pacha-yuyay](https://github.com/EzequielPuerta/pacha-yuyay) | An audit trail: who created, changed or deleted what and when (and viewed it, if you ask), plus logins and other events, with a screen to search it. It listens to the hooks on every collection, so the other plugins do not change. |

## What each one declares

| Plugin | Permissions | Admin menu | Assets |
|---|---|---|---|
| chakana | `chakana.users.manage`, `chakana.roles.manage` | Users, Roles | – |
| khipu | `khipu.datasets.write`, `khipu.datasets.admin`, `khipu.charts.write`, `khipu.charts.admin` | Datasets, Charts | `chart`, `table` |
| harawi | `harawi.documents.write`, `harawi.documents.admin` | – | `document` (it embeds the others) |
| chasqui | `chasqui.publications.publish`, `chasqui.publications.admin` | Publications | `publication` (what is published, so it cannot be deleted) |
| yuyay | `yuyay.log.read` | Audit | – |

## Installing one

```bash
pnpm add @pacha-cms/chakana
```

```ts
import { createPacha } from '@pacha-cms/core';
import { createChakana } from '@pacha-cms/chakana';

const chakana = createChakana({ /* its own storage and options */ });
export const pacha = createPacha({ plugins: [chakana] });
```

Every plugin follows the same shape: a `create<Name>(config)` factory returns the plugin plus the ready-made routes you wire into your app, and the plugin provides its systems to `createPacha`. Each system is written once over `Collection`, so it runs on every database. See [writing plugins](writing-plugins.md) for the pattern.

## Combining them

A typical site installs the three, in this order:

```ts
export const pacha = createPacha({
	plugins: [chakana, khipu, harawi]   // users first; harawi last, it embeds what the others declare
});
```

and harawi offers the assets the others contributed, so a chart made in khipu can be inserted into a document written in harawi.

## Storage adapters

Not plugins (they contribute no handler, permission or menu) but packages you install next to them: they give the plugins a database.

| Adapter | Repository | What it gives you |
|---|---|---|
| **@pacha-cms/adapter-sqlite** | [EzequielPuerta/pacha-adapter-sqlite](https://github.com/EzequielPuerta/pacha-adapter-sqlite) | Collections as real SQLite tables, with typed columns and real indexes, on `node:sqlite` or `better-sqlite3`. |
| **@pacha-cms/adapter-mongoose** | [EzequielPuerta/pacha-adapter-mongoose](https://github.com/EzequielPuerta/pacha-adapter-mongoose) | Collections as MongoDB documents through Mongoose, with real indexes. |
| **@pacha-cms/adapter-http** | [EzequielPuerta/pacha-adapter-http](https://github.com/EzequielPuerta/pacha-adapter-http) | Collections in another service over HTTP, with the server side for Node and a FastAPI reference, so a backend can be the database of a pacha app. |

The memory adapter is part of `@pacha-cms/core`. See [storage](storage.md) for the contract and how to write another adapter.

## Storage per plugin

Every plugin takes its storage from the host. Khipu and harawi use the `collections` (and `blobs`) given to `createPacha`, unless you pass their own `collections` or `blobs`, or one for a single system (`storage`). Chakana does the same (`collections`, or `storage` for one of its systems). Each plugin brings its own schemas. See [storage](storage.md#where-systems-keep-their-data).
