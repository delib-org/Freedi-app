import { useMatch } from 'react-router-dom';
import { useTranslation } from '@freedi/shared-i18n/react';
import { useOrg } from '@/org/OrgContext';
import { ownSchoolsLabel, useAgoraAccess } from '../AgoraHome/useAgoraAccess';
import { useGrace } from '../_shared/useGrace';

/** The system admin's schools. */
export const ADMIN_SCHOOLS_BASE = '/admin/schools';
/** A teacher's or regional coordinator's own schools and classes. */
export const PERSONAL_SCHOOLS_BASE = '/schools';

export interface AgoraDetailAccess {
	/** `/admin/schools` or `/schools`, by the URL the page is mounted at. */
	base: string;
	/** True under `/admin/schools`. */
	inAdminTree: boolean;
	/** The first crumb's label. */
	rootLabel: string;
	/**
	 * May the page fetch? Under `/admin/schools` only a system admin; under
	 * `/schools` anyone signed in, because the callable decides what each caller
	 * may read and answers permission-denied otherwise.
	 */
	enabled: boolean;
	/** The admin tree was opened by someone who is not a system admin. */
	denied: boolean;
}

/**
 * The teacher and class pages serve two trees. This is the one place
 * that says which, so a page never repeats the admin-only gate or hardcodes
 * a link base.
 */
export function useAgoraDetailAccess(): AgoraDetailAccess {
	const { t } = useTranslation();
	const { isSystemAdmin, loading } = useOrg();
	const inAdminTree = useMatch('/admin/*') !== null;
	const access = useAgoraAccess(!inAdminTree);
	const denied = useGrace(inAdminTree && !loading && !isSystemAdmin);

	return {
		base: inAdminTree ? ADMIN_SCHOOLS_BASE : PERSONAL_SCHOOLS_BASE,
		inAdminTree,
		rootLabel: inAdminTree ? t('Schools') : t(ownSchoolsLabel(access)),
		enabled: inAdminTree ? isSystemAdmin : true,
		denied,
	};
}
