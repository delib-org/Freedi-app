import { useEffect } from 'react';
import { useRouteError } from 'react-router';
import { useTranslation } from '@/controllers/hooks/useTranslation';
import { logError } from '@/utils/errorHandling';
import {
	isFirestoreAssertionError,
	recordIndexedDBError,
} from '@/utils/firestorePersistenceFallback';
import { Button } from '@/view/components/atomic/atoms/Button';

export default function ErrorPage() {
	const error = useRouteError();
	const { t } = useTranslation();
	const isAssertion = isFirestoreAssertionError(error);

	useEffect(() => {
		logError(error, { operation: 'ErrorPage.routeError', metadata: { isAssertion } });
		// Errors caught by the router never reach the global IndexedDB handler. Only
		// a fresh load recovers the Firestore SDK, and it must skip the saved cache.
		if (isAssertion) recordIndexedDBError();
	}, [error, isAssertion]);

	return (
		<div id="error-page" role="alert">
			<h1>Oops!</h1>
			<p>{t('Something went wrong. Please try again.')}</p>
			{!isAssertion && (
				<p>
					<i>{(error as Error)?.message || (error as { statusText?: string })?.statusText}</i>
				</p>
			)}
			<Button text={t('Refresh Page')} variant="primary" onClick={() => window.location.reload()} />
		</div>
	);
}
