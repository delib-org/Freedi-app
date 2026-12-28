/**
 * The name a new subscription starts with: the account's own (a signed-in teacher), else
 * none. A name typed on this phone is NOT copied: a phone may have changed hands, so in each
 * new lesson the student confirms it in the name form first (Trello blAOdcXq).
 */
export function resolveSubscriptionName(
	user: { displayName?: string | null } | null | undefined,
): string {
	return user?.displayName?.trim() ?? '';
}
