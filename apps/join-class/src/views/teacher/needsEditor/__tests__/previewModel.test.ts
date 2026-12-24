import { NEEDS_STEP_KEY, needsRulesOf } from '@freedi/shared-types';
import { describe, expect, it } from 'vitest';
import { needsSnapshot } from '@/lib/classroom/needsSnapshotEdit';
import needsWords from '@/lib/locales/needs/he';
import { previewOf, type PreviewTexts } from '../previewModel';

const TEXTS: PreviewTexts = {
	question: 'איך מחלקים את המגרש?',
	sideQuestion: 'מה חשוב יותר?',
	claimA: 'כדורגל',
	claimB: 'מקום לכולם',
	videoTitle: 'המגרש',
	hasVideo: true,
};
const RULES = needsRulesOf(needsSnapshot().settings);
const TIME = { stepKey: NEEDS_STEP_KEY.needs, seconds: 300 };

describe('what the students will see', () => {
	it('puts the question on the big screen: the phones only say to look at it', () => {
		const preview = previewOf('question', TEXTS, TIME, RULES);

		expect(preview.wall).toEqual({ kind: 'question', text: TEXTS.question });
		expect(preview.phone).toEqual({ kind: 'lookUp' });
	});

	it('shows both sides on the phone', () => {
		const preview = previewOf('sides', TEXTS, TIME, RULES);

		expect(preview.stepKey).toBe(NEEDS_STEP_KEY.side);
		expect(preview.phone).toEqual({
			kind: 'side',
			question: TEXTS.sideQuestion,
			claimA: TEXTS.claimA,
			claimB: TEXTS.claimB,
		});
	});

	it('says whether there is a video yet', () => {
		const preview = previewOf('video', { ...TEXTS, hasVideo: false }, TIME, RULES);

		expect(preview.wall).toEqual({ kind: 'video', title: 'המגרש', ready: false });
	});

	it('follows the step whose time is set, with its length and the speaking time', () => {
		const preview = previewOf('times', TEXTS, TIME, RULES);

		expect(preview.seconds).toBe(300);
		expect(preview.phone).toEqual({
			kind: 'round',
			words: 'talk',
			speakSeconds: RULES.speakSeconds,
		});
	});

	it('has a screen for every step, in words the students really read', () => {
		for (const stepKey of Object.values(NEEDS_STEP_KEY)) {
			const { phone } = previewOf('times', TEXTS, { stepKey, seconds: 60 }, RULES);
			const keys = phone.kind === 'lines' ? phone.lines : [];
			for (const key of keys) expect(needsWords[key], key).toBeTruthy();
		}
	});
});
