import type { CallableRequest } from 'firebase-functions/v2/https';
import type { ClassNeedsStudentRequest } from '@freedi/shared-types';
import { RATE_BUDGETS } from '../../../config/rateBudgets';
import { enforceClassRateLimit } from '../../classroomRateLimit';
import { enforceJoinCap } from '../fn_classNeedsStudent';

jest.mock('../../classroomRateLimit', () => ({ enforceClassRateLimit: jest.fn() }));

const request = (action: string): CallableRequest<ClassNeedsStudentRequest> =>
	({ data: { action, mainId: 'm1' } }) as unknown as CallableRequest<ClassNeedsStudentRequest>;

describe('tries at a group code', () => {
	it('spend a small budget of their own, per student and game', async () => {
		const join = request('joinGroup');
		await enforceJoinCap(join, 'u1');
		expect(enforceClassRateLimit).toHaveBeenCalledWith(
			join,
			RATE_BUDGETS.classNeedsJoinGroup,
			'u1',
			'm1',
			'mainId',
		);
		expect(RATE_BUDGETS.classNeedsJoinGroup.perUidPerHour).toBeLessThanOrEqual(30);
		expect(RATE_BUDGETS.classNeedsJoinGroup.failClosed).toBe(true);
	});

	it.each(['openGroup', 'leaveGroup', 'sendNeed'])('are not spent by %s', async (action) => {
		await enforceJoinCap(request(action), 'u1');
		expect(enforceClassRateLimit).not.toHaveBeenCalled();
	});
});
