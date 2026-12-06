import type { FC } from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import { useTranslation } from '@freedi/shared-i18n/react';
import { useOrg } from './OrgContext';

/**
 * Wraps every `/orgs/:orgId/...` screen: someone who is not a member of that
 * organization (and not a system admin) goes to the organization picker instead
 * of seeing an empty screen and a row of permission errors.
 */
const OrgMemberGate: FC = () => {
	const { t } = useTranslation();
	const { loading, isSystemAdmin, currentRole } = useOrg();

	if (loading) return <div className="studio-loading">{t('Loading…')}</div>;
	if (!isSystemAdmin && !currentRole) return <Navigate to="/orgs" replace />;

	return <Outlet />;
};

export default OrgMemberGate;
