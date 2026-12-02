/**
 * The turn as a state machine. Time left is always derived from an end
 * timestamp, never from counted ticks: a phone that throttles the page, or a
 * tab that comes back from the background, still shows the true time.
 */

export type Turn =
	| { phase: 'set'; turnMs: number }
	| { phase: 'running'; turnMs: number; endsAt: number }
	| { phase: 'paused'; turnMs: number; remainingMs: number }
	| { phase: 'timeUp'; turnMs: number };

export function setTurn(turnMs: number): Turn {
	return { phase: 'set', turnMs };
}

export function start(turn: Turn, now: number): Turn {
	return { phase: 'running', turnMs: turn.turnMs, endsAt: now + turn.turnMs };
}

export function remainingMs(turn: Turn, now: number): number {
	switch (turn.phase) {
		case 'set':
			return turn.turnMs;
		case 'running':
			return Math.max(0, turn.endsAt - now);
		case 'paused':
			return turn.remainingMs;
		case 'timeUp':
			return 0;
	}
}

export function pause(turn: Turn, now: number): Turn {
	if (turn.phase !== 'running') return turn;

	return { phase: 'paused', turnMs: turn.turnMs, remainingMs: remainingMs(turn, now) };
}

export function resume(turn: Turn, now: number): Turn {
	if (turn.phase !== 'paused') return turn;

	return { phase: 'running', turnMs: turn.turnMs, endsAt: now + turn.remainingMs };
}

/** Moves a running turn to timeUp once its end has passed; anything else is unchanged. */
export function tick(turn: Turn, now: number): Turn {
	if (turn.phase === 'running' && now >= turn.endsAt) {
		return { phase: 'timeUp', turnMs: turn.turnMs };
	}

	return turn;
}

/** Ends the turn and returns to Set, keeping the turn length. */
export function reset(turn: Turn): Turn {
	return setTurn(turn.turnMs);
}
