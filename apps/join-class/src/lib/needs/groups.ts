import type { ClassNeedsGame, ClassTable, GameGroup } from '@freedi/shared-types';
import type { RosterSubscription } from '../classroom/rosterPrivacy';
import { t } from '../i18n';

/** Pure: a group's name and people. The game doc says which groups there are, the table who sits in one. */

const NAME_SEPARATOR = '|';

/** The group's name in this screen's language; the names stand in one order in every language. */
export function groupName(nameIndex: number): string {
	const names = t('needs.group.names').split(NAME_SEPARATOR);

	return names[nameIndex % names.length];
}

export function groupOf(
	game: Pick<ClassNeedsGame, 'groups'> | null,
	tableId: string | undefined,
): GameGroup | null {
	return game?.groups.find((group) => group.tableId === tableId) ?? null;
}

export interface GroupMember {
	uid: string;
	name: string;
	isMe: boolean;
}

/** In the order they speak. */
export function membersOf(
	table: ClassTable | null,
	subs: readonly RosterSubscription[],
	myUid?: string,
): GroupMember[] {
	const names = new Map(subs.map((sub) => [sub.userId, sub.user?.displayName?.trim()]));

	return (table?.memberUids ?? []).map((uid) => ({
		uid,
		name: names.get(uid) || t('table.unnamed'),
		isMe: uid === myUid,
	}));
}
