import { tableNumberOf } from '@/lib/classroom/c3Logic';
import { classState } from '@/lib/classroom/classState';
import { t } from '@/lib/i18n';
import { membersOf } from '@/lib/needs/groups';

/** "Table 3: Dana, Ron", for the teacher's own screen; null when the table is not known. */
export function tableWithMembers(tableId: string | null): string | null {
	const n = tableNumberOf(tableId ?? undefined);
	if (n === null) return null;
	const label = t('table.number', { n });
	const table = classState.tables.find((other) => other.tableId === tableId);
	if (!table || !classState.rosterLoaded) return label;
	const names = [
		...membersOf(table, classState.roster).map(({ name }) => name),
		...(table.noDeviceMembers ?? []).map(({ name }) => name),
	];

	return names.length > 0 ? `${label}: ${names.join(', ')}` : label;
}
