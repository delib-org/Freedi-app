import m from 'mithril';
import type { ClassSeatClaim } from '@freedi/shared-types';
import '@/styles/needs/people.scss';
import { classState } from '@/lib/classroom/classState';
import { rosterStudents } from '@/lib/classroom/consoleHelpers';
import { answerSeatClaim, pendingClaims, seatClaimState } from '@/lib/classroom/seatClaims';
import { t } from '@/lib/i18n';
import { onlyMatch } from '@/lib/needs/studentNames';
import type { NamedStudent } from '@/lib/needs/studentNames';

/**
 * Students who ask to go on from a new device, on the teacher's bar: one press approves when
 * one student has the name; otherwise she picks who it is on her private page.
 */

/** A needs game's requests carry no registration seat. */
export function returnClaims(): ClassSeatClaim[] {
	return pendingClaims(seatClaimState.claims).filter((claim) => claim.seatId === '');
}

/** The students a request may be about. */
export function studentsFor(claim: ClassSeatClaim): NamedStudent[] {
	return rosterStudents(classState.roster).filter(({ uid }) => uid !== claim.requesterUid);
}

export const claimLine = (claim: ClassSeatClaim): m.Vnode =>
	m(
		'p.needs-return__line',
		{ dir: 'auto' },
		t('console.seat_claims.line', { name: claim.fullName }),
	);

export function answerButton(claim: ClassSeatClaim, approve: boolean, heldUid?: string): m.Vnode {
	return m(
		'button.needs-button',
		{
			type: 'button',
			class: approve ? 'needs-button--primary' : '',
			disabled: seatClaimState.busy.has(claim.claimId),
			'data-testid': approve ? 'return-approve' : 'return-deny',
			onclick: () => void answerSeatClaim(claim, approve, heldUid),
		},
		t(approve ? 'console.seat_claims.approve' : 'console.seat_claims.deny'),
	);
}

export const failedClaimLine = (): m.Children =>
	seatClaimState.failed
		? m('p.needs-return__failed', { role: 'alert' }, t('console.seat_claims.failed'))
		: null;

function row(mainId: string, claim: ClassSeatClaim): m.Vnode {
	const isKnown = onlyMatch(studentsFor(claim), claim.fullName) !== null;

	return m('li.needs-return__row', { key: claim.claimId, 'data-testid': 'return-row' }, [
		claimLine(claim),
		isKnown
			? answerButton(claim, true)
			: m(
					m.route.Link,
					{
						href: `/t/${mainId}?view=texts`,
						class: 'needs-button needs-button--primary',
						'data-testid': 'return-who',
					},
					t('needs.return.who'),
				),
		answerButton(claim, false),
	]);
}

export const ReturnRows: m.Component<{ mainId: string }> = {
	view({ attrs: { mainId } }) {
		const waiting = returnClaims();
		if (waiting.length === 0) return null;

		return m('section.needs-return', { 'aria-live': 'polite', 'data-testid': 'return-rows' }, [
			m(
				'ul.needs-return__rows',
				waiting.map((claim) => row(mainId, claim)),
			),
			failedClaimLine(),
		]);
	},
};
