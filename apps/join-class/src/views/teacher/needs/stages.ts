import m from 'mithril';
import { NEEDS_PART, SEAM_MIX_KEY } from '@freedi/shared-types';
import type { ClassNeedsGame, Statement } from '@freedi/shared-types';
import { IntroText, blocksFromPlainText } from '@/components/IntroText';
import { classState } from '@/lib/classroom/classState';
import { sideClaimsOf, sideNamesOf, sideQuestionOf } from '@/lib/classroom/classSettings';
import {
	introVideoEmbed,
	introVideoLabel,
	introVideosOf,
	projectorVideoOf,
} from '@/lib/classroom/introVideos';
import { rosterStudents } from '@/lib/classroom/consoleHelpers';
import { t } from '@/lib/i18n';
import { challengeOf, isBeforeStart, partAt } from '@/lib/needs/gameState';
import { ProjectorQr, QR_WAITING_SIZE } from '../projector/ProjectorBand';
import { CompareStage } from './CompareStage';
import { GroupsStage } from './GroupsStage';
import { NeedsPickStage, WriteStage } from './NeedsStages';
import { ProposalStage } from './ProposalStage';
import { RateStage } from './RateStage';
import { ResultsStage } from './ResultsStage';
import { StillWorking } from './StillWorking';
import type { ClassCounts } from './statusLine';
import { waitedStudents } from './waitedStudents';

/** What the class sees on the stage at each step type. Class totals only, never one student. */

export interface StageAttrs {
	main: Statement;
	game: ClassNeedsGame;
	counts: ClassCounts | null;
	joinUrl: string;
	code: string | undefined;
	/** Opens one group's sheet. */
	onGroup: (tableN: number) => void;
}

const CODE_GROUP = 3;
/** What a student types: short, and it leads to this site. */
const CLASS_ADDRESS = 'class.wizcol.com';

function codeDigits(code: string): m.Vnode {
	return m('.needs-code', { role: 'img', 'aria-label': code, dir: 'ltr' }, [
		m(
			'span.needs-code__group',
			[...code.slice(0, CODE_GROUP)].map((digit) => m('span', digit)),
		),
		m(
			'span.needs-code__group',
			[...code.slice(CODE_GROUP)].map((digit) => m('span', digit)),
		),
	]);
}

export interface JoinPanelAttrs extends Pick<StageAttrs, 'joinUrl' | 'code'> {
	/** Opened over a later step: the code to scan takes the stage. */
	large?: boolean;
}

export const JoinPanel: m.Component<JoinPanelAttrs> = {
	view({ attrs: { joinUrl, code, large } }) {
		return m(
			'.needs-join',
			{ class: large ? 'needs-join--large' : '', 'data-testid': 'needs-join' },
			[
				m(ProjectorQr, { url: joinUrl, size: QR_WAITING_SIZE }),
				m('.needs-join__code', [
					code
						? [
								m('p.needs-join__address', [
									t('needs.join.address'),
									' ',
									m('bdi', { dir: 'ltr' }, CLASS_ADDRESS),
								]),
								codeDigits(code),
							]
						: null,
					m('p.needs-join__how', t('needs.stage.own_phone')),
				]),
			],
		);
	},
};

const WaitingStage: m.Component<StageAttrs> = {
	view({ attrs }) {
		const { game, counts, joinUrl, code } = attrs;

		return [
			m(JoinPanel, { joinUrl, code }),
			m('p.needs-big', { 'data-testid': 'needs-joined' }, [
				m('bdi', String(counts?.joined ?? '…')),
				' ',
				t('needs.stage.students'),
			]),
			isBeforeStart(game) ? null : m('p.needs-line', { role: 'status' }, t('needs.wait.soon')),
		];
	},
};

function videoPlayer(url: string, label: string): m.Children {
	const embed = introVideoEmbed(url);
	if (!embed) return null;
	if (embed.kind === 'youtube') {
		return m('iframe.needs-video__player', {
			src: embed.src,
			title: label,
			allow: 'encrypted-media; picture-in-picture; fullscreen',
			referrerpolicy: 'strict-origin-when-cross-origin',
			allowfullscreen: true,
		});
	}

	return m('video.needs-video__player', {
		src: embed.src,
		controls: true,
		playsinline: true,
		preload: 'metadata',
		'aria-label': label,
	});
}

interface OpeningState {
	/** The teacher's choice on this screen; -1 is the lesson's own first video. */
	picked: number;
}

const OpeningStage: m.Component<StageAttrs, OpeningState> = {
	oninit({ state }) {
		state.picked = -1;
	},
	view({ attrs: { main, game }, state }) {
		const videos = introVideosOf(main);
		if (videos.length === 0) {
			return [
				m('p.needs-question', { dir: 'auto' }, game.question),
				m(IntroText, { blocks: blocksFromPlainText(main.description ?? ''), size: 'projector' }),
				m('p.needs-line', t('needs.stage.phones_rest')),
			];
		}
		const preset = videos.findIndex((video) => video.id === projectorVideoOf(main)?.id);
		const index = state.picked >= 0 ? state.picked : Math.max(0, preset);
		const video = videos[index];
		const label = introVideoLabel(video, index + 1);

		return [
			m('.needs-video', { key: video.id }, [
				m('.needs-video__screen', videoPlayer(video.url, label)),
				m('.needs-video__side', [
					m('p.needs-video__title', { dir: 'auto' }, label),
					videos.length > 1
						? m(
								'.needs-video__picks',
								{ role: 'group', 'aria-label': t('needs.stage.videos') },
								videos.map((_, n) =>
									m(
										'button.needs-button',
										{
											type: 'button',
											'aria-pressed': String(n === index),
											onclick: () => (state.picked = n),
										},
										t('needs.stage.video_n', { n: n + 1 }),
									),
								),
							)
						: null,
					m('p.needs-line', t('needs.stage.phones_rest')),
				]),
			]),
		];
	},
};

function sideCard(side: 'a' | 'b', name: string, claim: string | null): m.Vnode {
	return m(`.needs-side.needs-side--${side}`, [
		m('span.needs-side__mark', { 'aria-hidden': 'true' }),
		m('.needs-side__words', { dir: 'auto' }, [
			m('strong', name),
			claim ? m('span.needs-side__claim', claim) : null,
		]),
	]);
}

/** Who has not chosen yet; who chose what is read by nobody, and not shown here either. */
function stillChoosing(): m.Children {
	const chose = new Set(
		rosterStudents(classState.roster)
			.filter(({ chosen }) => chosen)
			.map(({ uid }) => uid),
	);
	const waited = waitedStudents((uid) => !chose.has(uid));

	return waited ? m(StillWorking, { waited, doneKey: 'needs.stage.all_chose' }) : null;
}

const SideStage: m.Component<StageAttrs> = {
	view({ attrs: { main, counts } }) {
		const names = sideNamesOf(main);
		const claims = sideClaimsOf(main);

		return [
			m('p.needs-question', { dir: 'auto' }, sideQuestionOf(main)),
			m('.needs-sides', [sideCard('a', names.a, claims.a), sideCard('b', names.b, claims.b)]),
			m(
				'p.needs-big',
				{ 'data-testid': 'needs-chosen' },
				t('needs.stage.chosen', { k: counts?.chosen ?? '…', n: counts?.joined ?? '…' }),
			),
			stillChoosing(),
		];
	},
};

/** The question alone: while the class stands, and at a step this version does not know. */
export const QuestionStage: m.Component<StageAttrs> = {
	view({ attrs: { game } }) {
		return m('p.needs-question', { dir: 'auto' }, game.question);
	},
};

const MIX_KEY_STAGES: Record<string, m.Component<StageAttrs>> = { [SEAM_MIX_KEY.side]: SideStage };

/** The question the class solves, for the stage's title; null where the stage itself shows it. */
export function stageChallenge(main: Statement, game: ClassNeedsGame): string | null {
	const stage = stageOf(game);
	const showsIt =
		stage === QuestionStage || (stage === OpeningStage && introVideosOf(main).length === 0);

	return showsIt ? null : challengeOf(game);
}

export function stageOf(game: ClassNeedsGame): m.Component<StageAttrs> {
	const type = game.plan.steps[game.stepIndex]?.type;
	if (type === 'waiting') return WaitingStage;
	if (type === 'opening') return OpeningStage;
	if (type === 'needsInput' && partAt(game)?.key === NEEDS_PART.write) return WriteStage;
	if (type === 'needsPick') return NeedsPickStage;
	if (type === 'groupProposal' && partAt(game)?.key === NEEDS_PART.write) return ProposalStage;
	if (type === 'compare') return CompareStage;
	if (type === 'rate') return RateStage;
	if (type === 'results') return ResultsStage;
	if (type === 'guiding') return GroupsStage;
	if (type === 'seating' || type === 'needsInput' || type === 'groupProposal') return GroupsStage;
	if (type === 'mixKeyInput') return MIX_KEY_STAGES[game.plan.seams.mixKey] ?? QuestionStage;

	return QuestionStage;
}
