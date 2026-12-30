import m from 'mithril';
import { NEEDS_GAME_STATUS } from '@freedi/shared-types';
import type { ClassNeedsGame, ClassSeatClaim } from '@freedi/shared-types';
import '@/styles/needs/people.scss';
import { classState } from '@/lib/classroom/classState';
import { rosterStudents } from '@/lib/classroom/consoleHelpers';
import { t } from '@/lib/i18n';
import { closestFirst, onlyMatch } from '@/lib/needs/studentNames';
import { answerButton, claimLine, failedClaimLine, returnClaims, studentsFor } from './returnRows';
import { StudentNames } from './studentNames';

/**
 * The people on the teacher's private page: who waits to come back (she picks who it is), and
 * every student, to fix a name or join two that are one.
 */

interface PeopleState {
	/** claim and the name it asks for -> the student she picked: a renamed request starts over. */
	picks: Map<string, string>;
}

function request(state: PeopleState, claim: ClassSeatClaim): m.Vnode {
	const students = studentsFor(claim);
	const asked = `${claim.claimId}:${claim.fullName}`;
	const chosen = state.picks.get(asked);
	const held = students.some(({ uid }) => uid === chosen)
		? chosen
		: onlyMatch(students, claim.fullName)?.uid;

	return m('li.needs-return__row', { key: claim.claimId, 'data-testid': 'return-request' }, [
		claimLine(claim),
		m(
			'select.needs-sheet__select',
			{
				'aria-label': t('needs.return.who'),
				'data-testid': 'return-pick',
				value: held ?? '',
				onchange: (event: Event) =>
					state.picks.set(asked, (event.target as HTMLSelectElement).value),
			},
			[
				m('option', { value: '' }, t('needs.return.who')),
				closestFirst(students, claim.fullName).map(({ uid, name }) =>
					m('option', { value: uid }, name),
				),
			],
		),
		held ? answerButton(claim, true, held) : null,
		answerButton(claim, false),
	]);
}

export const TextsPeople: m.Component<{ game: ClassNeedsGame }, PeopleState> = {
	oninit({ state }) {
		state.picks = new Map();
	},
	view({ attrs: { game }, state }) {
		const waiting = returnClaims();
		const hasStudents = classState.rosterLoaded && rosterStudents(classState.roster).length > 0;
		if (waiting.length === 0 && !hasStudents) return null;

		return m('section.needs-texts__need', { 'data-testid': 'texts-people' }, [
			waiting.length > 0
				? m(
						'ul.needs-return__rows',
						waiting.map((claim) => request(state, claim)),
					)
				: null,
			failedClaimLine(),
			m(StudentNames, {
				mainId: game.mainId,
				readOnly: game.status === NEEDS_GAME_STATUS.ended,
			}),
		]);
	},
};
