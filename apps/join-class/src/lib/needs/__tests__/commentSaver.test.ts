import { describe, expect, it, vi } from 'vitest';
import type { ClassNeedsResponse } from '@freedi/shared-types';
import { createCommentSaver } from '../commentSaver';

const saverOf = (call: () => Promise<ClassNeedsResponse>) =>
	createCommentSaver({ mainId: 'm', call: vi.fn(call), onChange: vi.fn(), onError: vi.fn() });

describe('comment saver', () => {
	it('remembers what the server took', async () => {
		const saver = saverOf(async () => ({ ok: true, seq: 1 }));
		saver.type('k', ' say  when ');
		await saver.send('k');
		expect(saver.drafts.k).toMatchObject({ status: 'idle', sent: 'say when' });
	});

	it('keeps a blocked text with its words, until it is changed', async () => {
		const saver = saverOf(async () => ({ ok: false, reason: 'language', words: ['bad'] }));
		saver.type('k', 'bad');
		await saver.send('k');
		expect(saver.drafts.k).toMatchObject({ status: 'refused', refusal: { words: ['bad'] } });
		saver.type('k', 'good');
		expect(saver.drafts.k).toMatchObject({ status: 'idle', refusal: null });
	});

	it('says nothing of a text that changed while it was checked', async () => {
		const saver = saverOf(async () => ({ ok: false, reason: 'joke' }));
		saver.type('k', 'one');
		const sent = saver.send('k');
		saver.type('k', 'two');
		await sent;
		expect(saver.drafts.k).toMatchObject({ text: 'two', status: 'idle', refusal: null });
	});

	it('tells a network failure from the end of the time', async () => {
		const failing = saverOf(() => Promise.reject(new Error('net')));
		failing.type('k', 'x');
		await failing.send('k');
		expect(failing.drafts.k.status).toBe('failed');
		const late = saverOf(async () => ({ ok: false, reason: 'not-now' }));
		late.type('k', 'x');
		await late.send('k');
		expect(late.drafts.k.status).toBe('late');
	});
});
