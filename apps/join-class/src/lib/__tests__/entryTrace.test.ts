import { describe, expect, it } from 'vitest';
import { createEntryTracer, ENTRY_STAGES, stuckStageOf } from '../entryTrace';
import type { EntryTraceReport } from '../entryTrace';

function setup() {
	let clock = 0;
	let hidden = false;
	const sent: EntryTraceReport[] = [];
	const tracer = createEntryTracer({
		now: () => clock,
		isHidden: () => hidden,
		connection: () => ({ effectiveType: '3g', saveData: false, downlink: 1.5 }),
		send: (report) => sent.push(report),
	});
	const at = (ms: number): void => {
		clock = ms;
	};

	const show = (visible: boolean): void => {
		hidden = !visible;
		tracer.noteVisibility();
	};

	return { tracer, sent, at, show };
}

describe('entry trace', () => {
	it('sends one ok trace with every stage a code entry went through', () => {
		const { tracer, sent, at } = setup();
		tracer.begin('code');
		for (const [i, stage] of ENTRY_STAGES.entries()) {
			at((i + 1) * 100);
			if (stage === 'firstStepScreen') tracer.finish();
			else tracer.mark(stage);
		}

		expect(sent).toHaveLength(1);
		expect(sent[0].outcome).toBe('ok');
		expect(sent[0].stuckAt).toBeNull();
		expect(Object.keys(sent[0].stages)).toHaveLength(ENTRY_STAGES.length);
		expect(sent[0].totalMs).toBe(ENTRY_STAGES.length * 100);
		expect(sent[0].connection.effectiveType).toBe('3g');
	});

	it('sends only once however often it is told to finish or fail', () => {
		const { tracer, sent } = setup();
		tracer.begin('link');
		tracer.finish();
		tracer.finish();
		tracer.fail('timeout');

		expect(sent).toHaveLength(1);
	});

	it('keeps the first time of a stage', () => {
		const { tracer, sent, at } = setup();
		tracer.begin('link');
		at(50);
		tracer.mark('signedIn');
		at(900);
		tracer.mark('signedIn');
		tracer.fail('timeout');

		expect(sent[0].stages.signedIn).toBe(50);
	});

	it('records an entry that timed out and the stage it was stuck in', () => {
		const { tracer, sent, at } = setup();
		tracer.begin('code');
		at(100);
		tracer.mark('scriptStart');
		tracer.mark('languageReady');
		tracer.mark('signedIn');
		at(40000);
		tracer.fail('timeout');

		expect(sent[0].outcome).toBe('timeout');
		expect(sent[0].stuckAt).toBe('codeResolved');
		expect(sent[0].stages.firstStepScreen).toBeUndefined();
	});

	it('says that the page was hidden for a part of the entry, and forgets it for the next one', () => {
		const { tracer, sent, show } = setup();
		tracer.begin('link');
		show(false);
		show(true);
		tracer.fail('timeout');
		tracer.begin('link');
		tracer.finish();

		expect(sent.map(({ wasHidden }) => wasHidden)).toEqual([true, false]);
	});

	it('does not wait for a code stage on a link entry', () => {
		const stages = { scriptStart: 1, languageReady: 2, signedIn: 3 };

		expect(stuckStageOf(stages, 'link')).toBe('lessonRead');
		expect(stuckStageOf(stages, 'code')).toBe('codeResolved');
	});

	it('sends nothing before an entry has begun', () => {
		const { tracer, sent } = setup();
		tracer.mark('scriptStart');
		tracer.finish();
		tracer.fail('error');

		expect(sent).toHaveLength(0);
	});

	it('a typed code starts a fresh entry that keeps only the page stages', () => {
		const { tracer, sent, at } = setup();
		at(10);
		tracer.mark('scriptStart');
		tracer.mark('languageReady');
		tracer.mark('signedIn');
		at(5000);
		tracer.begin('typedCode');
		at(5200);
		tracer.mark('codeResolved');
		at(5600);
		tracer.mark('lessonRead');
		tracer.finish();

		expect(sent).toHaveLength(1);
		expect(sent[0].kind).toBe('typedCode');
		expect(sent[0].totalMs).toBe(600);
		expect(sent[0].stages.scriptStart).toBe(10);
	});

	it('a second entry after a failed one starts clean', () => {
		const { tracer, sent, at } = setup();
		tracer.begin('typedCode');
		at(100);
		tracer.mark('codeResolved');
		tracer.fail('error');
		at(200);
		tracer.begin('typedCode');
		tracer.finish();

		expect(sent).toHaveLength(2);
		expect(sent[1].stages.codeResolved).toBeUndefined();
	});

	it('sends nothing for a cancelled entry', () => {
		const { tracer, sent } = setup();
		tracer.begin('link');
		tracer.cancel();
		tracer.fail('timeout');

		expect(sent).toHaveLength(0);
	});

	it('tells whoever waits for the end, whichever way the entry ends', () => {
		for (const end of ['finish', 'fail', 'cancel'] as const) {
			const { tracer } = setup();
			let ended = 0;
			tracer.begin('link');
			tracer.onEnd(() => {
				ended += 1;
			});
			expect(ended).toBe(0);
			if (end === 'fail') tracer.fail('timeout');
			else tracer[end]();
			tracer.finish();

			expect(ended).toBe(1);
		}
	});

	it('runs a listener at once when no entry is on', () => {
		const { tracer } = setup();
		let ran = false;
		tracer.onEnd(() => {
			ran = true;
		});

		expect(ran).toBe(true);
	});

	it('carries no free text: a report holds only known keys', () => {
		const { tracer, sent } = setup();
		tracer.begin('code');
		tracer.fail('abandoned');

		expect(Object.keys(sent[0]).sort()).toEqual(
			['connection', 'kind', 'outcome', 'stages', 'stuckAt', 'totalMs', 'wasHidden'].sort(),
		);
	});
});

describe('the game read', () => {
	it('is waited for only in a needs game', () => {
		const before = { scriptStart: 1, languageReady: 1, signedIn: 1, lessonRead: 1 };
		const marks = Object.fromEntries(
			ENTRY_STAGES.filter((stage) => stage !== 'gameRead' && stage !== 'firstStepScreen').map(
				(stage) => [stage, 1],
			),
		);
		expect(stuckStageOf({ ...marks, ...before }, 'link')).toBe('firstStepScreen');
		expect(stuckStageOf({ ...marks, ...before }, 'link', true)).toBe('gameRead');
	});

	it('names it as the stage a needs game got stuck at', () => {
		const { tracer, sent } = setup();
		tracer.begin('link');
		for (const stage of ENTRY_STAGES) {
			if (stage === 'gameRead') break;
			tracer.mark(stage);
		}
		tracer.expectGame();
		tracer.fail('timeout');
		expect(sent[0].stuckAt).toBe('gameRead');
	});
});
