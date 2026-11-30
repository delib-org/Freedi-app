import m from 'mithril';
import { lessonLookOf } from '@freedi/shared-types';
import type { LessonLook } from '@freedi/shared-types';
import { t } from '@/lib/i18n';
import '@/styles/table-settings.scss';
import { getPlanMain } from './planSource';
import { dropDraft, getDraft, getMainId, isSaving, runSave, setDraft } from './planController';
import { saveLessonDetails } from './planApi';

/**
 * "How the screens look" on the plan screen. On a game it is saved in the
 * game's snapshot (the server copies it into each new lesson); on a lesson
 * route it is the lesson's own `statementSettings.lessonLook`, the same field
 * the console's look control reads and writes.
 */

export const LOOK_KEY = 'lesson:look';
export const LOOKS: readonly LessonLook[] = ['game', 'solid'];
const GROUP_ID = 'plan-look';

/** The look as drawn: the teacher's pending choice, else what is saved (absent = game). */
export function lookShown(): LessonLook {
	const saved = lessonLookOf(getPlanMain());
	const draft = getDraft(LOOK_KEY);
	if (draft === undefined) return saved;
	if (draft === saved && !isSaving(LOOK_KEY)) {
		dropDraft(LOOK_KEY);

		return saved;
	}

	return draft === 'solid' ? 'solid' : 'game';
}

export function commitLook(look: LessonLook): void {
	setDraft(LOOK_KEY, look);
	runSave(LOOK_KEY, 'save lesson look', () => saveLessonDetails(getMainId(), { lessonLook: look }));
}

function choice(look: LessonLook, current: LessonLook): m.Vnode {
	const id = `${GROUP_ID}-${look}`;

	return m('.table-settings__choice', [
		m('input.table-settings__radio', {
			id,
			type: 'radio',
			name: GROUP_ID,
			value: look,
			checked: current === look,
			'data-testid': id,
			onchange: () => commitLook(look),
		}),
		m('label.table-settings__label', { for: id }, t(`console.look.${look}`)),
	]);
}

/** The two looks as a radio group with its help line. */
export function lookControl(): m.Vnode {
	const current = lookShown();

	return m(
		'fieldset.table-settings',
		{ 'aria-describedby': `${GROUP_ID}-help`, 'data-testid': GROUP_ID },
		[
			m('legend.table-settings__legend', t('plan.look')),
			m(
				'.table-settings__choices',
				LOOKS.map((look) => choice(look, current)),
			),
			m(
				'p.table-settings__help.table-settings__help--block',
				{ id: `${GROUP_ID}-help` },
				t('plan.look_help'),
			),
		],
	);
}
