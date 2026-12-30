// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import m from 'mithril';
import { textBody } from '@freedi/shared-types';
import type { ClassGroupProposal, ClassNeedsGame, Statement } from '@freedi/shared-types';

vi.mock('@/lib/firebase', () => ({}));
vi.mock('@/lib/sentry', () => ({ captureException: vi.fn() }));
vi.mock('@/lib/needs/api', () => ({
	classNeedsTeacher: vi.fn(),
	classNeedsStage: vi.fn(),
	classNeedsStudent: vi.fn(),
}));
vi.mock('@/lib/needs/rawNeeds', () => ({ rawNeeds: { all: null }, watchRawNeeds: () => vi.fn() }));
vi.mock('@/lib/needs/gameListeners', async (load) => ({
	...(await load<typeof import('@/lib/needs/gameListeners')>()),
	watchNeedsGame: () => vi.fn(),
}));
vi.mock('@/lib/needs/groupProposals', async (load) => ({
	...(await load<typeof import('@/lib/needs/groupProposals')>()),
	watchGroupProposals: () => vi.fn(),
}));
vi.mock('@/lib/classroom/seatClaims', async (load) => ({
	...(await load<typeof import('@/lib/classroom/seatClaims')>()),
	watchSeatClaims: () => vi.fn(),
}));
vi.mock('../NavBar', () => ({ NavBar: { view: () => null } }));

import { classState } from '@/lib/classroom/classState';
import { gameAt } from '@/lib/needs/__tests__/gameFixture';
import { needsStore } from '@/lib/needs/gameListeners';
import { groupProposals } from '@/lib/needs/groupProposals';
import { mountSmoke } from '@/views/__tests__/mountSmoke';
import type { Mounted } from '@/views/__tests__/mountSmoke';
import { GameScreen } from '../GameScreen';

const RESULTS_STEP = 8;
const QUESTION = 'How do we share the yard?';
const main = {
	statementId: 'main1',
	statement: 'Yard',
	statementSettings: { lessonPlan: { status: 'ended' } },
} as unknown as Statement;
const results = {
	computedAt: 1,
	winnerIds: ['t1'],
	winners: [{ tableId: 't1', body: textBody('Take turns') }],
	goal: { share: 0.6, best: 0.7, reached: true },
	champions: {},
} as unknown as ClassNeedsGame['results'];

vi.spyOn(m.route, 'get').mockReturnValue('/t/main1');

let mounted: Mounted;

function open(change: Partial<ClassNeedsGame>): void {
	needsStore.game = gameAt(RESULTS_STEP, 0, {
		question: QUESTION,
		groups: [{ tableId: 't1', n: 1, nameIndex: 0, size: 1 }],
		...change,
	} as Partial<ClassNeedsGame>);
	classState.rosterLoaded = true;
	classState.roster = [
		{ userId: 'd', role: 'member', user: { displayName: 'Dana' } },
	] as unknown as typeof classState.roster;
	classState.tables = [
		{ tableId: 't1', n: 1, memberUids: ['d'], noDeviceMembers: [] },
	] as unknown as typeof classState.tables;
	mounted = mountSmoke(() => m(GameScreen, { main }));
}

describe('the teacher’s screen after the game ended', () => {
	afterEach(() => {
		mounted.unmount();
		needsStore.game = null;
		groupProposals.all = null;
		classState.rosterLoaded = false;
		classState.roster = [];
		classState.tables = [];
	});

	it('keeps the decision, with who sits in the group', () => {
		groupProposals.all = [
			{ mainId: 'main1', tableId: 't1', sent: { body: textBody('Take turns'), hash: 'h1' } },
		] as unknown as ClassGroupProposal[];
		open({ results });
		const winner = mounted.root.querySelector('[data-testid="stage-winner"]');
		expect(winner?.textContent).toContain('Dana');
		expect(winner?.textContent).toContain('Take turns');
		expect(mounted.root.textContent).toContain(QUESTION);
	});

	it('shows the question alone when it ended before the results', () => {
		open({});
		expect(mounted.root.querySelector('[data-testid="stage-winner"]')).toBeNull();
		expect(mounted.root.querySelector('.needs-question')?.textContent).toBe(QUESTION);
	});
});
