# What pacha is and what it solves

Pacha is a set of small pieces for building sites with content (posts, datasets, users, charts…) **inside your own SvelteKit app**, with no separate server and no closed CMS. The core (`pacha`) is deliberately tiny: it defines what a *plugin* is and how plugins combine. Everything else (users, data, editor) comes from installing them.

## The problem

A content site almost always needs the same things: people who sign in, permissions, an admin panel, somewhere to keep things and, sometimes, a rich-text or chart editor. The usual answers have known costs:

- **A separate CMS (WordPress, a headless CMS):** another server, another language, another permission model, and your site ends up as a client of something you do not control.
- **Writing it every time:** login, panel and editor get rewritten in each project with small differences, and security fixes do not travel from one to the next.
- **A framework that decides for you:** it imposes a database or an ORM, and you live with that choice.

## What pacha does

1. **Composes plugins.** Each plugin declares what it contributes (a request handler, permissions, admin menu entries, assets, systems) and `createPacha` joins them in an order you control.
2. **Gathers what they declare.** The permissions and admin menu of every plugin end up in one place, so the panel can show each person only what is theirs.
3. **Does not pick your database.** There is no ORM. The host says where data lives, once, and every plugin follows unless it is told otherwise; the content plugins are written **once** against two minimal interfaces (`Collection` and `BlobStore`): they work in memory, SQLite, Mongo or whatever you implement. One app can use several databases at once.
4. **Leaves you in control.** A plugin gives you *pieces*: server functions, one-line routes and optional screens. Your app decides URLs, design and which screens to use.

## What it looks like

Install a plugin, declare it in one file, and its routes are one line each:

```ts
// src/lib/server/pacha.ts
export const pacha = createPacha({ plugins: [chakana, khipu, harawi] });

// src/routes/login/+page.server.ts
export const { load, actions } = chakana.routes.login;
```

The [quick start](quick-start.md) shows a complete example, and [`examples/basic`](../examples/basic) is a working app.

## What it is NOT

- **Not a CMS with its own interface.** The core draws nothing. Screens come in the plugins: use them or build your own. Plugins are optional too, but some need others to work. See [the family](../README.md#the-family) for what each one requires.
- **Not a server.** It runs inside your SvelteKit app. (The live collaboration of `@pacha-cms/harawi` needs a separate process because SvelteKit cannot host WebSockets; that is the only exception.)
- **Not an ORM or a generic query layer.** `Collection` filters by equality and by range (`lt`, `gt`, `in`…), sorts and limits, and stops there: no joins, no aggregations. On purpose: that is what can be promised in every database. When you need more, each adapter gives you the engine itself (`native`, `findNative`), so you can write complex queries and use its full power; see [storage](storage.md#when-you-need-the-engine-itself).
- **Does not authenticate.** Pacha declares permissions; whoever enforces them is the users plugin (`@pacha-cms/chakana`) or one of your own.

## When it fits and when it does not

It fits when your site is in SvelteKit and you want to avoid an extra server. It does not fit if you need a ready-made client-facing panel without writing any code, or of course, if your app does not use SvelteKit.

## The pieces

| Piece | What for |
|---|---|
| [`pacha`](https://github.com/EzequielPuerta/pacha) | The contract: plugins, composition, assets, `Collection`, `BlobStore` |
| [`@pacha-cms/chakana`](https://github.com/EzequielPuerta/pacha-chakana) | Users, roles, permissions, authentication, optional tenants |
| [`@pacha-cms/yuyay`](https://github.com/EzequielPuerta/pacha-yuyay) | Audit trail: who did what, and when |
| [`@pacha-cms/khipu`](https://github.com/EzequielPuerta/pacha-khipu) | Datasets and charts |
| [`@pacha-cms/harawi`](https://github.com/EzequielPuerta/pacha-harawi) | Collaborative rich-text editor |
| [`@pacha-cms/chasqui`](https://github.com/EzequielPuerta/pacha-chasqui) | Takes an asset to an address and serves it |
| [`@pacha-cms/adapter-sqlite`](https://github.com/EzequielPuerta/pacha-adapter-sqlite) | SQLite storage: collections as real tables |
| [`@pacha-cms/adapter-mongoose`](https://github.com/EzequielPuerta/pacha-adapter-mongoose) | MongoDB storage through Mongoose |
| [`@pacha-cms/adapter-http`](https://github.com/EzequielPuerta/pacha-adapter-http) | Collections in another service over HTTP (Node and FastAPI servers included) |
| [`viracocha`](https://github.com/EzequielPuerta/viracocha) | UI kit for admin screens; not a plugin, usable without pacha (see [viracocha.md](viracocha.md)) |

Which plugins need which others is in [the family](../README.md#the-family).

Next: [quick start](quick-start.md).
