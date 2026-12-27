// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { forgetGame, LAST_GAME_TTL_MS, lastGame, rememberGame } from '../lastGame';

const NOW = 1_800_000_000_000;

describe('the last game of this phone', () => {
	beforeEach(() => localStorage.clear());

	it('keeps the id, the title and the time, and nothing else', () => {
		rememberGame('m1', 'The playground', NOW);
		expect(lastGame(NOW)).toEqual({ mainId: 'm1', title: 'The playground', enteredAt: NOW });
	});

	it('is not offered after a day, after it was forgotten or when the entry is broken', () => {
		rememberGame('m1', 'x', NOW);
		expect(lastGame(NOW + LAST_GAME_TTL_MS)).not.toBeNull();
		expect(lastGame(NOW + LAST_GAME_TTL_MS + 1)).toBeNull();
		forgetGame();
		expect(lastGame(NOW)).toBeNull();
		localStorage.setItem('joinClass.lastGame', '{broken');
		expect(lastGame(NOW)).toBeNull();
	});
});
