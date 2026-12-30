import { classState } from './classState';

/**
 * This phone's student went on elsewhere. Its screens still close and write what waited:
 * nothing more is saved from here (the server does not count it either).
 */
export const isSeatMoved = (): boolean =>
	typeof classState.mySubscription?.seatMovedAt === 'number';
