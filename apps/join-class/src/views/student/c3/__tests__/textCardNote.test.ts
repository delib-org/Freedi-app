// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import m from 'mithril';
import { TextCard } from '../TextCard';
import { smoke } from '@/views/__tests__/mountSmoke';

/** The card as it was before the estimate line existed: the markup must not move. */
const BEFORE =
	'<article class="text-card text-card--mine" data-key="p1">' +
	'<p class="text-card__eyebrow">הצעה</p>' +
	'<p class="text-card__body" dir="auto">טקסט</p>' +
	'<div class="text-card__faces"><span>faces</span></div>' +
	'</article>';

function card(note?: m.Children, bodyId?: string): string {
	return smoke(() =>
		m(TextCard, {
			eyebrow: 'הצעה',
			text: 'טקסט',
			mine: true,
			dataKey: 'p1',
			footer: m('span', 'faces'),
			note,
			bodyId,
		}),
	);
}

describe('TextCard and the estimate note', () => {
	it('without a note the card is exactly as before: no wrapper, no id, no empty element', () => {
		expect(card()).toBe(BEFORE);
	});

	it('a note sits between the text and the faces', () => {
		const html = card(m('p.note', 'הערכה'), 'proposal-text-p1');

		expect(html).toContain(
			'<p class="text-card__body" dir="auto" id="proposal-text-p1">טקסט</p><p class="note">הערכה</p><div class="text-card__faces">',
		);
	});
});
