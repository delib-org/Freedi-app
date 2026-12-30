import { t } from '@/lib/i18n';
import { groupProposals } from './groupProposals';
import { checkCounts } from './teacherCheck';

/** The bar's status line while the class waits for her. Apart: its words are the teacher's only. */
export function checkStatus(): string {
	const all = groupProposals.all;
	const { n, k } = all ? checkCounts(all) : { n: '…', k: '…' };

	return t('needs.status.to_read', { n, k });
}
