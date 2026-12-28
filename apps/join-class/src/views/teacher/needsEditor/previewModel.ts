import { GROUPS_BY, NEEDS_STEP_KEY } from '@freedi/shared-types';
import type { GameRules } from '@freedi/shared-types';
import type { EditorStep } from './editorSteps';

/**
 * What the preview shows beside each step of the editor: which screen of the game, and what is on
 * it. Pure: the drawing is PhonePreview.ts, with the students' own styles and words.
 */

/** What the teacher typed, saved or not. */
export interface PreviewTexts {
	question: string;
	sideQuestion: string;
	claimA: string;
	claimB: string;
	videoTitle: string;
	hasVideo: boolean;
	/** The investigation questions, in the teacher's order. */
	questions: readonly string[];
	allowOwn: boolean;
}

/** The step of the game whose time is being set, and how long it is. */
export interface PreviewTime {
	stepKey: string;
	seconds: number;
}

export type PhoneScreen =
	| { kind: 'lookUp' }
	| { kind: 'side'; question: string; claimA: string; claimB: string }
	| { kind: 'round'; words: 'talk' | 'ideas'; speakSeconds: number }
	| { kind: 'choose'; questions: readonly string[]; allowOwn: boolean }
	| { kind: 'lines'; lines: readonly string[] };

/** The big screen, when this step is about what the whole class looks at. */
export type WallScreen =
	| { kind: 'question'; text: string }
	| { kind: 'video'; title: string; ready: boolean };

export interface Preview {
	/** The step of the game, whose name is on top of the phone. */
	stepKey: string;
	/** The question the class solves, the phone's title from the opening on. */
	challenge: string;
	seconds: number | null;
	phone: PhoneScreen;
	wall: WallScreen | null;
}

/** The students' own sentences of the steps whose screens fill up only while the class plays. */
const LINES: Record<string, readonly string[]> = {
	[NEEDS_STEP_KEY.waiting]: ['needs.wait.ready'],
	[NEEDS_STEP_KEY.tables]: ['needs.group.mixed', 'needs.group.sit'],
	[NEEDS_STEP_KEY.needsPick]: ['needs.pick.lead'],
	[NEEDS_STEP_KEY.compare]: ['needs.compare.lead'],
	[NEEDS_STEP_KEY.rate]: ['needs.rate.lead', 'needs.rate.question'],
	[NEEDS_STEP_KEY.results]: ['needs.results.talk_agree'],
};

function sideScreen({ sideQuestion, claimA, claimB }: PreviewTexts): PhoneScreen {
	return { kind: 'side', question: sideQuestion, claimA, claimB };
}

function chooseScreen({ questions, allowOwn }: PreviewTexts): PhoneScreen {
	return { kind: 'choose', questions, allowOwn };
}

function phoneAt(stepKey: string, texts: PreviewTexts, rules: GameRules): PhoneScreen {
	const { speakSeconds } = rules;
	if (stepKey === NEEDS_STEP_KEY.side) return sideScreen(texts);
	if (stepKey === NEEDS_STEP_KEY.guiding) return chooseScreen(texts);
	if (stepKey === NEEDS_STEP_KEY.needs) return { kind: 'round', words: 'talk', speakSeconds };
	if (stepKey === NEEDS_STEP_KEY.groupProposal) {
		return { kind: 'round', words: 'ideas', speakSeconds };
	}
	// Where students open the groups, their phone says how to, and nothing about sides.
	const opening = stepKey === NEEDS_STEP_KEY.tables && rules.groupsBy === GROUPS_BY.students;
	const lines = opening ? ['needs.group.how', 'needs.group.scan'] : LINES[stepKey];

	return lines ? { kind: 'lines', lines } : { kind: 'lookUp' };
}

export function previewOf(
	step: EditorStep,
	texts: PreviewTexts,
	time: PreviewTime,
	rules: GameRules,
	/** Rounds of investigation questions; with none, the class goes on to its needs. */
	questionRounds = 0,
): Preview {
	const challenge = texts.question.trim();
	const atOpening = (wall: WallScreen): Preview => ({
		stepKey: NEEDS_STEP_KEY.opening,
		challenge,
		seconds: null,
		phone: { kind: 'lookUp' },
		wall,
	});
	if (step === 'question') {
		return atOpening({ kind: 'question', text: texts.question });
	}
	if (step === 'video') {
		return atOpening({ kind: 'video', title: texts.videoTitle, ready: texts.hasVideo });
	}
	if (step === 'sides') {
		return {
			stepKey: NEEDS_STEP_KEY.side,
			challenge,
			seconds: null,
			phone: sideScreen(texts),
			wall: null,
		};
	}

	if (step === 'questions') {
		const stepKey = questionRounds > 0 ? NEEDS_STEP_KEY.guiding : NEEDS_STEP_KEY.needs;

		return { stepKey, challenge, seconds: null, phone: phoneAt(stepKey, texts, rules), wall: null };
	}

	const isWaiting = time.stepKey === NEEDS_STEP_KEY.waiting;

	return {
		...time,
		challenge: isWaiting ? '' : challenge,
		phone: phoneAt(time.stepKey, texts, rules),
		wall: null,
	};
}
