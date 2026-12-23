# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project adheres to [Semantic Versioning](https://semver.org/).

## [0.1.1] - 2026-12-23

### Fixed

- **The production guide says which packages need the `svelte` field and export condition:** also those that import a value from `@pacha-cms/core`, such as a storage adapter, not only SvelteKit or Svelte.

## [0.1.0] - 2026-12-21

### Added

- **The plugin contract.** `definePlugin` and `createPacha` compose plugins into one SvelteKit handler (`pacha.handle`), in the order of the `plugins` list.
- **Systems.** What a plugin offers to the rest of the app: a contract (`XSystem`), a typed token made with `defineSystem` (`<plugin>.<system>`) and an implementation a plugin `provide`s. A system gets its collections, blob store and `emit` from pacha, and the host can swap an implementation.
- **Permissions, roles and the admin menu.** Plugins declare permissions, roles and navigation items in code; `AuthorizerSystem` answers `can`, and `permissions()`, `roles()` and `adminNav()` list what the installed plugins contribute.
- **Hooks.** Plain objects, in the host or inside a plugin, that take part in what the systems do without changing them: `before` (can refuse), `after` and `failed` for every write to every collection, and `onEvent` for what a system says happened (`emit('chakana.login-failed', …)`). They see the operation, the entity, the previous one if asked (`needsPrevious`) and the request. Reads reach a hook only if it asks. Fields marked `sensitive` are hidden by `redactEntity`.
- **Assets.** Reusable things that other assets embed (a chart in a document), declared with `definePlugin({ assets })` and referred to by `{ kind, id }`. The `pacha.assets` system is part of the core, so no host can forget it:
  - it keeps track of who embeds what (`assets.usedBy`) and refuses to remove an asset that is embedded (`AssetInUseError`);
  - a kind that freezes (`freeze: 'snapshot'`) keeps what a published version showed, even if the asset changes later;
  - it refuses to start if kinds embed each other in a circle or an `embeds` names a kind nobody declares;
  - `AssetUI` is how a plugin draws its kind in the browser, since the core knows no Svelte.
- **Collections and blob storage.** `Collection` (schemas, indexes, unique constraints, range comparisons) and `BlobStore` are the only storage interfaces plugins use, so each system is written once and runs on any adapter. Memory and filesystem implementations are included, and the host chooses where data lives for the whole app, for one plugin or for one system. Conformance suites (`collectionConformance`, `blobStoreConformance`) in `@pacha-cms/core/testing` check an adapter.
- **One i18n for every plugin.** `defineMessages`, locale resolution (the app's own `resolve`, then the `pacha_locale` cookie, then `Accept-Language`, then the default), Spanish and English from every plugin, and the app can override a text or add a language. `@pacha-cms/core/i18n` is pure; `@pacha-cms/core/client` carries the locale to components (`setI18n`, `useMessages`, `useLocale`).
- **`packageConformance`** in `@pacha-cms/core/testing`, which checks that a plugin's root entry is the server and `/client` is the browser, and `messagesDocConformance`, which fails when a plugin's `docs/messages.md` is out of date.
- **Entry points:** `@pacha-cms/core`, `@pacha-cms/core/client`, `@pacha-cms/core/i18n`, `@pacha-cms/core/collections`, `@pacha-cms/core/collections/memory`, `@pacha-cms/core/blobs`, `@pacha-cms/core/blobs/memory`, `@pacha-cms/core/blobs/filesystem` and `@pacha-cms/core/testing`.
