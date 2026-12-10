/**
 * Shared fixtures for the answer pipeline tests: a fetch stub that answers per
 * API route, and the request and replies the tests start from.
 */

import type { Statement } from '@freedi/shared-types';
import type { AnswerRequest, PendingAnswerSettings } from '../types';

export interface Reply {
  status?: number;
  body?: unknown;
}

export type Route = 'prepare' | 'detect-multi' | 'check-similar' | 'merge' | 'submit';

/** Replies per route, in order; the last one repeats. */
export type Replies = Partial<Record<Route, Reply[]>>;

export const QUESTION_ID = 'q1';
export const TEXT = 'Build a park and fix the roads';
export const SIMILAR = { statementId: 'existing-1', statement: 'Build a park' } as Statement;
export const PIECES = [
  { title: 'Build a park', description: 'A green place for everyone', originalText: 'Build a park' },
  { title: 'Fix the roads', description: 'Repair the main streets', originalText: 'fix the roads' },
];
export const CREATED: Reply = { body: { action: 'created', statementId: 'new-1' } };

function respond({ status = 200, body = {} }: Reply): Response {
  return { ok: status < 400, status, json: async () => body } as Response;
}

function routeOf(url: string): Route {
  return url.split('/').pop() as Route;
}

export function bodyOf(init: RequestInit): Record<string, unknown> {
  return JSON.parse(String(init.body));
}

export function makeRequest(settings: Partial<PendingAnswerSettings> = {}): AnswerRequest {
  return {
    questionId: QUESTION_ID,
    text: TEXT,
    author: { userId: 'u1', userName: 'Dana', surveyId: 's1' },
    settings: { autoSplitMultiSuggestions: false, autoMergeSimilar: false, ...settings },
  };
}

export function prepared(
  overrides: { multiple?: boolean; similar?: Statement[]; pieces?: unknown[] } = {},
): Reply {
  return {
    body: {
      ok: true,
      multi: { isMultipleSuggestions: overrides.multiple ?? false, suggestions: overrides.multiple ? PIECES : [] },
      similar: { similarStatements: overrides.similar ?? [], userText: TEXT },
      pieces: overrides.pieces,
    },
  };
}

export interface FetchStub {
  mockFetch: jest.Mock<Promise<Response>, [string, RequestInit?]>;
  /** What each route answers from now on. */
  reply: (replies: Replies) => void;
  /** The requests sent to one route, in order. */
  callsTo: (route: Route) => RequestInit[];
}

/** Replace `global.fetch` with a stub; a call to a route with no reply fails the test. */
export function installFetchStub(): FetchStub {
  let replies: Replies = {};
  const mockFetch = jest.fn<Promise<Response>, [string, RequestInit?]>(async (url) => {
    const queue = replies[routeOf(url)];
    if (!queue || queue.length === 0) throw new Error(`unexpected call to ${url}`);

    return respond(queue.length > 1 ? (queue.shift() as Reply) : queue[0]);
  });
  global.fetch = mockFetch as unknown as typeof fetch;

  return {
    mockFetch,
    reply: (next) => {
      replies = next;
    },
    callsTo: (route) =>
      mockFetch.mock.calls.filter(([url]) => routeOf(url) === route).map(([, init]) => init ?? {}),
  };
}
