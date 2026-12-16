/** Public home of WizCol Class; CLASS_APP_URL overrides it */
export const CLASS_DEFAULT_APP_URL = 'https://class.wizcol.com';

/** Class's teacher home. Signing in there claims a pending email invitation. */
const TEACHER_HOME_PATH = '/t';
/** Class's teacher sign-up form (docs/ia/join-class-teacher-signup.md) */
const ACCESS_REQUEST_PATH = '/teach/request';

function classUrl(path: string): string {
	const base = process.env.CLASS_APP_URL || CLASS_DEFAULT_APP_URL;

	return `${base.replace(/\/+$/, '')}${path}`;
}

export function classTeacherHomeUrl(): string {
	return classUrl(TEACHER_HOME_PATH);
}

/** The sign-up form, with the school fixed when the request named one */
export function classAccessRequestUrl(schoolId?: string): string {
	return classUrl(
		schoolId
			? `${ACCESS_REQUEST_PATH}?school=${encodeURIComponent(schoolId)}`
			: ACCESS_REQUEST_PATH,
	);
}
