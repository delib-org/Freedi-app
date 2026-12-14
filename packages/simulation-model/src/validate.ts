import { listIdentifiers } from './expression';
import { FORMATTERS } from './formatters';
import { listPlaceholders, TEXT_PLACEHOLDERS } from './template';
import { PackValidation } from './types';

/**
 * Structural check of a pack and its cards, in plain TypeScript. It takes
 * `unknown` on purpose: the data comes from JSON files.
 */

type Json = Record<string, unknown>;

const STATUSES: readonly string[] = ['sourced', 'partial', 'assumption', 'disputed'];
const FORBIDDEN_DASHES = /[–—]/;
const PARAMETER_PREFIX = 'p.';

const isObject = (value: unknown): value is Json =>
	typeof value === 'object' && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '';
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isTextList = (value: unknown): value is string[] => Array.isArray(value) && value.every(isText);

/** Every string anywhere inside a JSON value. */
export function collectStrings(value: unknown): string[] {
	if (typeof value === 'string') return [value];
	if (Array.isArray(value)) return value.flatMap(collectStrings);
	if (isObject(value)) return Object.values(value).flatMap(collectStrings);

	return [];
}

class Checker {
	readonly errors: string[] = [];

	constructor(private readonly where: string) {}

	fail(message: string): void {
		this.errors.push(`${this.where}: ${message}`);
	}

	texts(source: Json, keys: string[]): void {
		keys.forEach((key) => {
			if (!isText(source[key])) this.fail(`"${key}" must be a non-empty text`);
		});
	}

	/** Parses an expression and reports names it reads that are not in `known`. */
	expression(expression: unknown, known: ReadonlySet<string>, label: string): void {
		if (!isText(expression)) return this.fail(`${label} must be an expression`);
		try {
			listIdentifiers(expression)
				.filter((name) => !known.has(name))
				.forEach((name) => this.fail(`${label} reads unknown name "${name}"`));
		} catch (error) {
			this.fail(`${label}: ${error instanceof Error ? error.message : String(error)}`);
		}
	}

	template(template: unknown, known: ReadonlySet<string>, label: string, allowTexts: boolean): void {
		if (!isText(template)) return this.fail(`${label} must be a non-empty text`);
		for (const placeholder of listPlaceholders(template)) {
			if (placeholder.textName !== undefined) {
				if (!allowTexts || !TEXT_PLACEHOLDERS.includes(placeholder.textName)) {
					this.fail(`${label} has unknown placeholder "{${placeholder.raw}}"`);
				}
			} else if (!Object.prototype.hasOwnProperty.call(FORMATTERS, placeholder.format ?? '')) {
				this.fail(`${label} has unknown format "${placeholder.format}"`);
			} else {
				this.expression(placeholder.expression, known, `${label} {${placeholder.raw}}`);
			}
		}
	}
}

function checkParameters(check: Checker, parameters: unknown): string[] {
	if (!isObject(parameters) || Object.keys(parameters).length === 0) {
		check.fail('"parameters" must be a non-empty object');

		return [];
	}
	for (const [name, parameter] of Object.entries(parameters)) {
		if (!isObject(parameter)) {
			check.fail(`parameter "${name}" must be an object`);
			continue;
		}
		const { value, low, high } = parameter;
		if (!isNumber(value) || !isNumber(low) || !isNumber(high)) {
			check.fail(`parameter "${name}" needs numeric value, low and high`);
		} else if (low > value || value > high) {
			check.fail(`parameter "${name}" must satisfy low <= value <= high`);
		}
		if (!isText(parameter.unit) || !isText(parameter.description) || !isText(parameter.source)) {
			check.fail(`parameter "${name}" needs unit, description and source`);
		}
		if (typeof parameter.status !== 'string' || !STATUSES.includes(parameter.status)) {
			check.fail(`parameter "${name}" has an invalid status`);
		}
	}

	return Object.keys(parameters);
}

function checkOutputs(check: Checker, outputs: unknown, known: Set<string>): void {
	if (!Array.isArray(outputs) || outputs.length === 0) return check.fail('"outputs" must be a non-empty list');
	const names = new Set<string>();
	for (const output of outputs) {
		if (!isObject(output) || !isText(output.name)) {
			check.fail('every output needs a name and an expression');
			continue;
		}
		if (names.has(output.name)) check.fail(`output "${output.name}" is declared twice`);
		check.expression(output.expr, known, `output "${output.name}"`);
		names.add(output.name);
		known.add(output.name);
	}
}

function checkSentences(check: Checker, card: Json, key: 'collective' | 'whoPays', known: Set<string>): void {
	const rows = card[key];
	if (!Array.isArray(rows) || rows.length === 0) return check.fail(`"${key}" must be a non-empty list`);
	rows.forEach((row, index) => {
		const label = `${key}[${index}]`;
		if (!isObject(row)) return check.fail(`${label} must be an object`);
		check.template(row.text, known, `${label}.text`, false);
		if (key === 'whoPays') check.template(row.who, known, `${label}.who`, false);
		if (row.when !== undefined) check.expression(row.when, known, `${label}.when`);
	});
}

function checkComputable(check: Checker, card: Json, constants: string[]): void {
	check.texts(card, ['plain', 'personalOutput']);
	const { confidence, formulas } = card;
	if (!isObject(confidence) || !isText(confidence.personal) || !isText(confidence.collective)) {
		check.fail('"confidence" needs personal and collective labels');
	}
	if (!isObject(formulas) || !isText(formulas.personal) || !isText(formulas.collective) || !isText(formulas.whoPays)) {
		check.fail('"formulas" needs personal, collective and whoPays texts');
	}
	const parameterNames = checkParameters(check, card.parameters);
	const known = new Set<string>([
		...constants,
		...parameterNames,
		...parameterNames.map((name) => PARAMETER_PREFIX + name),
	]);
	checkOutputs(check, card.outputs, known);
	const outputs = Array.isArray(card.outputs) ? card.outputs : [];
	if (!outputs.some((output) => isObject(output) && output.name === card.personalOutput)) {
		check.fail('"personalOutput" must name one of the outputs');
	}
	checkSentences(check, card, 'collective', known);
	checkSentences(check, card, 'whoPays', known);
	check.template(card.linePersonal, known, 'linePersonal', true);
	check.template(card.lineCollective, known, 'lineCollective', true);
	check.template(card.mainAssumption, known, 'mainAssumption', true);
}

function checkCard(card: unknown, index: number, constants: string[]): string[] {
	if (!isObject(card)) return [`cards[${index}]: must be an object`];
	const check = new Checker(`card "${isText(card.id) ? card.id : index}"`);
	check.texts(card, ['id', 'name', 'claim']);
	const { flags } = card;
	if (!isObject(flags) || ['law', 'paper', 'late'].some((flag) => typeof flags[flag] !== 'boolean')) {
		check.fail('"flags" needs boolean law, paper and late');
	}
	if (!isTextList(card.gaps)) check.fail('"gaps" must be a list of texts');
	if (!isTextList(card.tests)) check.fail('"tests" must be a list of texts');
	if (card.outputs !== undefined || card.parameters !== undefined) checkComputable(check, card, constants);
	else check.texts(card, ['noModelText']);
	if (collectStrings(card).some((text) => FORBIDDEN_DASHES.test(text))) {
		check.fail('texts must not contain an en dash or an em dash');
	}

	return check.errors;
}

function checkPackHeader(pack: Json): string[] {
	const check = new Checker('pack');
	check.texts(pack, ['id', 'name', 'version']);
	const { constants, constantDescriptions, blockTitles } = pack;
	if (!isObject(constants) || !Object.values(constants).every(isNumber)) {
		check.fail('"constants" must be an object of numbers');
	}
	if (!isObject(constantDescriptions)) check.fail('"constantDescriptions" must be an object');
	if (!isObject(blockTitles)) check.fail('"blockTitles" must be an object');
	else check.texts(blockTitles, ['personal', 'collective', 'collectiveLaw', 'whoPays']);
	const header = { ...pack, cards: undefined };
	if (collectStrings(header).some((text) => FORBIDDEN_DASHES.test(text))) {
		check.fail('texts must not contain an en dash or an em dash');
	}

	return check.errors;
}

export function validatePack(pack: unknown): PackValidation {
	if (!isObject(pack)) return { valid: false, errors: ['pack: must be an object'] };
	const errors = checkPackHeader(pack);
	const constants = isObject(pack.constants) ? Object.keys(pack.constants) : [];
	if (!Array.isArray(pack.cards) || pack.cards.length === 0) {
		errors.push('pack: "cards" must be a non-empty list');
	} else {
		pack.cards.forEach((card, index) => errors.push(...checkCard(card, index, constants)));
		const ids = pack.cards.map((card) => (isObject(card) ? card.id : undefined));
		if (new Set(ids).size !== ids.length) errors.push('pack: card ids must be unique');
	}

	return { valid: errors.length === 0, errors };
}
