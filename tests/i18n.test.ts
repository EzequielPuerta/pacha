import { describe, it, expect, vi } from 'vitest';
import type { Handle, RequestEvent } from '@sveltejs/kit';
import {
	createPacha,
	currentRequest,
	defineMessages,
	definePlugin,
	msg
} from '../src/lib/index.js';

vi.mock('@sveltejs/kit/hooks', () => ({
	sequence:
		(...handles: Handle[]): Handle =>
		({ event, resolve }) => {
			const run = (i: number): Promise<Response> =>
				i === handles.length
					? Promise.resolve(resolve(event))
					: Promise.resolve(handles[i]({ event, resolve: () => run(i + 1) }));
			return run(0);
		}
}));

const khipu = defineMessages('khipu', {
	es: {
		'nav.datasets': 'Datasets',
		'perm.write': 'Subir datasets',
		'errors.inUse': (name: string, n: number) => `«${name}» está en uso en ${n} lugares`
	},
	en: {
		'nav.datasets': 'Datasets',
		'perm.write': 'Upload datasets',
		'errors.inUse': (name: string, n: number) => `"${name}" is used in ${n} places`
	}
});
const plugin = definePlugin({
	name: 'khipu',
	messages: khipu,
	permissions: [{ key: 'khipu.datasets.write', label: msg(khipu, 'perm.write') }],
	adminNav: [{ label: msg(khipu, 'nav.datasets'), href: '/app/datasets' }]
});

function requestWith(init: { accept?: string; cookie?: string; host?: string } = {}) {
	const jar = new Map<string, string>(init.cookie ? [['pacha_locale', init.cookie]] : []);
	return {
		url: new URL(`https://${init.host ?? 'example.com'}/`),
		request: new Request('https://example.com/', {
			headers: init.accept ? { 'accept-language': init.accept } : {}
		}),
		cookies: {
			get: (name: string) => jar.get(name),
			set: (name: string, value: string) => void jar.set(name, value)
		},
		locals: {} as Record<string, unknown>
	} as unknown as RequestEvent & { cookies: { set(name: string, value: string): void } };
}

/** Serves a fake request through `pacha.handle` and says what the code inside saw. */
async function seen<T>(
	pacha: ReturnType<typeof createPacha>,
	event: RequestEvent,
	read: () => T
): Promise<T> {
	let out!: T;
	await pacha.handle({ event, resolve: async () => ((out = read()), new Response('ok')) });
	return out;
}

describe('which language a request speaks', () => {
	const pacha = createPacha({ plugins: [plugin] });

	it('is the default one when nothing says otherwise', async () => {
		expect(await seen(pacha, requestWith(), () => pacha.locale())).toBe('es');
	});
	it('follows the browser, most wanted first, ignoring what the app does not offer', async () => {
		expect(
			await seen(pacha, requestWith({ accept: 'fr-FR,fr;q=0.9,en;q=0.8,es;q=0.5' }), () =>
				pacha.locale()
			)
		).toBe('en');
		expect(await seen(pacha, requestWith({ accept: 'en-GB' }), () => pacha.locale())).toBe('en');
	});
	it('prefers the person’s cookie over the browser', async () => {
		expect(
			await seen(pacha, requestWith({ accept: 'en', cookie: 'es' }), () => pacha.locale())
		).toBe('es');
	});
	it('lets the app decide before anyone else, and ignores an answer it does not offer', async () => {
		const own = createPacha({
			plugins: [plugin],
			locales: {
				resolve: (event) =>
					event.url.hostname.startsWith('en.')
						? 'en'
						: event.url.hostname.startsWith('xx.')
							? 'xx'
							: undefined
			}
		});
		expect(
			await seen(own, requestWith({ host: 'en.example.com', cookie: 'es' }), () => own.locale())
		).toBe('en');
		expect(
			await seen(own, requestWith({ host: 'xx.example.com', accept: 'en' }), () => own.locale())
		).toBe('en');
	});
	it('is on locals.locale, for every hook and load', async () => {
		const event = requestWith({ accept: 'en' });
		await seen(pacha, event, () => 0);
		expect((event.locals as { locale?: string }).locale).toBe('en');
		expect(
			await seen(
				pacha,
				requestWith({ accept: 'en' }),
				() => (currentRequest()?.locals as { locale: string }).locale
			)
		).toBe('en');
	});
	it('remembers a choice in a cookie, only for a language the app offers', () => {
		const event = requestWith();
		pacha.setLocale(event.cookies as never, 'en');
		expect(event.cookies.get('pacha_locale')).toBe('en');
		expect(() => pacha.setLocale(event.cookies as never, 'xx')).toThrow(/does not offer "xx"/);
	});
});

describe('what the plugins say', () => {
	const pacha = createPacha({ plugins: [plugin] });

	it('translates the labels a plugin declared, in the language of the request that reads them', async () => {
		expect(
			await seen(pacha, requestWith({ accept: 'en' }), () => [
				pacha.adminNav()[0].label,
				pacha.permissions()[0].label
			])
		).toEqual(['Datasets', 'Upload datasets']);
		expect(await seen(pacha, requestWith(), () => pacha.permissions()[0].label)).toBe(
			'Subir datasets'
		);
	});
	it('takes values in a message, so plurals and word order are the translator’s', async () => {
		expect(
			await seen(pacha, requestWith({ accept: 'en' }), () =>
				pacha.t('khipu.errors.inUse', 'Sales', 3)
			)
		).toBe('"Sales" is used in 3 places');
		expect(pacha.translator('es')('khipu.errors.inUse', 'Ventas', 1)).toBe(
			'«Ventas» está en uso en 1 lugares'
		);
	});
	it('says the key itself when nobody has the message, and warns once', () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
		expect(pacha.translator('es')('khipu.nope')).toBe('khipu.nope');
		pacha.translator('es')('khipu.nope');
		expect(warn).toHaveBeenCalledTimes(1);
		warn.mockRestore();
	});
	it('checks, at compile time, that every language has the keys and arguments of the first', () => {
		// @ts-expect-error `en` lacks a key `es` has
		defineMessages('demo', { es: { a: 'a', b: 'b' }, en: { a: 'a' } });
		// @ts-expect-error `en` takes other arguments
		defineMessages('demo', { es: { a: (n: number) => `${n}` }, en: { a: (n: string) => n } });
	});
	it('refuses messages that do not start with the plugin’s name', () => {
		expect(() =>
			createPacha({ plugins: [definePlugin({ name: 'other', messages: khipu })] })
		).toThrow(/start with its own name/);
	});
});

describe('what the app says', () => {
	it('overrides a message, by its full key', async () => {
		const pacha = createPacha({
			plugins: [plugin],
			messages: { en: { 'khipu.nav.datasets': 'Data' } }
		});
		expect(await seen(pacha, requestWith({ accept: 'en' }), () => pacha.adminNav()[0].label)).toBe(
			'Data'
		);
		expect(await seen(pacha, requestWith(), () => pacha.adminNav()[0].label)).toBe('Datasets');
	});
	it('adds a language the plugins do not have, falling back to the default for what it leaves out', async () => {
		const pacha = createPacha({
			plugins: [plugin],
			messages: { pt: { 'khipu.nav.datasets': 'Conjuntos' } }
		});
		expect(pacha.locales()).toContain('pt');
		expect(
			await seen(pacha, requestWith({ accept: 'pt-BR,pt;q=0.9' }), () => [
				pacha.adminNav()[0].label,
				pacha.permissions()[0].label
			])
		).toEqual(['Conjuntos', 'Subir datasets']);
		expect(pacha.missingMessages('pt')).toEqual(['khipu.perm.write', 'khipu.errors.inUse']);
		expect(pacha.missingMessages('en')).toEqual([]);
	});
	it('refuses a default language it does not offer, and codes that are not languages', () => {
		expect(() => createPacha({ plugins: [], locales: { default: 'fr' } })).toThrow(
			/not among the supported/
		);
		expect(() => createPacha({ plugins: [], messages: { 'not a code': {} } })).toThrow(
			/Invalid language/
		);
	});
});

describe('one plugin’s messages', () => {
	it('are asked without the plugin’s name, in the language of the request', async () => {
		const pacha = createPacha({ plugins: [plugin] });
		const t = pacha.scoped(khipu);
		expect(await seen(pacha, requestWith({ accept: 'en' }), () => t('perm.write'))).toBe(
			'Upload datasets'
		);
		expect(await seen(pacha, requestWith(), () => t('errors.inUse', 'Ventas', 2))).toBe(
			'«Ventas» está en uso en 2 lugares'
		);
	});
});

describe('the list of a plugin’s messages', () => {
	it('lists every key, by section, in every language, with the arguments of the messages that take values', async () => {
		const { messagesMarkdown } = await import('../src/lib/i18n/index.js');
		const doc = messagesMarkdown(khipu);
		expect(doc).toContain('# khipu: messages');
		expect(doc).toContain('## nav');
		expect(doc).toContain('| `khipu.nav.datasets` | `Datasets` | `Datasets` |');
		expect(doc).toContain('| `khipu.perm.write` | `Subir datasets` | `Upload datasets` |');
		expect(doc).toMatch(/\| `khipu\.errors\.inUse` \| `` \(name, n\) => `/);
		expect(doc).toContain('"${name}" is used in ${n} places');
		expect(doc).toContain('There are 3 messages');
	});
	it('shows a language that lacks a message with a dash, and a language the plugin adds after es and en', async () => {
		const { messagesMarkdown } = await import('../src/lib/i18n/index.js');
		const set = defineMessages('demo', {
			es: { 'a.one': 'uno', 'a.two': 'dos' },
			en: { 'a.one': 'one', 'a.two': 'two' },
			pt: { 'a.one': 'um' }
		});
		const doc = messagesMarkdown(set);
		expect(doc).toContain('| Key | es | en | pt |');
		expect(doc).toContain('| `demo.a.two` | `dos` | `two` | — |');
	});
	it('is the same every time, so a test can compare it with the file', async () => {
		const { messagesMarkdown } = await import('../src/lib/i18n/index.js');
		expect(messagesMarkdown(khipu)).toBe(messagesMarkdown(khipu));
	});
});
