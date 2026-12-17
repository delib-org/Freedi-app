import { notificationService } from '@/services/notificationService';
import { isIOS, isInstalledPWA } from '@/services/platformService';

export type PushState = 'granted' | 'default' | 'denied' | 'ios-install' | 'unsupported';

/** What the device can do about push right now (decides the line under the boxes). */
export function detectPushState(): PushState {
	const permission = notificationService.safeGetPermission();
	if (permission === 'granted') return 'granted';
	if (isIOS() && !isInstalledPWA()) return 'ios-install';
	if (permission === 'unsupported' || !notificationService.isSupported()) return 'unsupported';
	if (permission === 'denied') return 'denied';

	return 'default';
}
