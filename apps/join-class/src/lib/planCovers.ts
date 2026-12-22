import type { ClassPlan } from '@freedi/shared-types';

/**
 * The AI pictures of the teacher's plans, by plan id, for the cards that show a plan's cover
 * without holding the plan doc (a game card of the home). Filled by the library listener; read
 * only on teacher screens, so no student ever loads one.
 */

let urls = new Map<string, string>();

export function setPlanCovers(plans: readonly Pick<ClassPlan, 'planId' | 'coverUrl'>[]): void {
	urls = new Map(
		plans.flatMap((plan) => (plan.coverUrl ? [[plan.planId, plan.coverUrl] as const] : [])),
	);
}

/** The picture of a plan's cover, or undefined when it has none (the drawn cover shows). */
export function coverUrlOfPlan(planId: string): string | undefined {
	return urls.get(planId);
}
