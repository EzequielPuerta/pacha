# Pacha and viracocha

[`viracocha`](https://github.com/EzequielPuerta/viracocha) is a separate SvelteKit toolkit for building admin screens from metadata: you describe an entity once (its fields and how to show them) and get a table with pagination, search and filters, plus create/read/update forms, validation and row actions. It is built on Tailwind CSS and daisyUI.

## Why pacha uses it

Most of what a plugin shows in an admin panel is the same shape: a list of things, a form to edit one, a few actions on each row. Writing those by hand in every plugin would give each one its own look and its own bugs. Using viracocha instead means:

- **One definition, the whole screen.** `@pacha-cms/chakana`'s users screen is `GenericCRUD` driven by `userMetadata()`: fields, columns, filters and forms come from that metadata, not from markup.
- **Every admin looks and behaves the same,** whether it comes from a plugin or from your own app, because they share the components.
- **Customizing is data, not forks.** A plugin exports its metadata as a plain object; you spread it and change or add fields (an extra column, a handle, a custom cell) and pass it back.

## What depends on it, and what does not

| | Uses viracocha? |
|---|---|
| `@pacha-cms/core` (the core) | **No.** It draws nothing and imports no UI. |
| `@pacha-cms/chakana` | **Optional.** Its login, register and reset forms, the password modals, and the users and roles screens use viracocha. |
| `@pacha-cms/khipu` | **Optional.** The datasets and charts screens are `GenericCRUD`; the chart editor is its own screen. |
| `@pacha-cms/harawi` | **Optional.** The documents screen is `GenericCRUD`; the editor is its own screen. |
| `@pacha-cms/chasqui` | **Optional.** The publications screen is `GenericCRUD`; the inline publish panel is its own. |
| `@pacha-cms/yuyay` | **Optional.** The audit log is a read-only `GenericCRUD`, with filters above it. |
| Your own admin | Your choice. It is the natural way to build CRUD screens next to the plugins'. |

In every plugin, `viracocha` is an **optional peer dependency**. The server side (systems, routes) never imports it, so if you only use a plugin's routes and draw your own screens you do not install it. Install it when you want the ready-made components (`@pacha-cms/chakana/client`, `@pacha-cms/khipu/client`…). Only the list-and-form screens use it: a screen that is not a CRUD (the chart editor, the document editor, the publish panel) is the plugin's own.

## Setting it up

```bash
pnpm add viracocha
pnpm add -D tailwindcss daisyui
```

Add the styles in your `app.css`, right after Tailwind (Tailwind never scans `node_modules`, and this file tells it where viracocha's classes are):

```css
@import 'tailwindcss';
@plugin 'daisyui';
@import 'viracocha/tailwind.css';
```

Then use a plugin's screens as they come:

```svelte
<!-- src/routes/admin/users/+page.svelte -->
<script lang="ts">
	import { UsersAdmin } from '@pacha-cms/chakana/client';
	let { data, form } = $props();
</script>

<UsersAdmin {data} {form} />
```

```ts
// src/routes/admin/users/+page.server.ts
export const { load, actions } = chakana.routes.users;
```

Customize by starting from the plugin's metadata (the labels come in Spanish and English, following the page's language, and this is where you change one; see [internationalization](i18n.md)):

```svelte
<script lang="ts">
	import { UsersAdmin, userMetadata } from '@pacha-cms/chakana/client';

	let { data, form } = $props();
	const meta = { ...userMetadata(data.roleOptions), email: { ...userMetadata().email, label: 'Email address' } };
</script>

<UsersAdmin {data} {form} {meta} />
```

## Your own CRUD

The same engine builds the screens of your own plugins and models. The full guide (metadata, validation, row actions, server-side pagination, i18n and the CSS variables) lives in [viracocha's README](https://github.com/EzequielPuerta/viracocha#readme).

## Without viracocha

Nothing in pacha requires it. A plugin's routes (`load` and `actions`) are independent of the screens: you can call them from your own components and ignore the ready-made ones.
