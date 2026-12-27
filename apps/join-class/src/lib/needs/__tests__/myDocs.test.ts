// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

const world = vi.hoisted(() => {
	let signedIn = (): void => undefined;
	const ready = new Promise<void>((resolve) => (signedIn = resolve));

	return {
		ready,
		signedIn: (): void => signedIn(),
		user: null as { uid: string } | null,
		listened: [] as string[],
		stopped: vi.fn(),
	};
});
vi.mock('@/lib/firebase', () => ({
	db: {},
	doc: (_db: unknown, collection: string, id: string) => `${collection}/${id}`,
}));
vi.mock('@/lib/user', () => ({
	getUserState: () => ({ user: world.user }),
	waitForAuthReady: () => world.ready,
}));
vi.mock('@/lib/resilientListeners', () => ({
	CLASS_LISTENER_KINDS: { myComparison: 'classMyComparison' },
	resilientOnSnapshot: (_kind: string, path: string) => {
		world.listened.push(path);

		return world.stopped;
	},
}));

import { watchMyComparison } from '../myDocs';

describe('what this student made, on a phone that is not signed in yet', () => {
	beforeEach(() => {
		world.listened.length = 0;
		world.stopped.mockClear();
	});

	it('listens once the sign-in is back, and not for a screen that closed before', async () => {
		const kept = watchMyComparison('main1');
		const closed = watchMyComparison('main2');
		closed.stop();
		expect(world.listened).toEqual([]);
		world.user = { uid: 'me' };
		world.signedIn();
		await world.ready;
		expect(world.listened).toEqual(['classComparisons/main1--me']);
		kept.stop();
		expect(world.stopped).toHaveBeenCalledTimes(1);
	});
});
