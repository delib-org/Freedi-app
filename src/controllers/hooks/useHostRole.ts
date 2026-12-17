import { Role } from '@freedi/shared-types';
import { useAppSelector } from '@/controllers/hooks/reduxHooks';
import { hostRoleSelector } from '@/redux/statements/hostRoleSelector';

/** The signed-in person's role on a statement, counting the hosts above an answer or a message. */
export function useHostRole(statementId: string | undefined): Role | undefined {
	return useAppSelector(hostRoleSelector(statementId));
}
