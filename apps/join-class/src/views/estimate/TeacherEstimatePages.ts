import m from 'mithril';
import '@/styles/teacher.scss';
import '@/styles/mulberry/index.scss';
import { t } from '@/lib/i18n';
import { getChallengeQuestion } from '@/lib/lesson';
import { getMainStatement, getSubQuestions, setFollowLessonLanguage } from '@/lib/store';
import { getUserState } from '@/lib/user';
import { consoleTextsPath, estimatePath } from '@/lib/classroom/estimateRoutes';
import { teacherEstimateAccess } from '@/lib/classroom/impactEstimate';
import {
	estimateFor,
	estimateSettings,
	syncImpactEstimates,
	teacherEstimatesLoaded,
} from '@/lib/classroom/impactEstimateStore';
import { WizColFooter } from '@/components/WizColFooter';
import { NotYourLesson } from '@/views/teacher/NotYourLesson';
import { TeacherBackBar } from '@/views/teacher/TeacherBackBar';
import { releaseConsole, retainConsole, session } from '@/views/teacher/consoleSession';
import { consoleState, watchOptions } from '@/views/teacher/consoleState';
import { EstimatePage } from './EstimatePage';
import { ModelPage } from './ModelPage';

/**
 * The teacher's estimate pages (`/t/:mid/estimate/:proposalId`,
 * `/t/:mid/model/:packId/:cardId`, docs/ia/join-class-impact-estimate.md 7): the
 * same two pages the students read, in her look, with the teacher back bar. They
 * hold the console's session, so the lesson is checked to be hers ("not your
 * lesson" otherwise) and going back to "מה כתבו" finds everything still loaded.
 */

interface Held {
	held?: boolean;
}

function hold(vnode: m.Vnode): void {
	setFollowLessonLanguage(false);
	const mid = m.route.param('mid');
	if (!mid) {
		m.route.set('/t');

		return;
	}
	(vnode.state as Held).held = true;
	retainConsole(mid);
}

function release(vnode: m.Vnode): void {
	if ((vnode.state as Held).held) releaseConsole();
}

/** The frame both pages share: the back bar first, then the page or the session's own states. */
function frame(back: m.Children, page: () => m.Children): m.Children {
	if (session.status === 'denied') return m(NotYourLesson);
	const ready = session.status === 'ready' && getMainStatement() !== null;

	return m('.estimate-shell', [
		back,
		ready
			? page()
			: m(
					'main.estimate-page',
					session.status === 'failed'
						? m('p.plan__load-error', { role: 'alert' }, t('plan.error.load'))
						: m('.plan__skeleton', { 'aria-busy': 'true', 'aria-label': t('plan.loading') }, [
								m('.plan__skeleton-block.plan__skeleton-block--tall'),
							]),
				),
		m(WizColFooter),
	]);
}

function textsBack(mid: string): m.Vnode {
	return m(TeacherBackBar, { href: consoleTextsPath(mid), label: t('console.texts') });
}

function estimatePage(mid: string, proposalId: string): m.Children {
	const main = getMainStatement();
	syncImpactEstimates({ main, role: 'teacher', uid: getUserState().user?.uid ?? null });
	const challenge = getChallengeQuestion(getSubQuestions());
	// The proposals of the lesson are the options under its challenge question.
	watchOptions(challenge ? [challenge.statementId] : []);
	const proposals = challenge ? consoleState.options.get(challenge.statementId) : undefined;
	const proposal = proposals?.find((option) => option.statementId === proposalId) ?? null;
	const estimate = estimateFor(proposalId);
	const access = teacherEstimateAccess({
		settings: estimateSettings(),
		proposal: proposal ? { text: proposal.statement, hidden: proposal.hide === true } : null,
		// No challenge question means no proposals at all: nothing to wait for.
		proposalsLoaded: challenge === null || proposals !== undefined,
		estimate,
		estimatesLoaded: teacherEstimatesLoaded(),
	});

	return m(EstimatePage, {
		surface: 't',
		mid,
		proposalId,
		state: access === 'page' ? 'ready' : access,
		estimate: access === 'page' ? (estimate ?? undefined) : undefined,
		proposalText: proposal?.statement,
		audience: 'teacher',
	});
}

export const TeacherEstimatePage: m.Component = {
	oninit: hold,

	onremove: release,

	view() {
		const mid = m.route.param('mid') ?? session.mainId;
		const proposalId = m.route.param('proposalId') ?? '';

		return frame(textsBack(mid), () => estimatePage(mid, proposalId));
	},
};

export const TeacherModelPage: m.Component = {
	oninit: hold,

	onremove: release,

	view() {
		const mid = m.route.param('mid') ?? session.mainId;
		const from = m.route.param('from') || undefined;
		const back = from
			? m(TeacherBackBar, {
					href: estimatePath('t', mid, from),
					label: t('estimate.page.name'),
				})
			: textsBack(mid);

		return frame(back, () =>
			m(ModelPage, {
				surface: 't',
				mid,
				packId: m.route.param('packId') ?? '',
				cardId: m.route.param('cardId') ?? '',
				from,
			}),
		);
	},
};
