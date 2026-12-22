import {
	MAX_PHASES,
	MAX_PHASE_NAME,
	encodePhases,
	parsePhases,
	phaseIndexFor,
	phasesFromJson,
	readLinkPhases,
	shareUrl,
	withoutPhaseParams,
} from '../phases';
import { MAX_SECONDS, MIN_SECONDS } from '../turnLength';

const params = (query: string): URLSearchParams => new URLSearchParams(query);

describe('phases in a link', () => {
	it('round-trips names in any language', () => {
		const phases = [
			{ name: 'פתיחה', seconds: 120 },
			{ name: 'Discussion: round 2', seconds: 300 },
			{ name: '', seconds: 60 },
		];
		const back = parsePhases(params(encodePhases(phases).toString()));

		expect(back).toEqual(phases);
	});

	it('builds a link the QR can open', () => {
		const url = shareUrl('https://timer.example', [{ name: 'Opening', seconds: 120 }]);

		expect(url).toBe('https://timer.example/?p=120%3AOpening');
	});

	it('returns null when the link has no readable phase', () => {
		expect(parsePhases(params(''))).toBeNull();
		expect(parsePhases(params('p=abc&p=:x&p=-5:y'))).toBeNull();
	});

	it('keeps the good entries and drops the bad ones', () => {
		expect(parsePhases(params('p=junk&p=90:Ok'))).toEqual([{ name: 'Ok', seconds: 90 }]);
	});

	it('clamps lengths, trims names and caps the count', () => {
		const many = Array.from({ length: 10 }, (_, i) => `p=60:${i}`).join('&');
		const long = 'x'.repeat(100);

		expect(parsePhases(params(many))).toHaveLength(MAX_PHASES);
		expect(parsePhases(params('p=1:a'))?.[0].seconds).toBe(MIN_SECONDS);
		expect(parsePhases(params('p=99999:a'))?.[0].seconds).toBe(MAX_SECONDS);
		expect(parsePhases(params(`p=60:${long}`))?.[0].name).toHaveLength(MAX_PHASE_NAME);
		expect(parsePhases(params('p=60:%20%20a%0Ab%20'))?.[0].name).toBe('a b');
		expect(parsePhases(params('p=50'))?.[0].seconds).toBe(45);
	});
});

describe('phases saved on the device', () => {
	it('reads back what was saved', () => {
		const phases = [{ name: 'A', seconds: 120 }];

		expect(phasesFromJson(JSON.stringify(phases))).toEqual(phases);
	});

	it('survives broken or foreign data', () => {
		expect(phasesFromJson(null)).toBeNull();
		expect(phasesFromJson('{')).toBeNull();
		expect(phasesFromJson('{"a":1}')).toBeNull();
		expect(phasesFromJson('[{"name":3}]')).toBeNull();
	});
});

describe('opening a link', () => {
	it('tells no phases, readable phases and junk apart', () => {
		expect(readLinkPhases(params('lang=he'))).toEqual({ kind: 'none' });
		expect(readLinkPhases(params('p=120:A'))).toEqual({
			kind: 'loaded',
			phases: [{ name: 'A', seconds: 120 }],
		});
		expect(readLinkPhases(params('p=zzz'))).toEqual({ kind: 'invalid' });
	});

	it('spends the link, keeping the rest of the address', () => {
		expect(withoutPhaseParams('https://t.example/?p=120:A&lang=he&p=60#x')).toBe('/?lang=he#x');
		expect(withoutPhaseParams('https://t.example/?p=120')).toBe('/');
	});

	it('finds the phase that matches the current length', () => {
		const phases = [
			{ name: 'A', seconds: 120 },
			{ name: 'B', seconds: 300 },
		];

		expect(phaseIndexFor(phases, 300)).toBe(1);
		expect(phaseIndexFor(phases, 60)).toBeNull();
		expect(phaseIndexFor(null, 60)).toBeNull();
	});
});
