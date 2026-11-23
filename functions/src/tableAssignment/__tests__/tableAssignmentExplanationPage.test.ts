import { TABLE_ASSIGNMENT_EXPLANATION_CONTENT_MAX_LENGTH } from '@freedi/shared-types';
import type { TableAssignmentExplanationPage } from '@freedi/shared-types';
import { FakeFirestore } from '../../classroom/__tests__/fakeFirestore';
import { fixDetails } from '../fn_tablesFixDetails';
import { saveSettings } from '../fn_tablesSaveSettings';
import { normalizeExplanationPage, parseSettings } from '../validation';
import { HOST, NOW, SID, expectRefusal, seedSession, seedTopics } from './tablesTestKit';

const SESSION = `tableAssignments/${SID}`;
const PAGE: TableAssignmentExplanationPage = {
	title: 'Before you begin',
	content: 'Read **this** first.\n\n![map](https://example.com/map.png)',
	heroImageUrl: 'https://example.com/hero.png',
};

function settingsOf(fake: FakeFirestore): Record<string, unknown> {
	return (fake.read(SESSION) as { settings: Record<string, unknown> }).settings;
}

function seeded(status: 'draft' | 'registrationOpen' | 'ended' = 'draft'): FakeFirestore {
	const fake = new FakeFirestore();
	seedSession(fake, { status }, { explanationPage: undefined });
	seedTopics(fake, ['a', 'b']);

	return fake;
}

describe('normalizeExplanationPage', () => {
	it('cleans the title and drops an empty hero picture, keeping the text as typed', () => {
		expect(
			normalizeExplanationPage({ title: ' Hello‮\n', content: 'a\n\nb', heroImageUrl: '' }),
		).toEqual({ title: 'Hello', content: 'a\n\nb' });
		expect(normalizeExplanationPage(null)).toBeUndefined();
	});
});

describe('parseSettings with an explanation page', () => {
	it('keeps a valid page and refuses a bad one', () => {
		expect(parseSettings({ explanationPage: PAGE }).explanationPage).toEqual(PAGE);
		expect(parseSettings({}).explanationPage).toBeUndefined();
		expect(() => parseSettings({ explanationPage: { title: '', content: 'x' } })).toThrow();
		expect(() =>
			parseSettings({
				explanationPage: {
					title: 'T',
					content: 'x'.repeat(TABLE_ASSIGNMENT_EXPLANATION_CONTENT_MAX_LENGTH + 1),
				},
			}),
		).toThrow();
		expect(() =>
			parseSettings({
				explanationPage: { title: 'T', content: 'x', heroImageUrl: 'javascript:alert(1)' },
			}),
		).toThrow();
	});
});

describe('tablesSaveSettings: explanation page', () => {
	it('sets, keeps when unspoken of, and clears with null', async () => {
		const fake = seeded();
		const saved = await saveSettings(fake.asFirestore(), HOST, {
			sessionId: SID,
			explanationPage: PAGE,
		});

		expect(saved.settings.explanationPage).toEqual(PAGE);
		expect(settingsOf(fake).explanationPage).toEqual(PAGE);

		const kept = await saveSettings(fake.asFirestore(), HOST, { sessionId: SID, tableSize: 5 });

		expect(kept.settings.explanationPage).toEqual(PAGE);

		const cleared = await saveSettings(fake.asFirestore(), HOST, {
			sessionId: SID,
			explanationPage: null,
		});

		expect(cleared.settings.explanationPage).toBeUndefined();
		expect(settingsOf(fake).explanationPage).toBeUndefined();
	});

	it('refuses a page with no title without changing the session', async () => {
		const fake = seeded();
		await saveSettings(fake.asFirestore(), HOST, { sessionId: SID, explanationPage: PAGE });

		await expectRefusal(
			saveSettings(fake.asFirestore(), HOST, {
				sessionId: SID,
				explanationPage: { title: '  ', content: 'x' },
			}),
			'invalid-argument',
		);
		expect(settingsOf(fake).explanationPage).toEqual(PAGE);
	});

	it('refuses a stranger', async () => {
		const fake = seeded();

		await expectRefusal(
			saveSettings(fake.asFirestore(), 'someone-else', { sessionId: SID, explanationPage: PAGE }),
			'permission-denied',
		);
	});
});

describe('tablesFixDetails: explanation page', () => {
	it('fixes the page after registration opened, and clears it with null', async () => {
		const fake = seeded('registrationOpen');
		await fixDetails(fake.asFirestore(), HOST, { sessionId: SID, explanationPage: PAGE }, NOW + 1);

		expect(settingsOf(fake).explanationPage).toEqual(PAGE);

		await fixDetails(fake.asFirestore(), HOST, { sessionId: SID, explanationPage: null }, NOW + 2);

		expect(settingsOf(fake).explanationPage).toBeUndefined();
	});
});
