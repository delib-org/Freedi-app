import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CLASS_GAME_KIND } from '@freedi/shared-types';

const listen = vi.hoisted(() => vi.fn());
vi.mock('../../firebase', () => ({
	db: {},
	doc: (_db: unknown, _collection: string, id: string) => ({ id }),
}));
vi.mock('../../resilientListeners', () => ({
	CLASS_LISTENER_KINDS: { needsGame: 'classNeedsGame' },
	resilientOnSnapshot: listen,
}));

import type { ClassLessonEntry } from '../../joinSubscriptions';
import { createGamePlaces } from '../gamePlaces';

const lesson = (id: string, over: Partial<ClassLessonEntry> = {}): ClassLessonEntry =>
	({
		id,
		status: 'paused',
		stepIndex: 0,
		stepCount: 1,
		gameKind: CLASS_GAME_KIND.needs,
		...over,
	}) as ClassLessonEntry;

type Push = (stepIndex: number) => void;
const push = new Map<string, Push>();
const stopped: string[] = [];

describe('gamePlaces', () => {
	beforeEach(() => {
		push.clear();
		stopped.length = 0;
		listen.mockReset();
		listen.mockImplementation(
			(_kind: string, ref: { id: string }, onNext: (snap: unknown) => void) => {
				push.set(ref.id, (stepIndex) =>
					onNext({
						exists: () => true,
						data: () => ({ stepIndex, plan: { steps: Array.from({ length: 9 }) } }),
					}),
				);

				return () => void stopped.push(ref.id);
			},
		);
	});

	it('watches only needs games that are still played, each once', () => {
		const places = createGamePlaces(vi.fn());
		const lessons = [
			lesson('needs'),
			lesson('ended', { status: 'ended' }),
			lesson('archived', { removedAt: 5 }),
			lesson('classic', { gameKind: undefined }),
		];
		places.follow(lessons);
		places.follow(lessons);
		expect([...push.keys()]).toEqual(['needs']);
		expect(listen).toHaveBeenCalledTimes(1);
	});

	it('gives the lesson its real step, and tells only when the step changes', () => {
		const onChange = vi.fn();
		const places = createGamePlaces(onChange);
		places.follow([lesson('needs')]);
		push.get('needs')?.(4);
		push.get('needs')?.(4);
		expect(onChange).toHaveBeenCalledTimes(1);
		expect(places.placed([lesson('needs')])[0]).toMatchObject({ stepIndex: 4, stepCount: 9 });
		expect(places.placed([lesson('other')])[0]).toMatchObject({ stepIndex: 0, stepCount: 1 });
	});

	it('stops watching a game that ended, and all of them at the end', () => {
		const places = createGamePlaces(vi.fn());
		places.follow([lesson('a'), lesson('b')]);
		places.follow([lesson('a', { status: 'ended' }), lesson('b')]);
		expect(stopped).toEqual(['a']);
		places.stop();
		expect(stopped).toEqual(['a', 'b']);
	});
});
