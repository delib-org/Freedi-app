/**
 * Arguments that make the same point count once (beta-evidence-v2).
 *
 * Which ones do is decided elsewhere. A group is one argument: the highest
 * force and severity, every examiner once (the average of their answers), and
 * all the arguments below. One that nobody examined stays outside: it waits,
 * and adds nothing. Without groups this changes nothing.
 */
import type { BetaArgument } from './betaEvidence';

export interface ExaminedArgument {
  id: string;
  authorId: string;
  kind: BetaArgument['kind'];
  force?: number;
  severity?: number;
  /** 1 endorses, -1 rejects, 0 cannot judge. */
  votes: readonly { voterId: string; value: number }[];
  /** The same for arguments that make the same point. */
  groupId?: string;
  children: ExaminedArgument[];
}

type Ballot = { voterId: string; value: number };

function ballots(members: readonly ExaminedArgument[]): Ballot[] {
  const authors = new Set(members.map(({ authorId }) => authorId));

  return members
    .flatMap(({ votes }) => votes)
    .filter(({ voterId, value }) => value !== 0 && !authors.has(voterId));
}

function isExamined(argument: ExaminedArgument): boolean {
  return ballots([argument]).length > 0 || argument.children.some(isExamined);
}

function strongest(values: readonly (number | undefined)[]): number | undefined {
  const known = values.filter((value): value is number => value !== undefined);

  return known.length > 0 ? Math.max(...known) : undefined;
}

/** Each voter once. Endorsing one formulation and rejecting another cancels out. */
function oneAnswerEach(cast: readonly Ballot[]): number[] {
  const byVoter = new Map<string, number[]>();
  for (const { voterId, value } of cast) {
    byVoter.set(voterId, [...(byVoter.get(voterId) ?? []), Math.sign(value)]);
  }

  return [...byVoter.values()].map(
    (answers) => answers.reduce((total, answer) => total + answer, 0) / answers.length,
  );
}

function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

function mergeOne(
  members: readonly ExaminedArgument[],
  nodeOf: Map<string, BetaArgument>,
): BetaArgument {
  const cast = ballots(members);
  const answers = oneAnswerEach(cast);
  const node: BetaArgument = {
    kind: members[0].kind,
    endorsements: sum(answers.filter((answer) => answer > 0)),
    rejections: -sum(answers.filter((answer) => answer < 0)),
    force: strongest(members.map(({ force }) => force)),
    severity: strongest(members.map(({ severity }) => severity)),
    isExamined: members.some(isExamined),
    children: mergeSame(
      members.flatMap(({ children }) => children),
      nodeOf,
    ),
  };
  for (const { id } of members) nodeOf.set(id, node);

  return node;
}

/** The arguments under one node as the model sees them; `nodeOf` says where each went. */
export function mergeSame(
  siblings: readonly ExaminedArgument[],
  nodeOf: Map<string, BetaArgument> = new Map(),
): BetaArgument[] {
  const groups = new Map<string, ExaminedArgument[]>();
  for (const argument of siblings) {
    const { groupId, kind } = argument;
    // Alone: in no group, or not examined yet
    const key =
      groupId !== undefined && isExamined(argument)
        ? `group ${kind} ${groupId}`
        : `one ${argument.id}`;
    groups.set(key, [...(groups.get(key) ?? []), argument]);
  }

  return [...groups.values()].map((members) => mergeOne(members, nodeOf));
}
