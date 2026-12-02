import {
	EMPTY_STAKEHOLDERS_DRAFT,
	setOverride,
	stakeholderCountToStore,
	toggleChoice,
} from '../stakeholdersDraft';

describe('stakeholdersDraft', () => {
	describe('toggleChoice', () => {
		it('starts with no choice, picks one, and clears it on a second tap', () => {
			expect(EMPTY_STAKEHOLDERS_DRAFT.choice).toBeNull();
			const known = toggleChoice(EMPTY_STAKEHOLDERS_DRAFT, 'known');
			expect(known.choice).toBe('known');
			expect(toggleChoice(known, 'known').choice).toBeNull();
			expect(toggleChoice(known, 'open').choice).toBe('open');
		});
	});

	describe('setOverride', () => {
		it('prefills the field with the inherited value', () => {
			expect(setOverride(EMPTY_STAKEHOLDERS_DRAFT, true, 12)).toEqual({
				choice: null,
				isOverride: true,
				countText: '12',
			});
		});

		it('keeps a number the person already typed', () => {
			const typed = { ...EMPTY_STAKEHOLDERS_DRAFT, countText: '5' };
			expect(setOverride(typed, true, 12).countText).toBe('5');
		});

		it('going back to inherit keeps the text but stores nothing', () => {
			const back = setOverride({ choice: null, isOverride: true, countText: '8' }, false, 12);
			expect(back.isOverride).toBe(false);
			expect(stakeholderCountToStore(back, 12)).toBeUndefined();
		});
	});

	describe('stakeholderCountToStore', () => {
		it('stores nothing when the block is untouched', () => {
			expect(stakeholderCountToStore(EMPTY_STAKEHOLDERS_DRAFT, undefined)).toBeUndefined();
			expect(stakeholderCountToStore(EMPTY_STAKEHOLDERS_DRAFT, 12)).toBeUndefined();
		});

		it('stores the typed number for "A known number"', () => {
			const draft = { choice: 'known' as const, isOverride: false, countText: '5' };
			expect(stakeholderCountToStore(draft, undefined)).toBe(5);
		});

		it('stores nothing for "A known number" with an empty or invalid field', () => {
			const empty = { choice: 'known' as const, isOverride: false, countText: '' };
			expect(stakeholderCountToStore(empty, undefined)).toBeUndefined();
			expect(stakeholderCountToStore({ ...empty, countText: '0' }, undefined)).toBeUndefined();
		});

		it('stores nothing for the open public, even with a number left in the field', () => {
			const draft = { choice: 'open' as const, isOverride: false, countText: '5' };
			expect(stakeholderCountToStore(draft, undefined)).toBeUndefined();
		});

		it('under an inherited number, only an override is stored', () => {
			const typedEarlier = { choice: 'known' as const, isOverride: false, countText: '5' };
			expect(stakeholderCountToStore(typedEarlier, 12)).toBeUndefined();
			expect(stakeholderCountToStore({ ...typedEarlier, isOverride: true }, 12)).toBe(5);
		});
	});
});
