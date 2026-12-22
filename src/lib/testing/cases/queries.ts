import { expect, it } from 'vitest';
import { datetime, defineSchema, json, SchemaError, text } from '../../collections/core/index.js';
import type { Open } from '../shared/items.js';

/** Finding, comparing, ordering and counting. */
export function queryCases(open: Open): void {
	it('finds by equality on strings, numbers, booleans and null/missing fields', async () => {
		const c = await open();
		await c.put({ id: '1', owner: 'u1', n: 1, done: true });
		await c.put({ id: '2', owner: 'u2', n: 2, done: false });
		await c.put({ id: '3', n: 1 });
		expect((await c.find({ where: { owner: 'u1' } })).map((i) => i.id)).toEqual(['1']);
		expect((await c.find({ where: { n: 1 } })).map((i) => i.id).sort()).toEqual(['1', '3']);
		expect((await c.find({ where: { done: true } })).map((i) => i.id)).toEqual(['1']);
		expect((await c.find({ where: { done: false } })).map((i) => i.id)).toEqual(['2']);
		expect((await c.find({ where: { owner: null } })).map((i) => i.id)).toEqual(['3']);
		expect(await c.find({ where: { owner: 'u1', n: 2 } })).toEqual([]);
	});

	it('finds by dotted paths into nested objects', async () => {
		const c = await open();
		await c.put({ id: '1', meta: { a: 1, deep: { b: 'z' } } });
		await c.put({ id: '2', meta: { a: 2 } });
		expect((await c.find({ where: { 'meta.deep.b': 'z' } })).map((i) => i.id)).toEqual(['1']);
		expect((await c.find({ where: { 'meta.a': 2 } })).map((i) => i.id)).toEqual(['2']);
	});

	it('finds by range and by list: lt, lte, gt, gte and in, alone or together', async () => {
		const c = await open();
		for (const [id, n, title] of [
			['1', 1, 'apple'],
			['2', 2, 'banana'],
			['3', 3, 'cherry'],
			['4', 4, 'date']
		] as const)
			await c.put({ id, n, title, done: n > 2 });
		await c.put({ id: '5' }); // no values at all: it never matches a comparison
		const ids = async (where: Record<string, never>) =>
			(await c.find({ where, orderBy: { field: 'id' } })).map((i) => i.id);
		expect(await ids({ n: { gt: 1 } } as never)).toEqual(['2', '3', '4']);
		expect(await ids({ n: { gte: 2, lt: 4 } } as never)).toEqual(['2', '3']);
		expect(await ids({ n: { lte: 2 } } as never)).toEqual(['1', '2']);
		expect(await ids({ n: { gt: 4 } } as never)).toEqual([]);
		expect(await ids({ title: { gte: 'banana', lt: 'date' } } as never)).toEqual(['2', '3']);
		expect(await ids({ n: { in: [1, 4, 99] } } as never)).toEqual(['1', '4']);
		expect(await ids({ title: { in: ['apple', 'zzz'] } } as never)).toEqual(['1']);
		expect(await ids({ n: { in: [] } } as never)).toEqual([]);
		expect(await ids({ done: { in: [true] } } as never)).toEqual(['3', '4']);
		expect(await ids({ n: { gt: 1 }, done: false } as never)).toEqual(['2']);
		expect(await ids({ id: { gte: '3' } } as never)).toEqual(['3', '4', '5']);
		expect(await c.count({ n: { lte: 3 } } as never)).toBe(3);
		expect(
			(
				await c.find({
					where: { n: { gt: 1 } },
					orderBy: { field: 'n', direction: 'desc' },
					limit: 2
				})
			).map((i) => i.id)
		).toEqual(['4', '3']);
	});

	it('compares text by its characters, which is why ISO strings sort', async () => {
		const c = await open();
		await c.put({ id: '1', title: '2026-12-01T10:00:00.000Z' });
		await c.put({ id: '2', title: '2026-12-05T10:00:00.000Z' });
		await c.put({ id: '3', title: '2026-12-10T10:00:00.000Z' });
		expect(
			(
				await c.find({
					where: { title: { lte: '2026-12-05T10:00:00.000Z' } },
					orderBy: { field: 'id' }
				})
			).map((i) => i.id)
		).toEqual(['1', '2']);
	});

	it('keeps a datetime a real Date, to the millisecond, and finds, compares and lists by it', async () => {
		const c = await open({
			schema: defineSchema({ id: text(), at: datetime({ optional: true }) })
		});
		const day = (n: number) => new Date(Date.UTC(2026, 11, n, 10, 0, 0, 123));
		const input = day(1);
		await c.put({ id: '1', at: input });
		await c.put({ id: '2', at: day(5) });
		await c.put({ id: '3', at: day(10) });
		await c.put({ id: '4' });
		const stored = (await c.get('1'))!.at as Date;
		expect(stored).toBeInstanceOf(Date);
		expect(stored.getTime()).toBe(day(1).getTime());
		input.setFullYear(2000); // changing what we passed in must not change what is stored
		expect(((await c.get('1'))!.at as Date).getTime()).toBe(day(1).getTime());
		const ids = async (where: Record<string, never>) =>
			(await c.find({ where, orderBy: { field: 'id' } })).map((i) => i.id);
		expect(await ids({ at: day(5) } as never)).toEqual(['2']);
		expect(await ids({ at: null } as never)).toEqual(['4']);
		expect(await ids({ at: { lte: day(5) } } as never)).toEqual(['1', '2']);
		expect(await ids({ at: { gt: day(1), lt: day(10) } } as never)).toEqual(['2']);
		expect(await ids({ at: { in: [day(1), day(10)] } } as never)).toEqual(['1', '3']);
		expect(
			(
				await c.find({
					where: { at: { gte: day(1) } },
					orderBy: { field: 'at', direction: 'desc' }
				})
			).map((i) => i.id)
		).toEqual(['3', '2', '1']);
	});

	it('refuses a date where it does not belong, and anything but a Date for a datetime', async () => {
		const c = await open({
			schema: defineSchema({
				id: text(),
				at: datetime({ optional: true }),
				title: text({ optional: true }),
				meta: json<{ a: number }>({ optional: true })
			})
		});
		const bad = (where: unknown) => c.find({ where } as never);
		await expect(bad({ at: '2026-12-01T10:00:00.000Z' })).rejects.toThrow(
			/"at" is datetime, so it is compared with a Date/
		);
		await expect(bad({ at: { gt: '2026-12-01T10:00:00.000Z' } })).rejects.toThrow(
			/"at" is datetime, so "gt" needs a Date/
		);
		await expect(bad({ at: { gt: 5 } })).rejects.toThrow(/needs a Date/);
		await expect(bad({ at: { in: ['x'] } })).rejects.toThrow(/"in" on "at" needs a list of dates/);
		await expect(bad({ at: new Date('nope') })).rejects.toThrow(/invalid date/);
		await expect(bad({ title: new Date() })).rejects.toThrow(/"title" is not a datetime field/);
		await expect(bad({ title: { gt: new Date() } })).rejects.toThrow(
			/"title" is text, so "gt" needs a string/
		);
		await expect(bad({ 'meta.a': { gt: new Date() } })).rejects.toThrow(
			/needs a string or a number/
		);
	});

	it("compares inside json fields only against values of the operand's own type", async () => {
		const c = await open();
		await c.put({ id: '1', meta: { a: 1 } });
		await c.put({ id: '2', meta: { a: 10 } });
		await c.put({ id: '3', meta: { a: 'text' as never } });
		await c.put({ id: '4', meta: { a: null as never } });
		const ids = async (where: Record<string, never>) =>
			(await c.find({ where, orderBy: { field: 'id' } })).map((i) => i.id);
		expect(await ids({ 'meta.a': { gt: 5 } } as never)).toEqual(['2']);
		expect(await ids({ 'meta.a': { gt: 'a' } } as never)).toEqual(['3']);
		expect(await ids({ 'meta.a': { in: [1, 'text'] } } as never)).toEqual(['1', '3']);
	});

	it('refuses malformed comparisons the same way everywhere', async () => {
		const c = await open();
		const bad = (where: unknown) => c.find({ where } as never);
		await expect(bad({ n: { gtt: 1 } })).rejects.toThrow(/unknown comparison "gtt" on "n"/);
		await expect(bad({ n: {} })).rejects.toThrow(/needs at least one of/);
		await expect(bad({ n: { gt: 'x' } })).rejects.toThrow(/"n" is real, so "gt" needs a number/);
		await expect(bad({ title: { gt: 5 } })).rejects.toThrow(
			/"title" is text, so "gt" needs a string/
		);
		await expect(bad({ done: { gt: 0 } })).rejects.toThrow(/"done" is boolean, which has no order/);
		await expect(bad({ n: { gt: null } })).rejects.toThrow(
			/"n" is real, so "gt" needs a number, got null/
		);
		await expect(bad({ n: { gt: Number.NaN } })).rejects.toThrow(
			/"n" is real, so "gt" needs a number/
		);
		await expect(bad({ n: { in: 5 } })).rejects.toThrow(/"in" on "n" needs a list/);
		await expect(bad({ n: [1] })).rejects.toThrow(/must be a value or a comparison/);
		await expect(bad({ nope: { gt: 1 } })).rejects.toBeInstanceOf(SchemaError);
		await expect(c.count({ n: { gtt: 1 } } as never)).rejects.toBeInstanceOf(SchemaError);
	});

	it('filters by id', async () => {
		const c = await open();
		await c.put({ id: '1' });
		await c.put({ id: '2' });
		expect((await c.find({ where: { id: '2' } })).map((i) => i.id)).toEqual(['2']);
	});

	it('orders ascending and descending, and limits', async () => {
		const c = await open();
		for (const [id, n] of [
			['a', 3],
			['b', 1],
			['c', 2]
		] as const)
			await c.put({ id, n });
		expect((await c.find({ orderBy: { field: 'n' } })).map((i) => i.id)).toEqual(['b', 'c', 'a']);
		expect((await c.find({ orderBy: { field: 'n', direction: 'desc' } })).map((i) => i.id)).toEqual(
			['a', 'c', 'b']
		);
		expect((await c.find({ orderBy: { field: 'n' }, limit: 2 })).map((i) => i.id)).toEqual([
			'b',
			'c'
		]);
	});

	it('counts, with and without a filter', async () => {
		const c = await open();
		await c.put({ id: '1', owner: 'u' });
		await c.put({ id: '2', owner: 'u' });
		await c.put({ id: '3', owner: 'v' });
		expect(await c.count()).toBe(3);
		expect(await c.count({ owner: 'u' })).toBe(2);
	});

	it('refuses field paths that could be an injection', async () => {
		const c = await open();
		await expect(c.find({ where: { "x') OR 1=1 --": 'a' } })).rejects.toThrow(/Invalid field/);
		await expect(c.find({ orderBy: { field: 'a; DROP' } })).rejects.toThrow(/Invalid field/);
	});
}
