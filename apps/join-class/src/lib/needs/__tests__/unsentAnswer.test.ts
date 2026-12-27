// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

const userState = { user: { uid: 'u1' } };
vi.mock('../../user', () => ({ getUserState: () => userState }));

import { createUnsentAnswer } from '../unsentAnswer';

const answer = createUnsentAnswer<string[]>('test.unsent');

describe('an answer the server has not taken yet', () => {
	beforeEach(() => {
		localStorage.clear();
		userState.user = { uid: 'u1' };
	});

	it('is there after a reload, for the same student and the same list only', () => {
		answer.keep('m1', 1, ['n2', 'n1']);
		expect(answer.read('m1', 1)).toEqual(['n2', 'n1']);
		expect(answer.read('m1', 2)).toBeNull();
		expect(answer.read('m2', 1)).toBeNull();
	});

	it('is forgotten once the server has it, unless a newer one was given meanwhile', () => {
		answer.keep('m1', 1, ['n1']);
		answer.keep('m1', 1, ['n1', 'n2']);
		answer.drop('m1', 1, ['n1']);
		expect(answer.read('m1', 1)).toEqual(['n1', 'n2']);
		answer.drop('m1', 1, ['n1', 'n2']);
		expect(answer.read('m1', 1)).toBeNull();
	});

	it('does not stay for another student on the same phone', () => {
		answer.keep('m1', 1, ['n1']);
		userState.user = { uid: 'u2' };
		expect(answer.read('m1', 1)).toBeNull();
	});
});
