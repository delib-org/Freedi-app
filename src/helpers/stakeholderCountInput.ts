/**
 * What a person typed into a "Number of stakeholders" field, as a count:
 * a whole number from 1. Empty, 0, negative or not a number mean "no number"
 * (the field is optional, so none of these is an error).
 */
export function parseStakeholderCount(text: string): number | undefined {
	const value = parseInt(text, 10);

	return isNaN(value) || value <= 0 ? undefined : value;
}
