import { NEEDS_REFUSAL } from '@freedi/shared-types';
import { ClassroomError } from '../../classroomErrors';
import { sendNeed } from '../actions/sendNeed';
import { readComparisons } from '../compare/dealStore';
import { readChoices } from '../pick/needChoices';
import { readRatings } from '../rating/ratingStore';
import { readRawNeeds } from '../rawNeeds/rawNeedStore';
import { subscriptionDocId } from '../../classroomAccess';
import { GroupsWorld } from './groupsWorld';
import { MAIN, T0 } from './needsWorld';

/**
 * A phone whose student went on elsewhere may still write (a screen that closes, a queued
 * offline write) or call. None of it counts, and nothing is handed to it.
 */

const GONE = 'g1a';

function world(): GroupsWorld {
	const it = new GroupsWorld(2);
	const path = `statementsSubscribe/${subscriptionDocId(MAIN, GONE)}`;
	it.fake.seed(path, { ...it.fake.read(path), tableId: undefined, seatMovedAt: T0 });
	for (const name of [
		'classNeedChoices',
		'classRawNeeds',
		'classProposalRatings',
		'classComparisons',
	]) {
		for (const uid of [GONE, 'g1b']) {
			it.fake.seed(`${name}/${MAIN}--${uid}`, { mainId: MAIN, uid, sentAt: T0 });
		}
	}

	return it;
}

describe('a retired phone', () => {
	it.each([
		['choices', async (it: GroupsWorld) => readChoices(it.firestore, MAIN)],
		[
			'raw needs',
			async (it: GroupsWorld) => (await readRawNeeds(it.firestore, MAIN)).map(({ need }) => need),
		],
		['ratings', async (it: GroupsWorld) => readRatings(it.firestore, MAIN)],
		['comparisons', async (it: GroupsWorld) => readComparisons(it.firestore, MAIN)],
	])('%s it wrote are not read', async (_, read) => {
		expect((await read(world())).map(({ uid }) => uid)).toEqual(['g1b']);
	});

	it.each([
		['sendNeed', { action: 'sendNeed', text: 'We need a bench' }],
		['rateSet', { action: 'rateSet' }],
		['rate', { action: 'rate', key: 'k', value: 1 }],
		['markMissing', { action: 'markMissing', key: 'k', needId: 'n1' }],
		['openGroup', { action: 'openGroup' }],
		['joinGroup', { action: 'joinGroup', groupCode: '1234' }],
		['leaveGroup', { action: 'leaveGroup' }],
	] as const)('is refused %s', async (_, req) => {
		await expect(world().student(GONE, req)).rejects.toBeInstanceOf(ClassroomError);
	});

	it('keeps no sentence when the seat moved while the language was checked', async () => {
		const it = world();
		it.enter('needs', 0, T0);
		it.setGame({ needsState: 'none' });
		const path = `statementsSubscribe/${subscriptionDocId(MAIN, 'g2a')}`;
		const sent = sendNeed(
			it.firestore,
			{ mainId: MAIN, uid: 'g2a', now: () => T0 },
			{ text: 'We need a bench' },
			async () => {
				it.fake.seed(path, { ...it.fake.read(path), seatMovedAt: T0 });

				return 'clean';
			},
		);
		await expect(sent).rejects.toBeInstanceOf(ClassroomError);
		expect(it.fake.read(`classRawNeeds/${MAIN}--g2a`)).toBeUndefined();
	});

	it('has no sentence for the teacher to split off', async () => {
		const it = world();
		it.enter('needs', 1, T0);
		it.setGame({ needsState: 'proposed' });
		const id = `${MAIN}--${GONE}`;
		const written = { mainId: MAIN, uid: GONE, needsVersion: 1, text: 'A bench', sentAt: T0 };
		it.fake.seed(`classRawNeeds/${id}`, written);
		await expect(it.teacher({ action: 'splitNeed', rawNeedId: id })).rejects.toThrow(
			ClassroomError,
		);
	});

	it('may still ask to come back', async () => {
		expect(await world().student(GONE, { action: 'askReturn', name: 'Noa' })).not.toEqual({
			ok: false,
			reason: NEEDS_REFUSAL.notLive,
		});
	});
});
