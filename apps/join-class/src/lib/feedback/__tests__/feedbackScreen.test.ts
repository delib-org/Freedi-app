import { describe, expect, it } from 'vitest';
import { feedbackScreenOf } from '../feedbackScreen';

describe('feedbackScreenOf', () => {
	it.each([
		['/', { screen: 'door', path: '/' }],
		['/login', { screen: 'login', path: '/login' }],
		['/t', { screen: 'teacher.home', path: '/t' }],
		['/t/plans/p1', { screen: 'teacher.plan', path: '/t/plans/p1' }],
		['/t/plans/p1/games/g1', { screen: 'teacher.planGame', path: '/t/plans/p1/games/g1' }],
		['/t/classes/c1', { screen: 'teacher.class', path: '/t/classes/c1' }],
		['/t/L1', { screen: 'teacher.console', path: '/t/L1', statementId: 'L1' }],
		['/t/L1/plan', { screen: 'teacher.gamePlan', path: '/t/L1/plan', statementId: 'L1' }],
		['/t/L1/table/3', { screen: 'teacher.table', path: '/t/L1/table/3', statementId: 'L1' }],
		['/m/L1', { screen: 'student.vote', path: '/m/L1', statementId: 'L1' }],
	])('%s', (path, expected) => {
		expect(feedbackScreenOf(path, 'vote')).toEqual(expected);
	});

	it.each([
		['/seat/abc123', '/seat/:seatCode'],
		['/c/123456', '/c/:code'],
	])('never sends the code in %s', (path, sent) => {
		expect(feedbackScreenOf(path, 'loading').path).toBe(sent);
	});
});
