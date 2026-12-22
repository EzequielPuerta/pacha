import { describe, it, expect, vi } from 'vitest';
import { defineMessages } from '../src/lib/index.js';
import { messagesFor } from '../src/lib/client/state.js';
import type { I18nState } from '../src/lib/client/state.js';

const khipu = defineMessages('khipu', {
	es: { 'actions.create': 'Crear', 'errors.inUse': (name: string) => `«${name}» está en uso` },
	en: { 'actions.create': 'Create', 'errors.inUse': (name: string) => `"${name}" is in use` }
});

describe('the browser side', () => {
	it('speaks the language of the page, without the plugin’s name in the key', () => {
		const t = messagesFor(khipu, () => ({ locale: 'en' }));
		expect(t('actions.create')).toBe('Create');
		expect(t('errors.inUse', 'Sales')).toBe('"Sales" is in use');
	});
	it('follows a change of language without being made again', () => {
		let state: I18nState = { locale: 'es' };
		const t = messagesFor(khipu, () => state);
		expect(t('actions.create')).toBe('Crear');
		state = { locale: 'en' };
		expect(t('actions.create')).toBe('Create');
	});
	it('applies what the app says, and a language it adds falls back to the default', () => {
		const t = messagesFor(khipu, () => ({
			locale: 'pt',
			messages: { pt: { 'khipu.actions.create': 'Criar' } }
		}));
		expect(t('actions.create')).toBe('Criar');
		expect(t('errors.inUse', 'Vendas')).toBe('«Vendas» está en uso');
	});
	it('says the key when there is no message, and warns', () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
		const t = messagesFor(khipu, () => ({ locale: 'es' }));
		expect((t as (key: string) => string)('nope')).toBe('khipu.nope');
		expect(warn).toHaveBeenCalled();
		warn.mockRestore();
	});
});
