import { describe, expect, it } from 'vitest';
import {
	TABLE_ASSIGNMENT_EXPLANATION_CONTENT_MAX_LENGTH,
	TABLE_ASSIGNMENT_TITLE_MAX_LENGTH,
} from '@freedi/shared-types';
import type { TableAssignment, TableAssignmentExplanationPage } from '@freedi/shared-types';
import {
	canReadExplanation,
	emptyExplanationDraft,
	explanationDraftFrom,
	explanationFromDraft,
	explanationPatch,
	explanationProblem,
	hasSeenExplanation,
	markExplanationSeen,
	showsExplanationFirst,
} from '@/logic/explanation';
import { fixDetailsDraft, fixDetailsProblem, fixDetailsRequest } from '@/logic/fixDetails';
import { readSetupBackup, writeSetupBackup } from '@/logic/setupBackup';
import { emptySetupDraft, settingsProblem, settingsRequest } from '@/logic/setupDraft';
import { makeSession } from '@/__tests__/fixtures';

const PAGE: TableAssignmentExplanationPage = {
	title: 'Before you begin',
	content: '**Read** this',
	heroImageUrl: 'https://example.com/hero.png',
};

function withPage(patch: Partial<TableAssignment> = {}): TableAssignment {
	const base = makeSession(patch);

	return { ...base, settings: { ...base.settings, explanationPage: PAGE } };
}

function memoryStore(): Pick<Storage, 'getItem' | 'setItem'> & { data: Map<string, string> } {
	const data = new Map<string, string>();

	return {
		data,
		getItem: (key) => data.get(key) ?? null,
		setItem: (key, value) => void data.set(key, value),
	};
}

describe('the explanation draft', () => {
	it('round-trips a stored page and is null for none', () => {
		expect(explanationDraftFrom(undefined)).toBeNull();
		expect(explanationFromDraft(explanationDraftFrom(PAGE))).toEqual(PAGE);
		expect(explanationFromDraft(null)).toBeNull();
	});

	it('leaves the hero out when there is none and trims the title', () => {
		expect(explanationFromDraft({ title: ' T ', content: 'x', heroImageUrl: '' })).toEqual({
			title: 'T',
			content: 'x',
		});
	});

	it('needs a title, and caps the title and the text', () => {
		expect(explanationProblem(null)).toBeNull();
		expect(explanationProblem(emptyExplanationDraft())).toBe('title');
		expect(
			explanationProblem({
				...emptyExplanationDraft(),
				title: 'x'.repeat(TABLE_ASSIGNMENT_TITLE_MAX_LENGTH + 1),
			}),
		).toBe('title');
		expect(
			explanationProblem({
				...emptyExplanationDraft(),
				title: 'T',
				content: 'x'.repeat(TABLE_ASSIGNMENT_EXPLANATION_CONTENT_MAX_LENGTH + 1),
			}),
		).toBe('length');
		expect(explanationProblem({ ...emptyExplanationDraft(), title: 'T' })).toBeNull();
	});
});

describe('Setup saves the page', () => {
	it('sends the page, and null (remove) when there is none', () => {
		const draft = { ...emptySetupDraft(), explanation: explanationDraftFrom(PAGE) };

		expect(settingsRequest('S1', draft)?.explanationPage).toEqual(PAGE);
		expect(settingsRequest('S1', emptySetupDraft())?.explanationPage).toBeNull();
	});

	it('blocks saving while the page has no title', () => {
		const draft = { ...emptySetupDraft(), explanation: emptyExplanationDraft() };

		expect(settingsProblem(draft)).toBe('explanation');
		expect(settingsRequest('S1', draft)).toBeNull();
	});

	it('reads a saved copy from before the page existed as having none', () => {
		const store = new Map<string, string>();
		const oldDraft: Record<string, unknown> = { ...emptySetupDraft() };

		delete oldDraft.explanation;

		store.set(
			'freedi_tables_setup_S1',
			JSON.stringify({ uid: 'u', serverUpdate: null, draft: oldDraft }),
		);
		const restored = readSetupBackup(
			{
				getItem: (k) => store.get(k) ?? null,
				setItem: () => undefined,
				removeItem: () => undefined,
			},
			{ uid: 'u', sessionId: 'S1' },
			null,
		);

		expect(restored?.explanation).toBeNull();
	});

	it('keeps the page in a saved copy', () => {
		const store = new Map<string, string>();
		const io = {
			getItem: (k: string) => store.get(k) ?? null,
			setItem: (k: string, v: string) => void store.set(k, v),
			removeItem: (k: string) => void store.delete(k),
		};
		const draft = { ...emptySetupDraft(), explanation: explanationDraftFrom(PAGE) };

		writeSetupBackup(io, { uid: 'u', sessionId: 'S1' }, draft, null);

		expect(readSetupBackup(io, { uid: 'u', sessionId: 'S1' }, null)?.explanation).toEqual(
			explanationDraftFrom(PAGE),
		);
	});
});

describe('Fix details and the page', () => {
	it('sends nothing for the page when it is unchanged', () => {
		const session = withPage({ status: 'registrationOpen' });
		const request = fixDetailsRequest(session, fixDetailsDraft(session, []));

		expect(request).not.toBeNull();
		expect(request).not.toHaveProperty('explanationPage');
	});

	it('sends the new page, and null when the host removed it', () => {
		const session = withPage({ status: 'registrationClosed' });
		const draft = fixDetailsDraft(session, []);

		draft.setup.explanation = { title: 'New', content: PAGE.content, heroImageUrl: '' };
		expect(fixDetailsRequest(session, draft)?.explanationPage).toEqual({
			title: 'New',
			content: PAGE.content,
		});
		draft.setup.explanation = null;
		expect(fixDetailsRequest(session, draft)?.explanationPage).toBeNull();
	});

	it('adds a page to a session that had none, and blocks an untitled one', () => {
		const session = makeSession({ status: 'registrationOpen' });
		const draft = fixDetailsDraft(session, []);

		draft.setup.explanation = emptyExplanationDraft();
		expect(fixDetailsProblem(session, draft)).toBe('explanation');
		draft.setup.explanation = { title: 'T', content: '', heroImageUrl: '' };
		expect(explanationPatch(session, draft.setup.explanation)).toEqual({
			explanationPage: { title: 'T', content: '' },
		});
	});
});

describe('guests and the page', () => {
	it('shows it first only to someone about to give their name who has not continued', () => {
		const session = withPage();

		expect(showsExplanationFirst({ session, stage: 'name', seen: false })).toBe(true);
	});

	it('skips it when the host set none', () => {
		expect(showsExplanationFirst({ session: makeSession(), stage: 'name', seen: false })).toBe(
			false,
		);
	});

	it('skips it for a registered guest, whatever screen they are on', () => {
		const session = withPage();

		for (const stage of ['waiting', 'waitingClosed', 'myTable', 'waitingForSeat'] as const) {
			expect(showsExplanationFirst({ session, stage, seen: false })).toBe(false);
		}
	});

	it('skips it after Continue was pressed in this browser', () => {
		const store = memoryStore();
		const session = withPage();

		expect(hasSeenExplanation('S1', store)).toBe(false);
		markExplanationSeen('S1', store);
		expect(hasSeenExplanation('S1', store)).toBe(true);
		expect(hasSeenExplanation('S2', store)).toBe(false);
		expect(
			showsExplanationFirst({ session, stage: 'name', seen: hasSeenExplanation('S1', store) }),
		).toBe(false);
	});

	it('survives a store that throws', () => {
		const broken = {
			getItem: () => {
				throw new Error('blocked');
			},
			setItem: () => {
				throw new Error('blocked');
			},
		};

		expect(hasSeenExplanation('S1', broken)).toBe(false);
		expect(() => markExplanationSeen('S1', broken)).not.toThrow();
	});

	it('lets the registered reopen it from registration open on, never in a draft or at the end', () => {
		expect(canReadExplanation(withPage({ status: 'draft' }), true)).toBe(false);
		expect(canReadExplanation(withPage({ status: 'ended' }), true)).toBe(false);
		expect(canReadExplanation(withPage({ status: 'registrationOpen' }), false)).toBe(true);
		expect(canReadExplanation(withPage({ status: 'registrationClosed' }), true)).toBe(true);
		expect(canReadExplanation(withPage({ status: 'registrationClosed' }), false)).toBe(false);
		expect(canReadExplanation(makeSession({ status: 'registrationOpen' }), true)).toBe(false);
	});
});
