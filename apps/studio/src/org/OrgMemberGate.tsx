import { useRef, type FC } from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import { useTranslation } from '@freedi/shared-i18n/react';
import { useOrg } from './OrgContext';

/**
 * Wraps every `/orgs/:orgId/...` screen: someone who is not a member of that
 * organization (and not a system admin) goes to the organization picker instead
 * of seeing an empty screen and a row of permission errors.
 *
 * Once membership of this organization is confirmed, a later refresh of the
 * org data (`loading` true again) keeps the screen mounted. Swapping it for
 * "Loading…" would throw away whatever the person was typing and read as the
 * app reloading under them (Trello 6BPNqiLU).
 */
const OrgMemberGate: FC = () => {
	const { t } = useTranslation();
	const { loading, isSystemAdmin, currentRole, currentOrgId } = useOrg();
	const confirmedOrgId = useRef<string | null>(null);
	const allowed = isSystemAdmin || Boolean(currentRole);

	if (!loading && allowed && currentOrgId) confirmedOrgId.current = currentOrgId;

	if (loading) {
		if (currentOrgId && confirmedOrgId.current === currentOrgId) {
			return <Outlet />;
		}

		return <div className="studio-loading">{t('Loading…')}</div>;
	}
	if (!allowed) return <Navigate to="/orgs" replace />;

	return <Outlet />;
};

export default OrgMemberGate;
