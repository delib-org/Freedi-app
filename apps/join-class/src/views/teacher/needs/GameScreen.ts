import m from 'mithril';
import type { ClassNeedsGame, LessonStatus, Statement } from '@freedi/shared-types';
import '@/styles/needs/teacher.scss';
import { classState } from '@/lib/classroom/classState';
import { watchSeatClaims } from '@/lib/classroom/seatClaims';
import { onFullscreenChange } from '@/lib/fullscreen';
import { t } from '@/lib/i18n';
import { lessonStatusOfMain } from '@/lib/lessonCore';
import { SLOW_AFTER_MS, needsStore, watchNeedsGame } from '@/lib/needs/gameListeners';
import { stepAt, stepNameKey } from '@/lib/needs/gameState';
import { watchGroupProposals } from '@/lib/needs/groupProposals';
import { stageCounts } from '@/lib/needs/stageCounts';
import { watchOwnQuestions } from '@/lib/needs/ownQuestions';
import { rawNeeds, watchRawNeeds } from '@/lib/needs/rawNeeds';
import { applySurface, applySurfaceOf, overrideSurface } from '@/lib/surface';
import { ConfirmDialog } from '../ConfirmDialog';
import { failureBanner } from '../ConsoleBar';
import { readClassCode, studentJoinUrl } from '../planHelpers';
import { teacherChecks } from '@/lib/needs/teacherCheck';
import { AwayStrip } from './AwayStrip';
import { GroupSheet } from './GroupSheet';
import { NavBar } from './NavBar';
import { watchPodium } from './podiumDrums';
import { NeedsTexts } from './NeedsTexts';
import { ResultsStage } from './ResultsStage';
import { StageFrame } from './StageFrame';
import { closePeek, closePeekOnMove, peekedStep } from './StepPeek';
import { JoinPanel, QuestionStage, stageChallenge, stageOf } from './stages';
import { countClass } from './statusLine';

/**
 * The teacher's one screen for a needs game: the class's stage on top, the teacher's bar under
 * it. It is what the class sees on the big screen: a text the AI is not sure of is
 * covered until she uncovers it, and proposals to read carry no group's name.
 */

export interface GameScreenAttrs {
	main: Statement;
	/** The table of `/t/:mid/table/:n`: its group's sheet is open from the start. */
	sheetN?: number;
	/** "What they wrote", in place of the stage. */
	texts?: boolean;
}

interface GameScreenState {
	stops: Array<() => void>;
	/** The questions students write are read only in a game that has a place for them. */
	readsQuestions: boolean;
	seq: number | null;
	largeQr: boolean;
	/** The table whose group's sheet is open. */
	groupN: number | null;
}

function waitingForGame(): m.Children {
	const slow = Date.now() - needsStore.waitingSince >= SLOW_AFTER_MS;

	return m(
		StageFrame,
		{ title: t('needs.kind_name') },
		m('p.needs-line', { role: 'status' }, t(slow ? 'needs.net.slow' : 'needs.loading')),
	);
}

/** The step's name for the teacher; the class standing still says so instead. */
function stageTitle(game: ClassNeedsGame, status: LessonStatus): string {
	if (status === 'paused') return t('lesson.paused.title');
	if (status === 'ended') return t('lesson.ended.title');
	const key = stepAt(game)?.key ?? '';

	return key === 'waiting' ? t('console.step.waiting') : t(stepNameKey(key));
}

/** A new step closes the card and the large code: they belonged to the step before. */
function followStep(state: GameScreenState, game: ClassNeedsGame | null): void {
	if (!game || game.seq === state.seq) return;
	state.seq = game.seq;
	state.largeQr = false;
	closePeekOnMove();
}

function readQuestions(state: GameScreenState, game: ClassNeedsGame): void {
	if (!game.guiding || state.readsQuestions) return;
	state.readsQuestions = true;
	state.stops.push(watchOwnQuestions(game.mainId));
}

export const GameScreen: m.Component<GameScreenAttrs, GameScreenState> = {
	oninit({ attrs, state }) {
		overrideSurface('projector');
		applySurface(document.documentElement, 'projector');
		state.seq = null;
		state.readsQuestions = false;
		state.largeQr = false;
		state.groupN = attrs.sheetN ?? null;
		state.stops = [
			watchNeedsGame(attrs.main.statementId, 'teacher'),
			watchRawNeeds(attrs.main.statementId),
			watchGroupProposals(attrs.main.statementId),
			watchSeatClaims(attrs.main.statementId),
			onFullscreenChange(() => m.redraw()),
		];
		// The private page has no podium. The class sees the place, not the large code.
		if (!attrs.texts) state.stops.push(watchPodium(() => void (state.largeQr = false)));
	},
	onremove({ state }) {
		for (const stop of state.stops) stop();
		closePeek();
		overrideSurface(null);
		applySurfaceOf(document.documentElement, m.route.get());
	},
	view({ attrs: { main, texts }, state }) {
		const { game } = needsStore;
		if (!game) return m('.needs-game', waitingForGame());
		followStep(state, game);
		readQuestions(state, game);
		if (texts) return m('.needs-game', m(NeedsTexts, { game }));
		const status = lessonStatusOfMain(main);
		const held = status === 'paused' || status === 'ended';
		// The class's decision stays on the stage after the game: the teacher goes on talking about it.
		const decided = status === 'ended' && game.results !== undefined;
		const code = readClassCode(main);
		const joinUrl = studentJoinUrl(window.location.origin, main.statementId);
		const counts = classState.rosterLoaded
			? countClass(classState.roster, {
					sent: rawNeeds.all?.length ?? null,
					picked: stageCounts.picked,
					comparing: stageCounts.comparing,
					rating: stageCounts.rating,
				})
			: null;
		const stage = { main, game, counts, joinUrl, code, onGroup: (n: number) => (state.groupN = n) };
		const toggleQr = (): void => void (state.largeQr = !state.largeQr);
		const lateUrl = game.stepIndex > 0 && status !== 'ended' ? joinUrl : undefined;

		return m('.needs-game', { 'data-step': stepAt(game)?.key, 'data-status': status }, [
			m(
				StageFrame,
				{
					title: stageTitle(game, status),
					challenge: held && !decided ? undefined : (stageChallenge(main, game) ?? undefined),
					game: held ? undefined : game,
					lateUrl,
					largeQr: state.largeQr,
					onQr: toggleQr,
				},
				state.largeQr
					? m(JoinPanel, { joinUrl, code, large: true })
					: decided
						? // The game is over: whatever was not opened is no secret any more.
							m(ResultsStage, {
								key: 'decision',
								...stage,
								game: { ...game, podium: undefined },
							})
						: held
							? m(QuestionStage, { key: status, ...stage })
							: m(stageOf(game), { key: stepAt(game)?.key, ...stage }),
			),
			held || !teacherChecks(game) ? null : m(AwayStrip, { game }),
			failureBanner(),
			m(NavBar, {
				game,
				status,
				counts,
				peeked: peekedStep(),
				language: main.defaultLanguage,
				onShowQr: toggleQr,
			}),
			m(GroupSheet, { game, tableN: state.groupN, onClose: () => (state.groupN = null) }),
			m(ConfirmDialog),
		]);
	},
};
