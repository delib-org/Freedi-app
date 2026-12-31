import { PlatformApp } from '@freedi/shared-types';
import type { BadgeVariant } from '../components/Badge';

/** One name and one colour per app, everywhere in the console. */
export const APP_LABELS: Record<PlatformApp, string> = {
	[PlatformApp.main]: 'Main',
	[PlatformApp.massConsensus]: 'Mass Consensus',
	[PlatformApp.sign]: 'Sign',
	[PlatformApp.join]: 'Join',
	[PlatformApp.class]: 'Class',
	[PlatformApp.agora]: 'Agora',
	[PlatformApp.odyssey]: 'Odyssey',
	[PlatformApp.tables]: 'Tables',
	[PlatformApp.studio]: 'Studio',
	[PlatformApp.flow]: 'Flow',
	[PlatformApp.timer]: 'Timer',
	[PlatformApp.qr]: 'QR',
};

/** Chart colours: SVG series take a value, not a CSS class. */
export const APP_COLORS: Record<PlatformApp, string> = {
	[PlatformApp.main]: '#3B82F6',
	[PlatformApp.massConsensus]: '#14B8A6',
	[PlatformApp.sign]: '#8B5CF6',
	[PlatformApp.join]: '#EC4899',
	[PlatformApp.class]: '#F97316',
	[PlatformApp.agora]: '#6366F1',
	[PlatformApp.odyssey]: '#06B6D4',
	[PlatformApp.tables]: '#84CC16',
	[PlatformApp.studio]: '#EF4444',
	[PlatformApp.flow]: '#F59E0B',
	[PlatformApp.timer]: '#0EA5E9',
	[PlatformApp.qr]: '#10B981',
};

export const APP_BADGES: Record<PlatformApp, BadgeVariant> = {
	[PlatformApp.main]: 'blue',
	[PlatformApp.massConsensus]: 'teal',
	[PlatformApp.sign]: 'violet',
	[PlatformApp.join]: 'rose',
	[PlatformApp.class]: 'amber',
	[PlatformApp.agora]: 'violet',
	[PlatformApp.odyssey]: 'blue',
	[PlatformApp.tables]: 'emerald',
	[PlatformApp.studio]: 'rose',
	[PlatformApp.flow]: 'amber',
	[PlatformApp.timer]: 'gray',
	[PlatformApp.qr]: 'gray',
};

const APPS = new Set<string>(Object.values(PlatformApp));

export function isPlatformApp(value: unknown): value is PlatformApp {
	return typeof value === 'string' && APPS.has(value);
}
