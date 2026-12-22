import { describe, expect, it } from 'vitest';
import { checkOptions } from '../src/lib/index.js';

const spec = {
	users: { required: 'a store, e.g. new CollectionUserStore(collections)' },
	secret: { required: 'a string or () => string' },
	roles: {},
	paths: {}
};

describe('checkOptions', () => {
	it('accepts valid options, with or without the optional ones', () => {
		expect(() => checkOptions('createX', { users: 1, secret: 's' }, spec)).not.toThrow();
		expect(() =>
			checkOptions('createX', { users: 1, secret: 's', roles: {}, paths: {} }, spec)
		).not.toThrow();
	});

	it('names the missing required option and says what to pass', () => {
		expect(() => checkOptions('createX', { secret: 's' }, spec)).toThrow(
			'createX: missing required option "users" (a store, e.g. new CollectionUserStore(collections)).'
		);
		expect(() => checkOptions('createX', {}, spec)).toThrow(/missing required option "users"/);
	});

	it('treats an option set to undefined as missing', () => {
		expect(() => checkOptions('createX', { users: 1, secret: undefined }, spec)).toThrow(
			/missing required option "secret"/
		);
	});

	it('flags an unknown option, suggests the closest valid one and lists the valid ones', () => {
		expect(() => checkOptions('createX', { users: 1, secret: 's', secrets: 'x' }, spec)).toThrow(
			'unknown option "secrets". Did you mean "secret"? Valid options: users, secret, roles, paths.'
		);
		expect(() => checkOptions('createX', { users: 1, secret: 's', Roles: {} }, spec)).toThrow(
			/unknown option "Roles"\. Did you mean "roles"\?/
		);
	});

	it('suggests a name when what was typed is the start of exactly one valid name', () => {
		expect(() => checkOptions('createX', { users: 1, secret: 's', rol: {} }, spec)).toThrow(
			/Did you mean "roles"\?/
		);
		// two valid names start with "se" (secret, sessions): ambiguous, so it does not guess
		expect(() =>
			checkOptions('createX', { users: 1, secret: 's', se: 1 }, { ...spec, sessions: {} })
		).toThrow(
			'createX: unknown option "se". Valid options: users, secret, roles, paths, sessions.'
		);
	});

	it('does not suggest anything when nothing is close', () => {
		expect(() =>
			checkOptions('createX', { users: 1, secret: 's', completelyDifferent: 1 }, spec)
		).toThrow(/unknown option "completelyDifferent"\. Valid options/);
	});

	it('explains what it expected when it is not given an object', () => {
		for (const bad of [undefined, null, 'x', 5, []]) {
			expect(() => checkOptions('createX', bad, spec)).toThrow(
				/createX: expected an options object like \{ users, secret, … \}, got/
			);
		}
		expect(() => checkOptions('createX', 'x', spec)).toThrow(/got string\./);
		expect(() => checkOptions('createX', null, spec)).toThrow(/got null\./);
	});
});

describe('checkOptions: nested options', () => {
	const nested = {
		secret: { required: 'a string' },
		cookie: { fields: { name: {}, maxAge: {}, sameSite: {} } },
		registration: {
			fields: { enabled: { required: 'true to let visitors sign up' }, defaultRoles: {} }
		},
		roles: {
			each: {
				fields: {
					label: { required: 'a name to show' },
					permissions: { required: 'a list of permission keys' }
				}
			}
		}
	};

	it('accepts valid nested options, and options that are not given', () => {
		expect(() => checkOptions('createX', { secret: 's' }, nested)).not.toThrow();
		expect(() =>
			checkOptions(
				'createX',
				{
					secret: 's',
					cookie: { name: 'c', maxAge: 1 },
					registration: { enabled: true },
					roles: { editor: { label: 'E', permissions: [] } }
				},
				nested
			)
		).not.toThrow();
	});

	it('flags an unknown nested option with its full path, a suggestion and the valid ones in that object', () => {
		expect(() =>
			checkOptions('createX', { secret: 's', cookie: { sameSte: 'lax' } }, nested)
		).toThrow(
			'createX: unknown option "cookie.sameSte". Did you mean "cookie.sameSite"? Valid options in "cookie": name, maxAge, sameSite.'
		);
	});

	it('names a missing required nested option', () => {
		expect(() =>
			checkOptions('createX', { secret: 's', registration: { defaultRoles: [] } }, nested)
		).toThrow(
			'createX: missing required option "registration.enabled" (true to let visitors sign up).'
		);
	});

	it('does not require a nested option when its parent is not given', () => {
		expect(() => checkOptions('createX', { secret: 's' }, nested)).not.toThrow();
	});

	it('explains what a nested option must be when it is not an object', () => {
		expect(() => checkOptions('createX', { secret: 's', cookie: 'lax' }, nested)).toThrow(
			'createX: option "cookie" must be an object like { name, maxAge, sameSite }, got string.'
		);
		expect(() => checkOptions('createX', { secret: 's', cookie: null }, nested)).toThrow(
			/option "cookie" must be an object .*got null\./
		);
		expect(() => checkOptions('createX', { secret: 's', cookie: [] }, nested)).toThrow(
			/got an array\./
		);
	});

	it('checks every value of a map with free keys, with the key in the path', () => {
		expect(() =>
			checkOptions(
				'createX',
				{ secret: 's', roles: { editor: { label: 'E', permisions: [] } } },
				nested
			)
		).toThrow(
			'createX: unknown option "roles.editor.permisions". Did you mean "roles.editor.permissions"?'
		);
		expect(() =>
			checkOptions('createX', { secret: 's', roles: { editor: { label: 'E' } } }, nested)
		).toThrow(
			'createX: missing required option "roles.editor.permissions" (a list of permission keys).'
		);
		expect(() => checkOptions('createX', { secret: 's', roles: { editor: 'x' } }, nested)).toThrow(
			'createX: option "roles.editor" must be an object like { label, permissions }, got string.'
		);
	});
});
