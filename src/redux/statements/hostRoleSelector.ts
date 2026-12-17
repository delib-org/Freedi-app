import { isContainer, Role } from '@freedi/shared-types';
import { isAdminRole } from '@/helpers/entryVerdict';
import { statementSelector, statementSubscriptionSelector } from './statementsSlice';

type StatementsRoot = Parameters<ReturnType<typeof statementSelector>>[0];

/** Levels walked up from an item before giving up, so a damaged tree cannot loop. */
const MAX_LEVELS_TO_CONTAINER = 10;

/**
 * The signed-in person's role on a statement, as the database rules see it.
 * A space or a question answers with the person's own record on it. An answer, a
 * message or a paragraph has no host records: its hosts are those of any level
 * above it up to the nearest question or space, and those of the top.
 */
export const hostRoleSelector =
	(statementId: string | undefined) =>
	(state: StatementsRoot): Role | undefined => {
		const roleOn = (id: string | undefined): Role | undefined =>
			statementSubscriptionSelector(id)(state)?.role;

		const ownRole = roleOn(statementId);
		const statement = statementSelector(statementId)(state);
		if (!statement || isAdminRole(ownRole) || isContainer(statement)) return ownRole;

		let level: typeof statement | undefined = statement;
		for (let hops = 0; level && !isContainer(level) && hops < MAX_LEVELS_TO_CONTAINER; hops++) {
			if (isAdminRole(roleOn(level.parentId))) return Role.admin;
			level = statementSelector(level.parentId)(state);
		}

		return isAdminRole(roleOn(statement.topParentId)) ? Role.admin : ownRole;
	};
