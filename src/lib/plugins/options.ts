/** What a plugin's factory accepts for one option. */
export interface OptionSpec {
	/** Set it for an option the factory cannot work without; the text says what to pass. */
	required?: string;
	/** The options inside an option that is an object, e.g. `cookie: { fields: { name: {}, maxAge: {} } }`. */
	fields?: Record<string, OptionSpec>;
	/** For an option that is a map with free keys (roles by name): what every value must look like. */
	each?: OptionSpec;
}

/**
 * Checks the options object a plugin factory receives, so a mistake gets a message that says how to fix it, even when nobody
 * is checking types (plain JavaScript, `as any`): a missing required option, an option that does not exist (with a
 * "did you mean"), or something that is not an object at all. It looks inside nested option objects too, and reports the
 * full path (`cookie.sameSte`). Call it first thing in your factory:
 *
 *   checkOptions('createNotes', config, {
 *     collections: { required: 'a CollectionFactory, e.g. memoryCollections()' },
 *     paths: { fields: { list: {}, editor: {} } },
 *     pageSize: {}
 *   });
 */
export function checkOptions(
	factory: string,
	options: unknown,
	spec: Record<string, OptionSpec>
): void {
	if (!isObject(options)) {
		const required = Object.entries(spec).filter(([, s]) => s.required);
		const shape = required.length
			? `{ ${required.map(([name]) => name).join(', ')}${Object.keys(spec).length > required.length ? ', …' : ''} }`
			: '{ … }';
		throw new Error(
			`${factory}: expected an options object like ${shape}, got ${describe(options)}.`
		);
	}
	check(factory, options, spec, '');
}

function check(
	factory: string,
	given: Record<string, unknown>,
	spec: Record<string, OptionSpec>,
	prefix: string
): void {
	const valid = Object.keys(spec);
	for (const key of Object.keys(given)) {
		if (key in spec) continue;
		const close = closest(key, valid);
		const where = prefix ? ` in "${prefix.slice(0, -1)}"` : '';
		throw new Error(
			`${factory}: unknown option "${prefix}${key}".${close ? ` Did you mean "${prefix}${close}"?` : ''} Valid options${where}: ${valid.join(', ')}.`
		);
	}
	for (const [name, { required }] of Object.entries(spec)) {
		if (required && given[name] === undefined)
			throw new Error(`${factory}: missing required option "${prefix}${name}" (${required}).`);
	}
	for (const [name, option] of Object.entries(spec)) {
		const value = given[name];
		if (value === undefined || (!option.fields && !option.each)) continue;
		const path = `${prefix}${name}`;
		if (!isObject(value)) {
			const shape = option.fields
				? `{ ${Object.keys(option.fields).join(', ')} }`
				: '{ name: { … } }';
			throw new Error(
				`${factory}: option "${path}" must be an object like ${shape}, got ${describe(value)}.`
			);
		}
		if (option.fields) check(factory, value, option.fields, `${path}.`);
		if (option.each) {
			for (const [key, item] of Object.entries(value)) {
				if (!isObject(item)) {
					const shape = option.each.fields
						? `{ ${Object.keys(option.each.fields).join(', ')} }`
						: '{ … }';
					throw new Error(
						`${factory}: option "${path}.${key}" must be an object like ${shape}, got ${describe(item)}.`
					);
				}
				if (option.each.fields) check(factory, item, option.each.fields, `${path}.${key}.`);
			}
		}
	}
}

const isObject = (value: unknown): value is Record<string, unknown> =>
	value !== null && typeof value === 'object' && !Array.isArray(value);

const describe = (value: unknown) =>
	value === null ? 'null' : Array.isArray(value) ? 'an array' : typeof value;

/** The valid name a mistyped one most likely meant: the start of a valid name (`ttl` for `ttlSeconds`), or a close spelling. */
/** The valid name a mistyped one most likely meant (a unique prefix, or a close spelling), if any. */
export function closest(name: string, valid: string[]): string | undefined {
	const lower = name.toLowerCase();
	if (lower.length >= 2) {
		const longer = valid.filter((candidate) => candidate.toLowerCase().startsWith(lower));
		if (longer.length === 1) return longer[0];
	}
	let best: { name: string; distance: number } | undefined;
	for (const candidate of valid) {
		const distance = editDistance(lower, candidate.toLowerCase());
		if (!best || distance < best.distance) best = { name: candidate, distance };
	}
	return best && best.distance <= Math.max(2, Math.floor(name.length / 3)) ? best.name : undefined;
}

function editDistance(a: string, b: string): number {
	let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
	for (let i = 1; i <= a.length; i++) {
		const row = [i];
		for (let j = 1; j <= b.length; j++) {
			row[j] = Math.min(
				previous[j] + 1,
				row[j - 1] + 1,
				previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
			);
		}
		previous = row;
	}
	return previous[b.length];
}
