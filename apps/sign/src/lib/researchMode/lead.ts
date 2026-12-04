/** When to offer a tool after a thumb. Kept in this browser only. */
import { ResearchLink } from '@freedi/shared-types';
import type { PartView, WordingView } from './viewTypes';

const MAX_CLOSED = 3;

interface LeadMemory {
  shown: string[];
  closed: number;
  isUsed: boolean;
}

function keyOf(documentId: string): string {
  return `researchMode.lead.${documentId}`;
}

function readMemory(documentId: string): LeadMemory {
  const fresh: LeadMemory = { shown: [], closed: 0, isUsed: false };
  try {
    const stored = JSON.parse(window.localStorage.getItem(keyOf(documentId)) ?? '{}') as Partial<LeadMemory>;

    return { ...fresh, ...stored };
  } catch {
    return fresh;
  }
}

function change(documentId: string, next: (memory: LeadMemory) => Partial<LeadMemory>): void {
  const memory = readMemory(documentId);
  try {
    window.localStorage.setItem(keyOf(documentId), JSON.stringify({ ...memory, ...next(memory) }));
  } catch {
    // Storage is closed: it may be offered again
  }
}

/** Against: what could go wrong. For: what must be true. */
export function leadLink(value: 1 | -1): PartView['link'] {
  return value === -1 ? ResearchLink.consequence : ResearchLink.premise;
}

export function mayLead(documentId: string, wording: WordingView, value: 1 | -1): boolean {
  const { shown, closed, isUsed } = readMemory(documentId);
  const hasOwn = wording.parts.some(({ link, isMine }) => isMine && link === leadLink(value));

  return (
    wording.replacedAt === null &&
    !wording.isMine &&
    !hasOwn &&
    !shown.includes(wording.wordingId) &&
    (isUsed || closed < MAX_CLOSED)
  );
}

export function rememberLead(documentId: string, wordingId: string): void {
  change(documentId, ({ shown }) => ({ shown: [...shown, wordingId] }));
}

export function rememberClosed(documentId: string): void {
  change(documentId, ({ closed }) => ({ closed: closed + 1 }));
}

export function rememberUsed(documentId: string): void {
  change(documentId, () => ({ isUsed: true }));
}
