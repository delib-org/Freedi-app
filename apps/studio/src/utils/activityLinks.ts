import { CLASS_APP_URL, TABLES_APP_URL } from '@/config';

/**
 * Where an activity lives in the apps Studio does not build URLs for through
 * `activityUrlResolver`: Tables registrations and Class lessons. Pure; the base
 * URLs come from `config.ts` and can be passed in for tests.
 *
 *   Tables  host `/host/sessions/:id` · participant `/sessions/:id`
 *   Class   teacher `/t/:mid` · student `/m/:mid` · a teacher's lesson plans `/t`
 */

export interface ActivityLinkPair {
	/** The screen the person running the activity uses. */
	admin: string;
	/** The link participants are given. */
	participant: string;
}

function join(base: string, path: string): string {
	return `${base.replace(/\/+$/, '')}${path}`;
}

export function tablesLinks(
	tableAssignmentId: string,
	base: string = TABLES_APP_URL,
): ActivityLinkPair {
	const id = encodeURIComponent(tableAssignmentId);

	return {
		admin: join(base, `/host/sessions/${id}`),
		participant: join(base, `/sessions/${id}`),
	};
}

/** A teacher's lesson plans in Class, where lessons with their classes start. */
export function classHomeUrl(base: string = CLASS_APP_URL): string {
	return join(base, '/t');
}

export function classLinks(lessonId: string, base: string = CLASS_APP_URL): ActivityLinkPair {
	const id = encodeURIComponent(lessonId);

	return {
		admin: join(base, `/t/${id}`),
		participant: join(base, `/m/${id}`),
	};
}
