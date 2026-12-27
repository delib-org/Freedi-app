/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

interface ImportMetaEnv {
	readonly VITE_FIREBASE_API_KEY: string;
	readonly VITE_FIREBASE_AUTH_DOMAIN: string;
	readonly VITE_FIREBASE_PROJECT_ID: string;
	readonly VITE_FIREBASE_STORAGE_BUCKET: string;
	readonly VITE_FIREBASE_MESSAGING_SENDER_ID: string;
	readonly VITE_FIREBASE_APP_ID: string;
	readonly VITE_FIREBASE_MEASUREMENT_ID: string;
	/** Web-push certificate of the project (optional: FCM's default key is used without it). */
	readonly VITE_FIREBASE_VAPID_KEY?: string;
}

/** The number of this release (vite-plugin-app-version.ts). */
declare const __CLASS_VERSION__: string;

interface ImportMeta {
	readonly env: ImportMetaEnv;
}
