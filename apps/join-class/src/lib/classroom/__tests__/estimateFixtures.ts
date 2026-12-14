import { impactTextKey } from '@freedi/shared-types';
import type { ImpactEstimate, ImpactEstimateSettings } from '@freedi/shared-types';

/** Test fixtures of the impact estimate: one proposal text and its ready estimate. */

export const PROPOSAL_TEXT = 'להוריד את המע״מ על מזון בסיסי';

export const ON: ImpactEstimateSettings = {
	enabled: true,
	packId: 'cost-of-living',
	showToClassmates: false,
};
export const ON_FOR_CLASS: ImpactEstimateSettings = { ...ON, showToClassmates: true };
export const OFF: ImpactEstimateSettings = { ...ON_FOR_CLASS, enabled: false };

export function estimateOf(patch: Partial<ImpactEstimate> = {}): ImpactEstimate {
	return {
		proposalId: 'p1',
		mainId: 'm1',
		authorId: 'author',
		status: 'ready',
		textKey: impactTextKey(PROPOSAL_TEXT),
		createdAt: 1,
		lastUpdate: 1,
		kind: 'model',
		packId: 'cost-of-living',
		modelVersion: '0.1',
		cardId: 'vat',
		restatement: 'ביטול המע״מ על מוצרי מזון בסיסיים',
		linePersonal: 'משפחה חוסכת כמה מאות שקלים בשנה.',
		lineCollective: 'המדינה מאבדת הכנסה ממסים.',
		personal: {
			title: 'מה זה משנה למשפחה',
			headline: '300 עד 600 ₪ בשנה',
			sentences: ['חיסכון קטן.'],
		},
		collective: { title: 'אם המדינה תעשה זאת', sentences: ['פחות הכנסות ממסים.'] },
		whoPays: { title: 'מי משלם', rows: [{ who: 'המדינה', text: 'פחות הכנסות' }] },
		reasoning: 'המחיר יורד, ולכן ההכנסות יורדות.',
		mainAssumption: 'החנויות מעבירות את כל ההנחה לקונים.',
		gaps: ['ההערכה לא בודקת מה יקוצץ במקום.'],
		disputed: false,
		...patch,
	};
}
