import type { DocumentReport } from '@freedi/shared-types';
import {
	buildNarrativeSystemPrompt,
	buildNarrativeUserPrompt,
	documentGroupOf,
} from '../narrativePrompt';

function reportWith(counts: {
	visitors?: number;
	approvers?: number;
	signers?: number;
	rejecters?: number;
	satisfactionCount?: number;
}): DocumentReport {
	return {
		metadata: { documentId: 'doc1', language: 'en' },
		funnel: {
			uniqueVisitors: counts.visitors ?? 0,
			commenters: 0,
			approvers: counts.approvers ?? 0,
			signers: counts.signers ?? 0,
			rejecters: counts.rejecters ?? 0,
			viewedOnlySignatures: 0,
		},
		paragraphs: [],
		documentSignatures: { satisfactionCount: counts.satisfactionCount ?? 0 },
	} as unknown as DocumentReport;
}

describe('narrativePrompt', () => {
	describe('documentGroupOf', () => {
		it('counts the larger of paragraph voters and whole-document responders', () => {
			expect(documentGroupOf(reportWith({ approvers: 7, signers: 3, rejecters: 1 })).raters).toBe(
				7,
			);
			expect(documentGroupOf(reportWith({ approvers: 2, signers: 3, rejecters: 2 })).raters).toBe(
				5,
			);
			expect(documentGroupOf(reportWith({ approvers: 2, satisfactionCount: 9 })).raters).toBe(9);
		});

		it('carries the visitors and the declared N', () => {
			const group = documentGroupOf(reportWith({ visitors: 60, approvers: 30 }), 40);
			expect(group.entered).toBe(60);
			expect(group.declaredPopulation).toBe(40);
			expect(group.coverage).toBe('most');
		});

		it('reads a report without a funnel as nobody responded, not as an error', () => {
			const bare = {
				metadata: { documentId: 'doc1' },
				paragraphs: [],
			} as unknown as DocumentReport;
			expect(documentGroupOf(bare).raters).toBe(0);
		});
	});

	describe('buildNarrativeUserPrompt', () => {
		it('states who took part, in the words of a document, before the report JSON', () => {
			const report = reportWith({ visitors: 12, approvers: 5 });
			const prompt = buildNarrativeUserPrompt(report, documentGroupOf(report));
			expect(prompt).toContain('- People who responded to the document');
			expect(prompt).toContain(': 5.');
			expect(prompt).toContain('- Declared group size: NOT DEFINED.');
			expect(prompt).toContain('- People who visited the document: 12');
			expect(prompt).toContain('- This is a SMALL group (fewer than 10 respondents).');
			expect(prompt.indexOf('Who took part:')).toBeLessThan(prompt.indexOf(JSON.stringify(report)));
		});

		it('gives how many of the declared group responded', () => {
			const report = reportWith({ approvers: 30 });
			const prompt = buildNarrativeUserPrompt(report, documentGroupOf(report, 400));
			expect(prompt).toContain(
				'- Declared group size: 400 people. 30 of 400 responded; 370 have not responded yet.',
			);
		});
	});

	describe('buildNarrativeSystemPrompt', () => {
		it('forbids generalising when the group size is not defined, and names a small group', () => {
			const system = buildNarrativeSystemPrompt(
				'he',
				documentGroupOf(reportWith({ approvers: 5 })),
			);
			expect(system).toContain('WHO THIS REPORT MAY SPEAK FOR');
			expect(system).toContain('Say that 5 people responded');
			expect(system).toContain('it is unknown how representative this is');
			expect(system).toContain('State plainly that this is a small group');
			expect(system).toContain('Never call it "medium", "moderate" or "partial"');
			expect(system).toContain('apply in the output language');
			expect(system).toContain('Write the entire report in Hebrew.');
		});

		it('treats respondents far below the declared N as a sample', () => {
			const system = buildNarrativeSystemPrompt(
				'en',
				documentGroupOf(reportWith({ approvers: 40 }), 5000),
			);
			expect(system).toContain('The 40 respondents are a small sample of a population of 5000');
			expect(system).not.toContain('small group');
		});

		it('lets the report speak for the group when most of the declared N responded', () => {
			const system = buildNarrativeSystemPrompt(
				'en',
				documentGroupOf(reportWith({ approvers: 30 }), 40),
			);
			expect(system).toContain('you may speak about "the group" plainly');
			expect(system).toContain('"all 30 participants responded" when everyone responded');
		});

		it('does not tell the model to hide the report numbers it must cite', () => {
			const system = buildNarrativeSystemPrompt('en', documentGroupOf(reportWith({})));
			expect(system).not.toContain('NEVER show the internal ranking score');
			expect(system).toContain('Every claim must cite a concrete number from the JSON');
		});
	});
});
