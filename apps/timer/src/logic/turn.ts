/**
 * The turn as a state machine. Time left is always derived from an end
 * timestamp, never from counted ticks: a phone that throttles the page, or a
 * tab that comes back from the background, still shows the true time.
 */

export type Turn =
	| { state: 'set'; turnMs: number }
	| { state: 'running'; turnMs: number; endsAt: number }
	| { state: 'paused'; turnMs: number; remainingMs: number }
	| { state: 'timeUp'; turnMs: number };

export function setTurn(turnMs: number): Turn {
	return { state: 'set', turnMs };
}

export function start(turn: Turn, now: number): Turn {
	return { state: 'running', turnMs: turn.turnMs, endsAt: now + turn.turnMs };
}

export function remainingMs(turn: Turn, now: number): number {
	switch (turn.state) {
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
	if (turn.state !== 'running') return turn;

	return { state: 'paused', turnMs: turn.turnMs, remainingMs: remainingMs(turn, now) };
}

export function resume(turn: Turn, now: number): Turn {
	if (turn.state !== 'paused') return turn;

	return { state: 'running', turnMs: turn.turnMs, endsAt: now + turn.remainingMs };
}

/** Moves a running turn to timeUp once its end has passed; anything else is unchanged. */
export function tick(turn: Turn, now: number): Turn {
	if (turn.state === 'running' && now >= turn.endsAt) {
		return { state: 'timeUp', turnMs: turn.turnMs };
	}

	return turn;
}

/** Ends the turn and returns to Set, keeping the turn length. */
export function reset(turn: Turn): Turn {
	return setTurn(turn.turnMs);
}
