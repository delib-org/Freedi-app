import { useEffect } from 'react';
import { isRouteErrorResponse, useRouteError } from 'react-router';
import cableDog from '@/assets/images/CableDog.png';
import { useTranslation } from '@/controllers/hooks/useTranslation';
import { logError } from '@/utils/errorHandling';
import {
	isFirestoreAssertionError,
	recordIndexedDBError,
} from '@/utils/firestorePersistenceFallback';
import { Button } from '@/view/components/atomic/atoms/Button';
import Page404 from '@/view/pages/page404/Page404';
import styles from './ErrorPage.module.scss';
import WallSocket from './WallSocket';

const HTTP_NOT_FOUND = 404;

function getErrorDetails(error: unknown): string {
	if (isRouteErrorResponse(error)) return `${error.status} ${error.statusText}`.trim();
	if (error instanceof Error) return error.message;

	return typeof error === 'string' ? error : '';
}

/** What the router shows: the 404 page for an unknown address, else the crash screen. */
export default function ErrorPage() {
	const error = useRouteError();
	// The catch-all route renders this page with no error at all: the router gives null.
	const isUnknownAddress =
		error === null ||
		error === undefined ||
		(isRouteErrorResponse(error) && error.status === HTTP_NOT_FOUND);

	return isUnknownAddress ? <Page404 /> : <CrashScreen error={error} />;
}

function CrashScreen({ error }: { error: unknown }) {
	const { t } = useTranslation();
	const isAssertion = isFirestoreAssertionError(error);
	const details = getErrorDetails(error);

	useEffect(() => {
		logError(error, { operation: 'ErrorPage.routeError', metadata: { isAssertion } });
		// Errors caught by the router never reach the global IndexedDB handler. Only
		// a fresh load recovers the Firestore SDK, and it must skip the saved cache.
		if (isAssertion) recordIndexedDBError();
	}, [error, isAssertion]);

	return (
		<main className={styles.errorPage}>
			<div className={styles.errorPage__content}>
				<div className={styles.errorPage__scene} aria-hidden="true">
					<img className={styles.errorPage__dog} src={cableDog} alt="" />
					<WallSocket className={styles.errorPage__socket} />
				</div>

				<div role="alert">
					<h1 className={styles.errorPage__title}>{t('Oops, something came unplugged')}</h1>
					<p className={styles.errorPage__hint}>
						{t("It's not you, it's us. Refreshing the page usually plugs it back in.")}
					</p>
				</div>

				<div className={styles.errorPage__actions}>
					<Button
						text={t('Refresh Page')}
						variant="primary"
						size="large"
						onClick={() => window.location.reload()}
					/>
					{/* A full load, not a router link: after a crash the running app may be broken. */}
					<a className={styles.errorPage__home} href="/home">
						{t('Take me home')}
					</a>
				</div>

				{details && (
					<details className={`disclosure ${styles.errorPage__details}`}>
						<summary className="disclosure__summary">{t('Technical details')}</summary>
						<pre className={styles.errorPage__detailsText} dir="ltr">
							{details}
						</pre>
					</details>
				)}
			</div>
		</main>
	);
}
