import type { AppFeedbackRequest, AppFeedbackResponse } from '@freedi/shared-types';
import { functions, httpsCallable } from '@/lib/firebase';
import { getLang } from '@/lib/i18n';
import { captureException } from '@/lib/sentry';
import { getCustomDisplayName } from '@/lib/store';
import { ensureUser, isGoogleSignedIn } from '@/lib/user';
import { problemOfError } from './feedbackDraft';
import type { FeedbackDraft, FeedbackProblem } from './feedbackDraft';
import type { FeedbackScreen } from './feedbackScreen';

const USER_AGENT_MAX = 300;
const NAME_MAX = 300;

/** The server reads the account and the lesson itself; this is only what it cannot know. */
function contextOf(screen: FeedbackScreen): AppFeedbackRequest['context'] {
	const name = isGoogleSignedIn() ? null : getCustomDisplayName();

	return {
		...screen,
		...(name ? { screenUserName: name.slice(0, NAME_MAX) } : {}),
		userAgent: navigator.userAgent.slice(0, USER_AGENT_MAX),
		viewport: `${window.innerWidth}x${window.innerHeight}`,
		language: getLang(),
		appVersion: (import.meta.env.VITE_APP_VERSION as string | undefined) || 'unknown',
	};
}

/** Empty fields are left out: the server refuses an empty email or name. */
function filled(draft: FeedbackDraft): Pick<AppFeedbackRequest, 'email' | 'phone' | 'firstName'> {
	const email = draft.email.trim();
	const phone = draft.phone.trim();
	const firstName = draft.firstName.trim();

	return {
		...(email ? { email } : {}),
		...(phone ? { phone } : {}),
		...(firstName ? { firstName } : {}),
	};
}

/** Sends the feedback; answers the problem when it did not go, null when it did. */
export async function sendFeedback(
	draft: FeedbackDraft,
	screen: FeedbackScreen,
): Promise<FeedbackProblem | null> {
	if (navigator.onLine === false) return 'offline';
	try {
		// The front door has no user yet; the callable needs one.
		await ensureUser();
		const submit = httpsCallable<AppFeedbackRequest, AppFeedbackResponse>(
			functions,
			'submitAppFeedback',
		);
		await submit({
			app: 'class',
			message: draft.message.trim(),
			...filled(draft),
			context: contextOf(screen),
		});

		return null;
	} catch (error) {
		const problem = problemOfError(error);
		if (problem === 'generic') captureException(error, { operation: 'feedback.sendFeedback' });

		return problem;
	}
}
