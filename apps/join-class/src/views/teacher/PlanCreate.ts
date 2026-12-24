import m from 'mithril';
import { CLASS_PLAN_TITLE_MAX_LENGTH, getRandomUID } from '@freedi/shared-types';
import { getLang, t } from '@/lib/i18n';
import { ensurePlan, writeGame } from '@/lib/classPlans';
import { gamePathOf } from '@/lib/lessonLinks';
import { getUserState } from '@/lib/user';
import { captureException } from '@/lib/sentry';
import { minutesText, totalSecondsOf } from '@/lib/classroom/needsPlanTime';
import { needsSnapshot } from '@/lib/classroom/needsSnapshotEdit';
import { renderCover } from './gameCover';
import { OFFERED_KINDS, PLAN_KIND, newSnapshotOf, type PlanKind } from './planKinds';

/**
 * The creation step of "תכנון משחק" (planning IA 6, 9): "איזה משחק בא לכם?", one card per kind
 * with what the class does, then the name and "יאללה, מתכננים". The plan and its one activity
 * are written with the kind's suggested rules and lengths, then the teacher lands in the editor.
 * The ids are kept until the write succeeds, so a retry makes no second plan.
 */

const KIND_LINES: Record<PlanKind, readonly string[]> = {
	needs: ['classPlan.kind.needs.line1', 'classPlan.kind.needs.line2', 'classPlan.kind.needs.line3'],
	classic: [
		'classPlan.kind.classic.line1',
		'classPlan.kind.classic.line2',
		'classPlan.kind.classic.line3',
	],
};

const NAME_INPUT_ID = 'teacher-new-title';

let kind: PlanKind = PLAN_KIND.needs;
let name = '';
let busy = false;
let failed = false;
let nameMissing = false;
let pendingIds: { planId: string; gameId: string } | null = null;

export function resetPlanCreate(): void {
	kind = PLAN_KIND.needs;
	name = '';
	busy = false;
	failed = false;
	nameMissing = false;
	pendingIds = null;
}

async function create(): Promise<void> {
	const title = name.replace(/\s+/g, ' ').trim();
	if (title === '') {
		nameMissing = true;
		document.getElementById(NAME_INPUT_ID)?.focus();

		return;
	}
	const uid = getUserState().user?.uid;
	if (!uid || busy) return;
	busy = true;
	failed = false;
	const ids = pendingIds ?? { planId: getRandomUID(), gameId: getRandomUID() };
	pendingIds = ids;
	try {
		await ensurePlan(ids.planId, title, uid);
		await writeGame({
			planId: ids.planId,
			gameId: ids.gameId,
			title,
			order: 0,
			snapshot: newSnapshotOf(kind, getLang()),
			ownerUid: uid,
		});
		pendingIds = null;
		m.route.set(gamePathOf(ids.planId, ids.gameId));
	} catch (err) {
		captureException(err, { operation: 'planCreate.create', kind });
		failed = true;
	} finally {
		busy = false;
		m.redraw();
	}
}

function kindMinutes(of: PlanKind): string | null {
	if (of !== PLAN_KIND.needs) return null;

	return minutesText(totalSecondsOf(needsSnapshot()));
}

function renderKindCard(of: PlanKind): m.Vnode {
	const chosen = kind === of;
	const minutes = kindMinutes(of);

	return m(
		'label.plan-kind',
		{ key: of, class: chosen ? 'plan-kind--chosen' : '', 'data-kind': of },
		[
			m('input.plan-kind__radio', {
				type: 'radio',
				name: 'plan-kind',
				value: of,
				checked: chosen,
				disabled: busy,
				onchange: () => {
					kind = of;
					failed = false;
				},
			}),
			renderCover(of, 'large'),
			m('span.plan-kind__head', [
				m('span.plan-kind__title', t(`classPlan.kind.${of}`)),
				chosen ? m('span.chip.chip--ready', t('classPlan.kind.chosen')) : null,
			]),
			m('span.plan-kind__tagline', t(`classPlan.kind.${of}.tagline`)),
			m(
				'ul.plan-kind__lines',
				KIND_LINES[of].map((key) => m('li', t(key))),
			),
			m(
				'span.plan-kind__time',
				minutes === null
					? t('classPlan.kind.classic.time')
					: t('classPlan.kind.needs.time', { n: minutes }),
			),
		],
	);
}

/** "תפקידים ותקציב" is planned and not built: it is shown so teachers know, and cannot be chosen. */
function renderComingKind(): m.Vnode {
	return m('.plan-kind-soon', { key: 'budget', 'data-kind-soon': 'budget' }, [
		renderCover('budget', 'large'),
		m('span.plan-kind__head', [
			m('span.plan-kind__title', t('classPlan.kind.budget')),
			m('span.chip.chip--quiet', t('classPlan.kind.soon')),
		]),
		m('span.plan-kind__tagline', t('classPlan.kind.budget.tagline')),
		m(
			'ul.plan-kind__lines',
			['line1', 'line2', 'line3'].map((line) => m('li', t(`classPlan.kind.budget.${line}`))),
		),
	]);
}

export interface PlanCreateAttrs {
	/** Present when the teacher can step back (she has plans already). */
	onCancel?: () => void;
}

export const PlanCreate: m.Component<PlanCreateAttrs> = {
	view({ attrs }) {
		return m(
			'form.plan-create',
			{
				novalidate: true,
				'aria-busy': busy ? 'true' : undefined,
				onsubmit: (e: Event) => {
					e.preventDefault();
					void create();
				},
			},
			[
				m('h1.plan-create__lead', t('classPlan.create.lead')),
				m('p.plan-create__sub', t('classPlan.create.sub')),
				m(
					'fieldset.plan-create__kinds',
					m('legend.visually-hidden', t('classPlan.create.lead')),
					m('.plan-create__cards', [...OFFERED_KINDS.map(renderKindCard), renderComingKind()]),
				),
				m('.plan-create__name', [
					m('label.teacher-home__label', { for: NAME_INPUT_ID }, t('classPlan.create.name')),
					m('input.teacher-home__input', {
						id: NAME_INPUT_ID,
						type: 'text',
						dir: 'auto',
						value: name,
						maxlength: CLASS_PLAN_TITLE_MAX_LENGTH,
						placeholder: t('classPlan.create.name_placeholder'),
						autocomplete: 'off',
						disabled: busy,
						'aria-required': 'true',
						'aria-invalid': nameMissing ? 'true' : undefined,
						'aria-describedby': nameMissing ? 'plan-create-name-error' : undefined,
						oninput: (e: Event) => {
							name = (e.target as HTMLInputElement).value;
							nameMissing = false;
						},
					}),
					nameMissing
						? m(
								'p.plan-create__error#plan-create-name-error',
								{ role: 'alert' },
								t('classPlan.create.name_missing'),
							)
						: null,
				]),
				failed
					? m('p.plan-create__error', { role: 'alert' }, [m('span', t('classPlan.create.failed'))])
					: null,
				m('.plan-create__actions', [
					m(
						'button.btn.btn--gold.btn--big',
						{
							type: 'submit',
							'data-action': 'create-plan',
							disabled: busy,
							'aria-busy': busy ? 'true' : undefined,
						},
						busy ? t('teacher.lesson.busy') : t('classPlan.create.go'),
					),
					attrs.onCancel
						? m(
								'button.btn.btn--tertiary',
								{ type: 'button', disabled: busy, onclick: attrs.onCancel },
								t('teacher.new.cancel'),
							)
						: null,
				]),
			],
		);
	},
};
