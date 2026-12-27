import m from 'mithril';
import type { ClassGame } from '@freedi/shared-types';
import '@/styles/teacher-intro.scss';
import '@/styles/teacher-plan-parts.scss';
import '@/styles/needs-editor.scss';
import { t } from '@/lib/i18n';
import { loadNeedsWords } from '@/lib/needs/words';
import { captureException } from '@/lib/sentry';
import { isPlanArchived, renderPlanName } from '../editorPlan';
import { fieldValue, getMainId, getPlan } from '../planController';
import {
	CLAIM_A_KEY,
	CLAIM_B_KEY,
	SIDE_QUESTION_KEY,
	savedSideClaim,
	savedSideQuestion,
} from '../planDetails';
import { openIntro, teardownIntro, titleKey, videoRows } from '../planIntroController';
import { ownQuestionsOn } from '../planLessonSettings';
import { rulesShown } from '../planNeedsSettings';
import type { PlanState } from '../planReadinessView';
import { renderEditorBar } from './EditorBar';
import { goToStep, goToTarget, resetEditor, stepShown, STEP_TITLE_ID } from './editorState';
import { EDITOR_STEPS, stepOfGap, stepsMissing, type EditorStep } from './editorSteps';
import { renderPreview } from './PhonePreview';
import { previewOf, type PreviewTexts } from './previewModel';
import { questionShown, renderQuestionStep } from './QuestionStep';
import { questionTextsShown, renderQuestionsStep, roundsShown } from './QuestionsStep';
import { resetRulesLine } from './RulesLine';
import { renderSidesStep } from './SidesStep';
import { renderTimesStep, resetTimes, rowShown } from './TimesStep';
import { renderVideoStep } from './VideoStep';

/**
 * Planning a needs game (planning IA 7.1, board 4): five steps, one question per screen, with
 * the students' screen beside it. Any step can be opened at any time; a step that lacks
 * something says so on its tab, and the last one lists what is left before the game can start.
 */

export interface NeedsEditorAttrs {
	game: ClassGame;
	planTitle: string;
	state: PlanState;
}

const STEP_VIEW: Record<EditorStep, () => m.Children> = {
	question: () => renderQuestionStep(getPlan().challenge),
	sides: renderSidesStep,
	video: renderVideoStep,
	questions: renderQuestionsStep,
	times: renderTimesStep,
};

let wordsReady = false;
/** On a narrow screen the preview is folded behind its title until it is asked for. */
let previewOpen = false;

function textsShown(): PreviewTexts {
	const [video] = videoRows();

	return {
		question: questionShown(getPlan().challenge),
		sideQuestion: fieldValue(SIDE_QUESTION_KEY, savedSideQuestion()),
		claimA: fieldValue(CLAIM_A_KEY, savedSideClaim(CLAIM_A_KEY)),
		claimB: fieldValue(CLAIM_B_KEY, savedSideClaim(CLAIM_B_KEY)),
		videoTitle: video ? fieldValue(titleKey(video.id), video.saved?.title ?? '') : '',
		hasVideo: Boolean(video?.saved),
		questions: questionTextsShown(),
		allowOwn: ownQuestionsOn(),
	};
}

/** What a tab says of its step: something is missing, it may be skipped, or it is done. */
function tabState(
	id: EditorStep,
	missing: ReadonlySet<EditorStep>,
): 'missing' | 'optional' | 'done' {
	if (missing.has(id)) return 'missing';

	return id === 'questions' && roundsShown() === 0 ? 'optional' : 'done';
}

function renderTab(id: EditorStep, step: EditorStep, missing: ReadonlySet<EditorStep>): m.Vnode {
	const state = tabState(id, missing);
	const isDone = state === 'done';
	const number = EDITOR_STEPS.indexOf(id) + 1;

	return m(
		'li.step-tabs__item',
		{ key: id },
		m(
			'button.step-tabs__tab',
			{
				type: 'button',
				class: isDone ? 'step-tabs__tab--done' : '',
				'aria-current': id === step ? 'step' : undefined,
				'data-step-tab': id,
				onclick: () => goToStep(id),
			},
			[
				m('span.step-tabs__mark', { 'aria-hidden': 'true' }, isDone && id !== step ? '✓' : number),
				m('span.step-tabs__name', t(`needsEditor.step.${id}`)),
				m(`span.${isDone ? 'visually-hidden' : `step-tabs__${state}`}`, t(`needsEditor.${state}`)),
			],
		),
	);
}

function renderHead(planTitle: string, step: EditorStep, state: PlanState): m.Vnode {
	const missing = stepsMissing(state.lines.map((line) => line.key));

	return m('header.needs-editor__head', [
		m('.needs-editor__name', [
			m('p.needs-editor__kind', t('classPlan.kind.needs')),
			renderPlanName(m('h1.needs-editor__plan', { dir: 'auto' }, planTitle), {
				addsActivity: false,
			}),
		]),
		m(
			'nav.step-tabs',
			{ 'aria-label': t('needsEditor.steps') },
			m(
				'ol.step-tabs__list',
				EDITOR_STEPS.map((id) => renderTab(id, step, missing)),
			),
		),
	]);
}

/** "כמעט מוכן": on the last step, what is still missing, each a way to its field. */
function renderLeft(state: PlanState): m.Children {
	const lines = state.lines.filter((line) => stepOfGap(line.key) !== null);
	if (lines.length === 0) return null;

	return m('.needs-left', { 'data-testid': 'plan-left' }, [
		m('p.needs-left__lead', t('needsEditor.left')),
		m(
			'ul.needs-left__list',
			lines.map(({ key, labelKey }) =>
				m(
					'li',
					{ key },
					m(
						'button.needs-left__gap',
						{
							type: 'button',
							'data-gap': key,
							onclick: () => {
								const step = stepOfGap(key);
								if (step) goToTarget({ step, field: key });
							},
						},
						t(labelKey),
					),
				),
			),
		),
	]);
}

function renderPreviewColumn(step: EditorStep): m.Vnode {
	const row = rowShown();
	const preview = previewOf(
		step,
		textsShown(),
		{ stepKey: row.key, seconds: row.askSeconds ?? row.seconds },
		rulesShown(),
		roundsShown(),
	);

	return m('aside.needs-preview', { 'aria-label': t('needsEditor.preview.title') }, [
		m('p.needs-preview__title', t('needsEditor.preview.title')),
		m(
			'button.btn.btn--secondary.needs-preview__toggle',
			{
				type: 'button',
				'aria-expanded': previewOpen ? 'true' : 'false',
				onclick: () => {
					previewOpen = !previewOpen;
				},
			},
			t(previewOpen ? 'needsEditor.preview.hide' : 'needsEditor.preview.title'),
		),
		m(
			'.needs-preview__body',
			{ class: previewOpen ? 'needs-preview__body--open' : '' },
			renderPreview(preview, wordsReady),
		),
	]);
}

async function bringWords(): Promise<void> {
	try {
		await loadNeedsWords();
		wordsReady = true;
	} catch (err) {
		captureException(err, { operation: 'needsEditor.bringWords' });
	} finally {
		m.redraw();
	}
}

export const NeedsEditor: m.Component<NeedsEditorAttrs> = {
	oninit() {
		resetEditor();
		resetTimes();
		resetRulesLine();
		previewOpen = false;
		// the videos of every step visit: a link that is not finished is still there on the way back
		void openIntro(getMainId());
		void bringWords();
	},

	onremove() {
		teardownIntro();
	},

	view({ attrs: { game, planTitle, state } }) {
		const step = stepShown(state.lines.map((line) => line.key));

		return m('.needs-editor', [
			renderHead(planTitle, step, state),
			m('.needs-editor__grid', [
				m(
					'section.needs-editor__card',
					{ key: step, 'aria-labelledby': STEP_TITLE_ID, 'data-step-card': step },
					[STEP_VIEW[step](), step === 'times' ? renderLeft(state) : null],
				),
				m('.needs-editor__side', { key: 'preview' }, renderPreviewColumn(step)),
			]),
			renderEditorBar({
				step,
				planId: game.planId,
				gameId: game.gameId,
				state,
				archived: isPlanArchived() || typeof game.removedAt === 'number',
			}),
		]);
	},
};
