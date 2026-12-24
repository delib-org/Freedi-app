import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/firebase', () => ({}));

import { t } from '@/lib/i18n';
import { renderSides } from '../PlanSides';

/** Trello 8ehPaI4M: the sides are "Side A" / "Side B" with one field each, no character names. */
describe('renderSides', () => {
	const markup = JSON.stringify(renderSides());

	it('has no character-name field for either side', () => {
		expect(markup).not.toContain('plan.details.side_a');
		expect(markup).not.toContain('plan.details.side_b');
	});

	it('keeps one claim field per side, under a Side A / Side B legend', () => {
		expect(markup.match(/"tag":"textarea"/g)).toHaveLength(2);
		expect(markup).toContain(t('plan.details.claim_a'));
		expect(markup).toContain(t('plan.details.claim_b'));
		expect(markup).toContain(t('console.side_a'));
		expect(markup).toContain(t('console.side_b'));
	});

	it('gives each side an example in its empty field and says what empty means', () => {
		expect(markup).toContain(t('plan.details.claim_a.placeholder'));
		expect(markup).toContain(t('plan.details.claim_b.placeholder'));
		expect(markup).toContain(t('plan.sides.empty_note'));
	});

	it('explains that this step builds mixed tables', () => {
		expect(markup).toContain(t('plan.sides.help'));
	});

	it('asks for the side question first, in the open, before the two sides', () => {
		const question = markup.indexOf(t('plan.details.side_question'));
		expect(question).toBeGreaterThan(-1);
		expect(question).toBeLessThan(markup.indexOf(t('plan.details.claim_a')));
		expect(markup).toContain(t('plan.details.side_question_help'));
	});
});
