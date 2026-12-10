import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
	DRAFT_KEY_PREFIX,
	clearDraft,
	clearForeignDrafts,
	draftKey,
	readDraft,
	writeDraft,
} from '../c3Draft';

function stubStorage(): void {
	const store = new Map<string, string>();
	vi.stubGlobal('localStorage', {
		get length() {
			return store.size;
		},
		key: (i: number) => Array.from(store.keys())[i] ?? null,
		getItem: (k: string) => store.get(k) ?? null,
		setItem: (k: string, v: string) => void store.set(k, v),
		removeItem: (k: string) => void store.delete(k),
		clear: () => store.clear(),
	});
}

describe('c3Draft', () => {
	beforeEach(() => {
		stubStorage();
	});

	it('keeps a draft per uid so a shared phone does not show the last student the words', () => {
		writeDraft('anna', 'q1', 'proposal', 'anna words');

		expect(readDraft('anna', 'q1', 'proposal')).toBe('anna words');
		expect(readDraft('ben', 'q1', 'proposal')).toBe('');
	});

	it('clears a draft', () => {
		writeDraft('anna', 'q1', 'proposal', 'x');
		clearDraft('anna', 'q1', 'proposal');

		expect(readDraft('anna', 'q1', 'proposal')).toBe('');
	});

	it('writes nothing without a uid', () => {
		writeDraft('', 'q1', 'proposal', 'x');

		expect(localStorage.length).toBe(0);
	});

	it('removes drafts of other uids and of the old key without a uid, and keeps its own', () => {
		writeDraft('anna', 'q1', 'proposal', 'anna');
		writeDraft('ben', 'q1', 'proposal', 'ben');
		localStorage.setItem(`${DRAFT_KEY_PREFIX}q1_proposal`, 'legacy');
		localStorage.setItem('other_key', 'keep');
		clearForeignDrafts('anna');

		expect(localStorage.getItem(draftKey('anna', 'q1', 'proposal'))).toBe('anna');
		expect(localStorage.getItem(draftKey('ben', 'q1', 'proposal'))).toBeNull();
		expect(localStorage.getItem(`${DRAFT_KEY_PREFIX}q1_proposal`)).toBeNull();
		expect(localStorage.getItem('other_key')).toBe('keep');
	});
});
