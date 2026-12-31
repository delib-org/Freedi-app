import { PlatformApp } from '@freedi/shared-types';
import { ActivityEvent, GroupDetails, summarizeActivity } from '../summarizeActivity';

const event = (fields: Partial<ActivityEvent>): ActivityEvent => ({
	app: PlatformApp.main,
	groupId: 'g1',
	personId: 'p1',
	at: 1,
	...fields,
});
const details = new Map<string, GroupDetails>([
	['g1', { title: 'One', kind: 'statement', homeApp: PlatformApp.main }],
	['g2', { title: 'Two', kind: 'statement', homeApp: PlatformApp.sign }],
]);

describe('summarizeActivity', () => {
	it('counts a person once however much they did', () => {
		const { apps, groups } = summarizeActivity([event({ at: 5 }), event({ at: 3 })], details);

		expect(apps).toEqual([
			{ app: PlatformApp.main, groups: 1, contributions: 2, people: 1, lastActive: 5 },
		]);
		expect(groups[0]).toMatchObject({ groupId: 'g1', contributions: 2, people: 1, lastActive: 5 });
	});

	it('puts the most recent group first and its busiest app first', () => {
		const { groups } = summarizeActivity(
			[
				event({ at: 1 }),
				event({ groupId: 'g2', at: 9, app: PlatformApp.main }),
				event({ groupId: 'g2', at: 8, app: PlatformApp.sign }),
				event({ groupId: 'g2', at: 7, app: PlatformApp.sign }),
			],
			details,
		);

		expect(groups.map((group) => group.groupId)).toEqual(['g2', 'g1']);
		expect(groups[0].apps).toEqual([PlatformApp.sign, PlatformApp.main]);
	});

	it('keeps the activity of a deleted group for the app only', () => {
		const { apps, groups } = summarizeActivity(
			[event({ groupId: null }), event({ groupId: 'gone' })],
			details,
		);

		expect(apps[0]).toMatchObject({ contributions: 2, groups: 0 });
		expect(groups).toEqual([]);
	});
});
