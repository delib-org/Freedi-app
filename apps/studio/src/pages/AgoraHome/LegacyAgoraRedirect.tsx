import { Navigate, useLocation } from 'react-router-dom';
import { legacyAgoraPath } from './legacyAgoraPath';

/** `/agora/*` and `/admin/agora/*` — sends an old address to its new page, query included. */
export default function LegacyAgoraRedirect() {
	const { pathname, search, hash } = useLocation();

	return <Navigate to={`${legacyAgoraPath(pathname)}${search}${hash}`} replace />;
}
