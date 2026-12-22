import type { ClassNeedsTeacherRequest } from '@freedi/shared-types';
import { t } from '@/lib/i18n';
import { isBusy } from '../consoleState';
import { MOVE_KEY, press } from './gameActions';

/** What the teacher does to the class's needs: new ones, her own pick, and small changes. */

const REVIEW_KEY = 'needs:review';

export const isChangingNeeds = (): boolean => isBusy(REVIEW_KEY);

const change = (labelKey: string, req: ClassNeedsTeacherRequest): Promise<boolean> =>
	press(REVIEW_KEY, t(labelKey), req);
const move = (labelKey: string, req: ClassNeedsTeacherRequest): Promise<boolean> =>
	press(MOVE_KEY, t(labelKey), req);

export const editNeed = (mainId: string, needId: string, text: string): Promise<boolean> =>
	change('needs.review.save', { action: 'editNeed', mainId, needId, text });

export const splitNeed = (mainId: string, rawNeedId: string): Promise<boolean> =>
	change('needs.review.split', { action: 'splitNeed', mainId, rawNeedId });

export const mixAgain = (mainId: string): Promise<boolean> =>
	move('needs.mix.again', { action: 'mixAgain', mainId });

export const writeMore = (mainId: string): Promise<boolean> =>
	move('needs.mix.write_more', { action: 'writeMore', mainId });

export const pickNeedsByHand = (mainId: string, rawNeedIds: string[]): Promise<boolean> =>
	move('needs.mix.by_hand', { action: 'pickNeedsByHand', mainId, rawNeedIds });
