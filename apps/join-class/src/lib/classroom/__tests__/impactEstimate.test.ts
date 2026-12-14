import { describe, expect, it } from 'vitest';
import {
	estimateViewOf,
	studentAudienceOf,
	studentEstimateAccess,
	teacherEstimateAccess,
} from '../impactEstimate';
import type { EstimateAudience } from '../impactEstimate';
import { OFF, ON, ON_FOR_CLASS, PROPOSAL_TEXT, estimateOf } from './estimateFixtures';

const shown = { text: PROPOSAL_TEXT, hidden: false };
const AUDIENCES: EstimateAudience[] = ['author', 'classmate', 'teacher'];

describe('estimateViewOf: who sees the line', () => {
	it('the author and the teacher see a ready estimate; a classmate only with the switch on', () => {
		const estimate = estimateOf();

		expect(
			estimateViewOf({ audience: 'author', settings: ON, estimate, proposal: shown }).kind,
		).toBe('line');
		expect(
			estimateViewOf({ audience: 'teacher', settings: ON, estimate, proposal: shown }).kind,
		).toBe('line');
		expect(
			estimateViewOf({ audience: 'classmate', settings: ON, estimate, proposal: shown }).kind,
		).toBe('none');
		expect(
			estimateViewOf({ audience: 'classmate', settings: ON_FOR_CLASS, estimate, proposal: shown })
				.kind,
		).toBe('line');
	});

	it('nobody sees anything while the feature is off, or with no estimate', () => {
		for (const audience of AUDIENCES) {
			expect(
				estimateViewOf({ audience, settings: OFF, estimate: estimateOf(), proposal: shown }).kind,
			).toBe('none');
			expect(
				estimateViewOf({ audience, settings: ON_FOR_CLASS, estimate: null, proposal: shown }).kind,
			).toBe('none');
		}
	});

	it('a pending estimate shows nothing to anyone', () => {
		const estimate = estimateOf({ status: 'pending' });
		for (const audience of AUDIENCES) {
			expect(
				estimateViewOf({ audience, settings: ON_FOR_CLASS, estimate, proposal: shown }).kind,
			).toBe('none');
		}
	});

	it('a failed estimate is a note for the teacher only', () => {
		const estimate = estimateOf({ status: 'failed' });

		expect(
			estimateViewOf({ audience: 'teacher', settings: ON_FOR_CLASS, estimate, proposal: shown })
				.kind,
		).toBe('failed');
		expect(
			estimateViewOf({ audience: 'author', settings: ON_FOR_CLASS, estimate, proposal: shown })
				.kind,
		).toBe('none');
		expect(
			estimateViewOf({ audience: 'classmate', settings: ON_FOR_CLASS, estimate, proposal: shown })
				.kind,
		).toBe('none');
	});

	it('an estimate of older words is never shown, and its failure is not told either', () => {
		const edited = { text: `${PROPOSAL_TEXT} וגם על תרופות`, hidden: false };
		for (const audience of AUDIENCES) {
			expect(
				estimateViewOf({
					audience,
					settings: ON_FOR_CLASS,
					estimate: estimateOf(),
					proposal: edited,
				}).kind,
			).toBe('none');
			expect(
				estimateViewOf({
					audience,
					settings: ON_FOR_CLASS,
					estimate: estimateOf({ status: 'failed' }),
					proposal: edited,
				}).kind,
			).toBe('none');
		}
	});

	it('a hidden proposal keeps its line on the teacher console only', () => {
		const hidden = { text: PROPOSAL_TEXT, hidden: true };
		const estimate = estimateOf();

		expect(
			estimateViewOf({ audience: 'teacher', settings: ON_FOR_CLASS, estimate, proposal: hidden })
				.kind,
		).toBe('line');
		expect(
			estimateViewOf({ audience: 'author', settings: ON_FOR_CLASS, estimate, proposal: hidden })
				.kind,
		).toBe('none');
		expect(
			estimateViewOf({ audience: 'classmate', settings: ON_FOR_CLASS, estimate, proposal: hidden })
				.kind,
		).toBe('none');
	});

	it('a ready estimate with no sentence at all draws nothing', () => {
		const estimate = estimateOf({ linePersonal: ' ', lineCollective: undefined });

		expect(
			estimateViewOf({ audience: 'author', settings: ON, estimate, proposal: shown }).kind,
		).toBe('none');
	});

	it('a student is the author of their own proposal and a classmate of any other', () => {
		expect(studentAudienceOf('u1', 'u1')).toBe('author');
		expect(studentAudienceOf('u1', 'u2')).toBe('classmate');
		expect(studentAudienceOf('u1', null)).toBe('classmate');
	});
});

describe('studentEstimateAccess: the page guard', () => {
	const base = {
		member: true,
		settings: ON,
		uid: 'author',
		proposal: { creatorId: 'author', text: PROPOSAL_TEXT, hidden: false },
		proposalsLoaded: true,
		estimate: estimateOf(),
		estimatesLoaded: true,
	};

	it('the author reads the page of a shown estimate', () => {
		expect(studentEstimateAccess(base)).toBe('page');
	});

	it('someone who is not in the running lesson is sent to its door', () => {
		expect(studentEstimateAccess({ ...base, member: false })).toBe('redirect');
	});

	it('a classmate is sent to the lesson while the switch is off, and reads the page when it is on', () => {
		expect(studentEstimateAccess({ ...base, uid: 'other' })).toBe('redirect');
		expect(studentEstimateAccess({ ...base, uid: 'other', settings: ON_FOR_CLASS })).toBe('page');
	});

	it('waits for both the proposals and the estimates before deciding', () => {
		expect(studentEstimateAccess({ ...base, proposalsLoaded: false })).toBe('loading');
		expect(studentEstimateAccess({ ...base, estimatesLoaded: false })).toBe('loading');
	});

	it('says "no estimate right now" when the feature is off, the text changed, or nothing is there', () => {
		expect(studentEstimateAccess({ ...base, settings: OFF })).toBe('gone');
		expect(
			studentEstimateAccess({ ...base, proposal: { ...base.proposal, text: 'מילים אחרות' } }),
		).toBe('gone');
		expect(studentEstimateAccess({ ...base, estimate: null })).toBe('gone');
		expect(studentEstimateAccess({ ...base, estimate: estimateOf({ status: 'failed' }) })).toBe(
			'gone',
		);
		expect(studentEstimateAccess({ ...base, proposal: null })).toBe('gone');
		expect(studentEstimateAccess({ ...base, proposal: { ...base.proposal, hidden: true } })).toBe(
			'gone',
		);
	});

	it("an unknown proposal with no estimate is not the viewer's: sent to the lesson", () => {
		expect(studentEstimateAccess({ ...base, proposal: null, estimate: null })).toBe('redirect');
	});
});

describe('teacherEstimateAccess', () => {
	const base = {
		settings: ON,
		proposal: { text: PROPOSAL_TEXT, hidden: false },
		proposalsLoaded: true,
		estimate: estimateOf(),
		estimatesLoaded: true,
	};

	it('the teacher reads every shown estimate, of a hidden proposal too', () => {
		expect(teacherEstimateAccess(base)).toBe('page');
		expect(teacherEstimateAccess({ ...base, proposal: { ...base.proposal, hidden: true } })).toBe(
			'page',
		);
	});

	it('loading, then gone when there is nothing to read', () => {
		expect(teacherEstimateAccess({ ...base, estimatesLoaded: false })).toBe('loading');
		expect(teacherEstimateAccess({ ...base, settings: OFF })).toBe('gone');
		expect(teacherEstimateAccess({ ...base, proposal: null })).toBe('gone');
		expect(teacherEstimateAccess({ ...base, estimate: estimateOf({ status: 'failed' }) })).toBe(
			'gone',
		);
	});
});
