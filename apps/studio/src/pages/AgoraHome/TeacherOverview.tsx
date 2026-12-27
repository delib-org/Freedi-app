import { useOwnDashboard } from '@/db/agoraTeacher';
import ClassesTable from '../AdminAgora/sections/ClassesTable';
import { LoadError, Loading } from '../AdminAgora/sections/LoadState';

/** A teacher's own classes. Teaching them happens in WizCol Class, one button away. */
export default function TeacherOverview() {
	const { data, loading, error, refresh } = useOwnDashboard();

	if (error) return <LoadError error={error} onRetry={refresh} />;
	if (loading) return <Loading />;
	if (!data) return null;

	return <ClassesTable rows={data.classes} />;
}
