# Going to production

Most of these problems do not show in `pnpm dev`. Run `pnpm build` and start the built server at least once before deploying.

## One copy of SvelteKit and Svelte

Pacha composes the plugins' handlers with SvelteKit's own `sequence`. If the server ends up with **two copies** of `@sveltejs/kit`, the handler fails at runtime with `Could not get the request store`. It happens when a package that imports SvelteKit is *externalized* by Vite and resolves its own copy.

- Every package that imports SvelteKit, Svelte or a value from `@pacha-cms/core` (a storage adapter imports `BaseCollection` and its errors) must declare the `svelte` field and `svelte` export condition. The official packages do. Do the same in your own plugins ([writing plugins](writing-plugins.md#8-package-it)).
- Declare `@pacha-cms/core` and `@sveltejs/kit` as peer dependencies, not regular ones.
- Install pacha packages from the registry (or from a packed tarball while developing), not with `link:` or a symlinked folder, which resolves Svelte and SvelteKit twice. In a workspace, add `resolve: { dedupe: ['@sveltejs/kit', 'svelte'] }` to the app's Vite config, as [`examples/basic`](../examples/basic/vite.config.ts) does.

## Secrets

Read secrets lazily so a build does not need them:

```ts
secret: () => env.AUTH_SECRET!    // a function, evaluated on first use
```

`AUTH_SECRET` is required in production. Use a long random value and keep it stable: changing it invalidates every session and pending password-reset link.

## `ORIGIN` and forms

`@sveltejs/adapter-node` rejects form POSTs (403, cross-site request forgery) when it cannot tell your public origin. Either set `ORIGIN` to the public URL (`https://example.com`) or, behind a proxy that sets the standard headers, set `PROTOCOL_HEADER=x-forwarded-proto` and `HOST_HEADER=x-forwarded-host`. If you serve each tenant on its own subdomain, prefer the headers: a fixed `ORIGIN` would erase the subdomain.

## Storage

- **Memory adapters are for tests and demos.** Nothing survives a restart.
- **Mongo and SQLite** keep each pacha collection separate (`prefix` option) and create what they need automatically, including the indexes a plugin asked for (Mongo builds them right before the first write to each collection).
- **Files (`BlobStore`):** `FsBlobStore` writes to a directory: put it on a persistent volume in containers, or implement the interface over S3 or similar.

## Live collaboration (`@pacha-cms/harawi`)

Real-time editing needs one extra process (`createCollabServer`), because SvelteKit cannot host WebSockets. Run it next to the app, on the same database, and expose it behind your proxy. Without it, editing still works one person at a time and saves over HTTP.

## Checklist

- [ ] `pnpm build` and `node build` start and render the home page.
- [ ] `AUTH_SECRET` is set and stable.
- [ ] `ORIGIN`, or `PROTOCOL_HEADER` and `HOST_HEADER`, are set; a form POST works in the built app.
- [ ] Only one copy of `@sveltejs/kit` (`pnpm why @sveltejs/kit`).
- [ ] Storage is persistent (no memory adapters), and files go to a persistent volume.
