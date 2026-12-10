import { describe, expect, it } from 'vitest';
import { betaCorroboration, mergeSame, scoreWording, type ExaminedArgument } from '../index';

let next = 0;
type Votes = Record<string, number>;
const by = (names: string[], value: number): Votes => Object.fromEntries(names.map((n) => [n, value]));
function argument(
  kind: ExaminedArgument['kind'], votes: Votes, force: number, severity: number,
  change: Partial<ExaminedArgument> = {},
): ExaminedArgument {
  next += 1;

  return {
    id: `a${next}`, authorId: `author${next}`, kind, force, severity, children: [],
    votes: Object.entries(votes).map(([voterId, value]) => ({ voterId, value })), ...change,
  };
}
const critique = (votes: Votes, force: number, severity: number, change?: Partial<ExaminedArgument>) =>
  argument('critique', votes, force, severity, change);
const wording = (...args: ExaminedArgument[]) => ({ kind: 'wording' as const, children: mergeSame(args) });
const C = (...args: ExaminedArgument[]): number => betaCorroboration(wording(...args));
const g = { groupId: 'g' };
const times = <T>(n: number, make: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => make(i));
const near = (actual: number, expected: number): void =>
  expect(Math.abs(actual - expected), `${actual} vs ${expected}`).toBeLessThanOrEqual(0.01);
const three = ['x', 'y', 'z'];

describe('agreed values of v2', () => {
  it('ten repeats of a weak critique, rejected by the same two', () => {
    near(C(...times(10, () => critique(by(['x', 'y'], -1), 0.5, 0.25, g))), 0.57);
    near(C(...times(10, () => critique(by(['x', 'y'], -1), 0.5, 0.25))), 0.81);
  });
  it('the same, each rejected by a different pair', () => {
    near(C(...times(10, (i) => critique(by([`x${i}`, `y${i}`], -1), 0.5, 0.25, g))), 0.6);
  });
  it('five strengthenings, repeated and different', () => {
    near(C(...times(5, () => argument('strengthen', by(['x', 'y'], 1), 0, 0.15, g))), 0.54);
    near(C(...times(5, () => argument('strengthen', by(['x', 'y'], 1), 0, 0.15))), 0.66);
  });
  it('a rejected critique, reposted', () => {
    const rejected = critique(by(three, -1), 0.8, 0.4, g);
    near(C(rejected), 0.62);
    near(C(rejected, critique({}, 0.8, 0.4, g)), 0.62);
    near(C(rejected, critique({ other: 1 }, 0.8, 0.4, g)), 0.59);
  });
  it('a standing critique said twice, also in a weaker form', () => {
    near(C(critique(by(three, 1), 0.8, 0.4, g), critique(by(three, 1), 0.8, 0.4, g)), 0.31);
    near(C(critique(by(three, 1), 0.5, 0.2, g), critique(by(three, 1), 0.8, 0.4, g)), 0.31);
  });
});

describe('a group is one argument', () => {
  it('an unexamined copy changes no score, and waits', () => {
    const rejected = critique(by(three, -1), 0.5, 0.2, g);
    const copy = critique({}, 0.9, 0.5, { ...g, authorId: 'x' });
    expect(C(rejected, copy)).toBe(C(rejected));
    expect(scoreWording(wording(rejected, copy), []).pendingCount).toBe(1);
  });
  it('the order does not matter', () => {
    const a = critique({ x: 1, y: -1 }, 0.8, 0.3, g);
    const b = critique({ x: -1, z: 1 }, 0.4, 0.4, g);
    expect(C(a, b)).toBeCloseTo(C(b, a), 12);
  });
  it('opposite answers of one person cancel, and it does not wait', () => {
    const tree = wording(critique({ x: 1 }, 0.8, 0.4, g), critique({ x: -1 }, 0.8, 0.4, g));
    expect(scoreWording(tree, [])).toMatchObject({ mean: 0.5, pendingCount: 0 });
  });
  it('who wrote one of them does not examine the others', () => {
    const a = critique({ x: 1, y: 1 }, 0.8, 0.4, g);
    const b = critique({ z: 1 }, 0.8, 0.4, { ...g, authorId: 'x' });
    expect(C(a, b)).toBeCloseTo(C(critique({ y: 1, z: 1 }, 0.8, 0.4)), 12);
  });
  it('"cannot judge" counts for nothing', () => {
    expect(C(critique({ x: 1 }, 0.8, 0.4, g), critique({ x: 0 }, 0.8, 0.4, g))).toBeCloseTo(C(critique({ x: 1 }, 0.8, 0.4)), 12);
  });
  it('an answer to one formulation answers the point', () => {
    const answer = critique(by(three, 1), 0.8, 0.4);
    const split = C(critique({ x: 1, y: 1 }, 0.8, 0.4, { ...g, children: [answer] }), critique({ x: 1, y: 1 }, 0.8, 0.4, g));
    expect(split).toBeCloseTo(C(critique({ x: 1, y: 1 }, 0.8, 0.4, { children: [answer] })), 12);
  });
  it('never joins a critique and a strengthening', () => {
    expect(wording(critique({ x: 1 }, 0.5, 0.2, g), argument('strengthen', { x: 1 }, 0, 0.2, g)).children).toHaveLength(2);
  });
  it('says where each argument went', () => {
    const nodes = new Map();
    const a = critique({ x: 1 }, 0.8, 0.4, g);
    const b = critique({ y: 1 }, 0.8, 0.4, g);
    mergeSame([a, b], nodes);
    expect(nodes.get(a.id)).toBe(nodes.get(b.id));
  });
});
