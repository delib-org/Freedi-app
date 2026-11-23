import m from 'mithril';
import '@/styles/registration.scss';
import type { ClassSeatClaim } from '@freedi/shared-types';
import { t } from '@/lib/i18n';
import { answerSeatClaim, pendingClaims, seatClaimState } from '@/lib/classroom/seatClaims';

/**
 * "It's me" requests waiting for the teacher (audit S1), under the
 * registration strip of a connected lesson. One row per request: who asks,
 * Approve (the seat moves to the new device) or Decline (nobody moves).
 * Nothing shows while none is waiting.
 */

function row(claim: ClassSeatClaim): m.Vnode {
	const busy = seatClaimState.busy.has(claim.claimId);

	return m('li.seat-claims__row', { key: claim.claimId, 'data-testid': 'seat-claim-row' }, [
		m(
			'p.seat-claims__line',
			{ dir: 'auto' },
			t('console.seat_claims.line', { name: claim.fullName }),
		),
		m('div.seat-claims__actions', [
			m(
				'button.btn.btn--primary.btn--small',
				{
					type: 'button',
					disabled: busy,
					'data-testid': 'seat-claim-approve',
					onclick: () => void answerSeatClaim(claim, true),
				},
				t('console.seat_claims.approve'),
			),
			m(
				'button.btn.btn--secondary.btn--small',
				{
					type: 'button',
					disabled: busy,
					'data-testid': 'seat-claim-deny',
					onclick: () => void answerSeatClaim(claim, false),
				},
				t('console.seat_claims.deny'),
			),
		]),
	]);
}

export const SeatClaimsPanel: m.Component = {
	view() {
		const waiting = pendingClaims(seatClaimState.claims);
		if (waiting.length === 0) return null;

		return m('section.seat-claims', { 'data-testid': 'seat-claims', 'aria-live': 'polite' }, [
			m('p.seat-claims__title', t('console.seat_claims.title')),
			m('p.seat-claims__hint', t('console.seat_claims.hint')),
			m('ul.seat-claims__rows', waiting.map(row)),
			seatClaimState.failed
				? m('p.seat-claims__failed', { role: 'alert' }, t('console.seat_claims.failed'))
				: null,
		]);
	},
};
