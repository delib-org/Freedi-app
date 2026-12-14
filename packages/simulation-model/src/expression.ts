/**
 * A small safe expression evaluator. No `eval`, no `Function`.
 *
 * Grammar (lowest to highest precedence):
 *   comparison:  sum ( (">" | "<" | ">=" | "<=" | "==" | "!=") sum )?   -> 1 or 0
 *   sum:         product ( ("+" | "-") product )*
 *   product:     unary ( ("*" | "/") unary )*
 *   unary:       "-" unary | primary
 *   primary:     number | identifier | "min(" e "," e ")" | "max(" e "," e ")" | "(" e ")"
 *
 * An identifier is a name, or `p.name` for "the parameter, even when an
 * output has the same name".
 */

export type BinaryOperator = '+' | '-' | '*' | '/' | '>' | '<' | '>=' | '<=' | '==' | '!=';
export type FunctionName = 'min' | 'max';

export type ExpressionNode =
	| { kind: 'number'; value: number }
	| { kind: 'identifier'; name: string }
	| { kind: 'negate'; operand: ExpressionNode }
	| { kind: 'binary'; operator: BinaryOperator; left: ExpressionNode; right: ExpressionNode }
	| { kind: 'call'; fn: FunctionName; args: [ExpressionNode, ExpressionNode] };

export type Scope = Readonly<Record<string, number>>;

export class ExpressionError extends Error {
	constructor(message: string, expression: string) {
		super(`${message} in expression "${expression}"`);
		this.name = 'ExpressionError';
	}
}

const TOKEN_PATTERN =
	/\s*(?:(\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|([A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)?)|(>=|<=|==|!=|[-+*/(),<>]))/y;
const COMPARISONS: readonly string[] = ['>', '<', '>=', '<=', '==', '!='];
const FUNCTIONS: readonly string[] = ['min', 'max'];

type Token =
	| { type: 'number'; value: number }
	| { type: 'identifier'; name: string }
	| { type: 'symbol'; symbol: string };

function tokenize(expression: string): Token[] {
	const tokens: Token[] = [];
	let position = 0;
	while (position < expression.length) {
		if (expression.slice(position).trim() === '') break;
		TOKEN_PATTERN.lastIndex = position;
		const match = TOKEN_PATTERN.exec(expression);
		if (!match) {
			throw new ExpressionError(`Unexpected character at position ${position}`, expression);
		}
		if (match[1] !== undefined) tokens.push({ type: 'number', value: Number(match[1]) });
		else if (match[2] !== undefined) tokens.push({ type: 'identifier', name: match[2] });
		else tokens.push({ type: 'symbol', symbol: match[3] });
		position = TOKEN_PATTERN.lastIndex;
	}

	return tokens;
}

class Parser {
	private index = 0;

	constructor(
		private readonly tokens: Token[],
		private readonly expression: string,
	) {}

	parse(): ExpressionNode {
		if (this.tokens.length === 0) throw new ExpressionError('Empty expression', this.expression);
		const node = this.comparison();
		if (this.index < this.tokens.length) {
			throw new ExpressionError('Unexpected token after the end', this.expression);
		}

		return node;
	}

	private peekSymbol(): string | undefined {
		const token = this.tokens[this.index];

		return token && token.type === 'symbol' ? token.symbol : undefined;
	}

	private takeSymbol(allowed: readonly string[]): string | undefined {
		const symbol = this.peekSymbol();
		if (symbol === undefined || !allowed.includes(symbol)) return undefined;
		this.index++;

		return symbol;
	}

	private expectSymbol(symbol: string): void {
		if (this.takeSymbol([symbol]) === undefined) {
			throw new ExpressionError(`Expected "${symbol}"`, this.expression);
		}
	}

	private comparison(): ExpressionNode {
		const left = this.sum();
		const operator = this.takeSymbol(COMPARISONS);
		if (operator === undefined) return left;

		return { kind: 'binary', operator: operator as BinaryOperator, left, right: this.sum() };
	}

	private sum(): ExpressionNode {
		let node = this.product();
		let operator = this.takeSymbol(['+', '-']);
		while (operator !== undefined) {
			node = { kind: 'binary', operator: operator as BinaryOperator, left: node, right: this.product() };
			operator = this.takeSymbol(['+', '-']);
		}

		return node;
	}

	private product(): ExpressionNode {
		let node = this.unary();
		let operator = this.takeSymbol(['*', '/']);
		while (operator !== undefined) {
			node = { kind: 'binary', operator: operator as BinaryOperator, left: node, right: this.unary() };
			operator = this.takeSymbol(['*', '/']);
		}

		return node;
	}

	private unary(): ExpressionNode {
		if (this.takeSymbol(['-']) !== undefined) return { kind: 'negate', operand: this.unary() };

		return this.primary();
	}

	private primary(): ExpressionNode {
		const token = this.tokens[this.index];
		if (!token) throw new ExpressionError('Unexpected end', this.expression);
		this.index++;
		if (token.type === 'number') return { kind: 'number', value: token.value };
		if (token.type === 'identifier') {
			if (this.peekSymbol() === '(') return this.call(token.name);

			return { kind: 'identifier', name: token.name };
		}
		if (token.symbol === '(') {
			const inner = this.comparison();
			this.expectSymbol(')');

			return inner;
		}
		throw new ExpressionError(`Unexpected "${token.symbol}"`, this.expression);
	}

	private call(name: string): ExpressionNode {
		if (!FUNCTIONS.includes(name)) {
			throw new ExpressionError(`Unknown function "${name}"`, this.expression);
		}
		this.expectSymbol('(');
		const first = this.comparison();
		this.expectSymbol(',');
		const second = this.comparison();
		this.expectSymbol(')');

		return { kind: 'call', fn: name as FunctionName, args: [first, second] };
	}
}

export function parseExpression(expression: string): ExpressionNode {
	return new Parser(tokenize(expression), expression).parse();
}

function applyBinary(operator: BinaryOperator, left: number, right: number, expression: string): number {
	switch (operator) {
		case '+':
			return left + right;
		case '-':
			return left - right;
		case '*':
			return left * right;
		case '/':
			if (right === 0) throw new ExpressionError('Division by zero', expression);

			return left / right;
		case '>':
			return left > right ? 1 : 0;
		case '<':
			return left < right ? 1 : 0;
		case '>=':
			return left >= right ? 1 : 0;
		case '<=':
			return left <= right ? 1 : 0;
		case '==':
			return left === right ? 1 : 0;
		case '!=':
			return left !== right ? 1 : 0;
	}
}

function evaluateNode(node: ExpressionNode, scope: Scope, expression: string): number {
	switch (node.kind) {
		case 'number':
			return node.value;
		case 'identifier':
			if (!Object.prototype.hasOwnProperty.call(scope, node.name)) {
				throw new ExpressionError(`Unknown identifier "${node.name}"`, expression);
			}

			return scope[node.name];
		case 'negate':
			return -evaluateNode(node.operand, scope, expression);
		case 'binary':
			return applyBinary(
				node.operator,
				evaluateNode(node.left, scope, expression),
				evaluateNode(node.right, scope, expression),
				expression,
			);
		case 'call': {
			const first = evaluateNode(node.args[0], scope, expression);
			const second = evaluateNode(node.args[1], scope, expression);

			return node.fn === 'min' ? Math.min(first, second) : Math.max(first, second);
		}
	}
}

/** Evaluate an expression against named numbers. Throws `ExpressionError` on any problem. */
export function evaluateExpression(expression: string, scope: Scope): number {
	return evaluateNode(parseExpression(expression), scope, expression);
}

/** Every identifier an expression reads, in order of first appearance. */
export function listIdentifiers(expression: string): string[] {
	const names: string[] = [];
	const visit = (node: ExpressionNode): void => {
		if (node.kind === 'identifier' && !names.includes(node.name)) names.push(node.name);
		else if (node.kind === 'negate') visit(node.operand);
		else if (node.kind === 'binary') [node.left, node.right].forEach(visit);
		else if (node.kind === 'call') node.args.forEach(visit);
	};
	visit(parseExpression(expression));

	return names;
}
