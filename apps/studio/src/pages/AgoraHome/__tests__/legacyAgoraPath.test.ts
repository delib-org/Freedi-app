import { describe, expect, it } from 'vitest';
import { legacyAgoraPath } from '../legacyAgoraPath';

describe('legacyAgoraPath', () => {
	it.each([
		['/admin/agora', '/admin/schools'],
		['/admin/agora/', '/admin/schools'],
		['/admin/agora/requests', '/admin/schools/requests'],
		['/admin/agora/requests/r1', '/admin/schools/requests/r1'],
		['/admin/agora/schools/s1', '/admin/schools/s1'],
		['/admin/agora/teachers/s1/u1', '/admin/schools/teachers/s1/u1'],
		['/admin/agora/classes/c1', '/admin/schools/classes/c1'],
		['/agora', '/schools'],
		['/agora/mine', '/schools/mine'],
		['/agora/requests/r1', '/schools/requests/r1'],
		['/agora/classes/c1', '/schools/classes/c1'],
	])('sends %s to %s', (from, to) => {
		expect(legacyAgoraPath(from)).toBe(to);
	});

	it('sends the removed student pages to the list', () => {
		expect(legacyAgoraPath('/admin/agora/students/m1')).toBe('/admin/schools');
		expect(legacyAgoraPath('/agora/students/m1')).toBe('/schools');
	});
});
