import m from 'mithril';
import type { TableAssignment } from '@freedi/shared-types';
import { t } from '@/lib/i18n';
import { canReadExplanation } from '@/logic/explanation';
import { participantScreenPath } from '@/paths';

/** "Read the explanation again": one tap from a registered person's own screen; nothing when the host set no page. */
export const ExplanationLink: m.Component<{
	session: Pick<TableAssignment, 'settings' | 'status' | 'tableAssignmentId'>;
}> = {
	view({ attrs }) {
		const { session } = attrs;

		return canReadExplanation(session, true)
			? m(
					m.route.Link,
					{
						href: participantScreenPath(session.tableAssignmentId, 'explanation'),
						class: 'btn btn--text explanation-link',
					},
					t('tableAssignment.explanation.reopen'),
				)
			: null;
	},
};
