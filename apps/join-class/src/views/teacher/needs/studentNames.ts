import m from 'mithril';
import { NEEDS_REFUSAL, STUDENT_NAME_MAX_LENGTH } from '@freedi/shared-types';
import type { ClassNeedsTeacherRequest } from '@freedi/shared-types';
import '@/styles/needs/people.scss';
import { classState } from '@/lib/classroom/classState';
import { rosterStudents } from '@/lib/classroom/consoleHelpers';
import { BUSY_TRIES, isStillWorking } from '@/lib/classroom/seatClaims';
import { t } from '@/lib/i18n';
import { classNeedsTeacher } from '@/lib/needs/api';
import { closestFirst, whoStays } from '@/lib/needs/studentNames';
import type { NamedStudent } from '@/lib/needs/studentNames';
import { captureException } from '@/lib/sentry';
import { Sheet, sheetClose, sheetTitle } from './Sheet';

/**
 * The names of who is in, sorted. A press on one opens a card for the teacher: fix the name,
 * or say that two names are one student. Names are students' own words: text only.
 */

const TITLE_ID = 'student-name-title';

interface NamesState {
	/** The student whose card is open. */
	uid: string | null;
	draft: string;
	/** "Same student as": who was picked, until she confirms. */
	sameAs: string;
	busy: boolean;
	/** i18n key of why the last press did not happen. */
	error: string | null;
}

export interface StudentNamesAttrs {
	mainId: string;
	/** The game ended: the names are read only. */
	readOnly?: boolean;
}

const open = (state: NamesState, { uid, name }: NamedStudent): void => {
	Object.assign(state, { uid, draft: name, sameAs: '', error: null });
};

/** While the server mixes or deals, a join waits and is asked again. */
async function send(req: ClassNeedsTeacherRequest): Promise<string | null> {
	for (let tries = 1; ; tries++) {
		const answer = await classNeedsTeacher(req);
		if (answer.ok) return null;
		if (answer.reason !== NEEDS_REFUSAL.notNow || tries >= BUSY_TRIES) return answer.reason;
		await isStillWorking();
	}
}

async function press(state: NamesState, req: ClassNeedsTeacherRequest): Promise<void> {
	if (state.busy) return;
	state.busy = true;
	state.error = null;
	const uid = state.uid;
	try {
		const reason = await send(req);
		if (reason === null) {
			// She may have opened another card meanwhile: that one stays.
			if (state.uid === uid) state.uid = null;
		} else {
			state.error =
				reason === NEEDS_REFUSAL.nameTaken ? 'opening.name_in_use' : 'console.seat_claims.failed';
		}
	} catch (error) {
		state.error = 'console.seat_claims.failed';
		captureException(error, { operation: `needs.${req.action}` });
	}
	state.busy = false;
	m.redraw();
}

function renameForm(state: NamesState, mainId: string, uid: string): m.Vnode {
	return m(
		'form.needs-name-form',
		{
			onsubmit: (event: Event) => {
				event.preventDefault();
				if (!state.draft.trim()) return;
				void press(state, { action: 'renameStudent', mainId, uid, name: state.draft });
			},
		},
		[
			m('input.needs-name-form__input', {
				type: 'text',
				autocomplete: 'off',
				dir: 'auto',
				maxlength: STUDENT_NAME_MAX_LENGTH,
				value: state.draft,
				'aria-label': t('needs.name.fix'),
				oninput: (event: Event) => {
					state.draft = (event.target as HTMLInputElement).value;
					state.error = null;
				},
			}),
			m(
				'button.needs-button',
				{
					type: 'submit',
					'data-testid': 'name-fix',
					disabled: state.busy || !state.draft.trim(),
				},
				t('needs.name.fix'),
			),
		],
	);
}

/**
 * Two names, one student. Whoever came in first keeps the name and the work (the server
 * decides), and the second press names them. It cannot be undone, so it takes that press.
 */
function sameAs(
	state: NamesState,
	mainId: string,
	student: NamedStudent,
	others: readonly NamedStudent[],
): m.Children {
	const { uid, name } = student;
	if (others.length === 0) return null;
	const picked = others.find((other) => other.uid === state.sameAs);
	// The phone's own word for when it came in: enough to show, the server keeps its own time.
	const dated = (one: NamedStudent): NamedStudent => ({
		...one,
		joinedAt: classState.roster.find(({ userId }) => userId === one.uid)?.createdAt,
	});
	const stays = picked && whoStays(dated(student), dated(picked));

	return [
		m(
			'select.needs-sheet__select',
			{
				'aria-label': t('needs.return.same_as'),
				'data-testid': 'name-same-as',
				value: state.sameAs,
				onchange: (event: Event) => {
					state.sameAs = (event.target as HTMLSelectElement).value;
				},
			},
			[
				m('option', { value: '' }, t('needs.return.same_as')),
				closestFirst(others, name).map((other) => m('option', { value: other.uid }, other.name)),
			],
		),
		picked
			? m(
					'button.needs-button',
					{
						type: 'button',
						'data-testid': 'name-join',
						disabled: state.busy,
						onclick: () =>
							void press(state, {
								action: 'joinIdentities',
								mainId,
								fromUid: uid,
								heldUid: picked.uid,
							}),
					},
					stays ? `${t('needs.return.same_as')} ${stays.name}` : t('needs.return.same_as'),
				)
			: null,
	];
}

function card(state: NamesState, mainId: string, students: readonly NamedStudent[]): m.Children {
	const student = students.find(({ uid }) => uid === state.uid);
	if (!student) return null;
	const others = students.filter(({ uid }) => uid !== student.uid);

	return [
		sheetTitle(TITLE_ID, student.name),
		renameForm(state, mainId, student.uid),
		sameAs(state, mainId, student, others),
		state.error ? m('p.needs-sheet__note', { role: 'alert' }, t(state.error)) : null,
		sheetClose(() => (state.uid = null)),
	];
}

export const StudentNames: m.Component<StudentNamesAttrs, NamesState> = {
	oninit({ state }) {
		Object.assign(state, { uid: null, draft: '', sameAs: '', busy: false, error: null });
	},
	view({ attrs: { mainId, readOnly }, state }) {
		const students = classState.rosterLoaded ? rosterStudents(classState.roster) : [];
		if (students.length === 0) return null;
		const isOpen = students.some(({ uid }) => uid === state.uid);

		return m('.needs-names', [
			m(
				'ul.needs-names__list',
				{ 'data-testid': 'needs-names' },
				students.map((student) =>
					m(
						'li',
						{ key: student.uid },
						readOnly
							? m('span.needs-names__name', m('bdi', student.name))
							: m(
									'button.needs-names__name',
									{
										type: 'button',
										title: student.name,
										'aria-haspopup': 'dialog',
										onclick: () => open(state, student),
									},
									m('bdi', student.name),
								),
					),
				),
			),
			m(
				Sheet,
				{
					open: isOpen,
					titleId: TITLE_ID,
					testId: 'name-sheet',
					onClose: () => (state.uid = null),
				},
				card(state, mainId, students),
			),
		]);
	},
};
