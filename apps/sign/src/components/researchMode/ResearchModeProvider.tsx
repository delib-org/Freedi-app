'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from '@freedi/shared-i18n/next';
import LoginModal from '@/components/shared/LoginModal';
import Modal from '@/components/shared/Modal';
import { selectIsInteractionBlocked, useDemographicStore } from '@/store/demographicStore';
import { useUIStore } from '@/store/uiStore';
import { logError } from '@/lib/utils/errorHandling';
import { buildSearch, Draft, isMissing, parseLocation, ResearchLocation, resolveLocation } from '@/lib/researchMode/view';
import type { ResearchDocumentView } from '@/lib/researchMode/viewTypes';
import type { CheckPlace } from './CheckPanel';
import HintLayer from './HintLayer';

const STATUS = { UNAUTHORIZED: 401, FORBIDDEN: 403, NOT_FOUND: 404, CONFLICT: 409 } as const;
/** The score follows a write by a moment: look again after these waits. */
const REFRESH_AFTER_WRITE_MS = [1000, 3000, 8000, 20000];
const REFRESH_EVERY_MS = 120_000;

export type LoadStatus = 'loading' | 'ready' | 'failed' | 'off';

export interface Lead {
  wordingId: string;
  value: 1 | -1;
}

export interface WantedPlace {
  wordingId: string;
  place: CheckPlace;
  isAdding: boolean;
}

interface WriteResult {
  ok: boolean;
  /** The new argument or wording. */
  id?: string;
  /** Refused because it is already here: where. */
  existingId?: string;
}

interface ResearchModeContextValue {
  documentId: string;
  status: LoadStatus;
  view: ResearchDocumentView | null;
  location: ResearchLocation;
  go: (location: ResearchLocation) => void;
  refresh: () => Promise<void>;
  /** A write, refused politely: no alerts, and the text stays with the caller. */
  /** `conflictMessage` says why, when the server refuses because things changed. */
  write: (path: string, method: 'POST' | 'PUT' | 'DELETE', body?: object, conflictMessage?: string) => Promise<WriteResult>;
  /** True when the reader may act now; otherwise starts sign-in or the survey. */
  mayAct: () => boolean;
  /** The address points at something that is gone. */
  isLost: boolean;
  /** null forgets it. Kept until posted or cancelled, also over a sign-in. */
  /** The one offer on the screen; null takes it away. */
  lead: Lead | null;
  setLead: (lead: Lead | null) => void;
  /** A place to open in a wording, and whether with its form. */
  wanted: WantedPlace | null;
  wantPlace: (place: WantedPlace) => void;
  keepDraft: (key: string, draft: Draft | null) => void;
  drafts: () => Map<string, Draft>;
}

function readDrafts(key: string): Map<string, Draft> {
  try {
    const stored: unknown = JSON.parse(window.sessionStorage.getItem(key) ?? '[]');

    return new Map(Array.isArray(stored) ? (stored as Array<[string, Draft]>) : []);
  } catch {
    return new Map();
  }
}

const ResearchModeContext = createContext<ResearchModeContextValue | null>(null);

export function useResearchMode(): ResearchModeContextValue {
  const value = useContext(ResearchModeContext);
  if (!value) throw new Error('useResearchMode must be used inside ResearchModeProvider');

  return value;
}

interface ResearchModeProviderProps {
  documentId: string;
  isDocumentAdmin: boolean;
  children: React.ReactNode;
}

export default function ResearchModeProvider({ documentId, isDocumentAdmin, children }: ResearchModeProviderProps) {
  const { t } = useTranslation();
  const [status, setStatus] = useState<LoadStatus>('loading');
  const [view, setView] = useState<ResearchDocumentView | null>(null);
  const [location, setLocation] = useState<ResearchLocation>({});
  const [lead, setLead] = useState<Lead | null>(null);
  const [wanted, wantPlace] = useState<WantedPlace | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const showToast = useUIStore((state) => state.showToast);
  const openSurveyModal = useDemographicStore((state) => state.openSurveyModal);
  const isSurveyOwed = useDemographicStore(selectIsInteractionBlocked) && !isDocumentAdmin;
  const draftsRef = useRef<Map<string, Draft> | null>(null);
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const requestRef = useRef(0);

  const draftKey = `researchMode.drafts.${documentId}`;

  const drafts = useCallback((): Map<string, Draft> => {
    draftsRef.current ??= readDrafts(draftKey);

    return draftsRef.current;
  }, [draftKey]);
  const keepDraft = useCallback(
    (key: string, draft: Draft | null) => {
      if (draft?.text.trim()) drafts().set(key, draft);
      else drafts().delete(key);
      try {
        window.sessionStorage.setItem(draftKey, JSON.stringify([...drafts()]));
      } catch {
        // Storage is full or closed: the draft still lives until the page reloads
      }
    },
    [drafts, draftKey]
  );

  const refresh = useCallback(async () => {
    // Answers may arrive out of order: only the newest question counts
    const request = ++requestRef.current;
    try {
      const response = await fetch(`/api/research/documents/${documentId}`, { cache: 'no-store' });
      const body = response.ok ? ((await response.json()) as ResearchDocumentView) : null;
      if (request !== requestRef.current) return;
      if (body) {
        setView(body);
        setStatus('ready');
      } else {
        // Access was taken away: what was read does not stay on the screen
        if (response.status === STATUS.UNAUTHORIZED || response.status === STATUS.FORBIDDEN) setView(null);
        setStatus(response.status === STATUS.NOT_FOUND ? 'off' : 'failed');
      }
    } catch (error) {
      if (request !== requestRef.current) return;
      setStatus('failed');
      logError(error, { operation: 'researchMode.refresh', documentId });
    }
  }, [documentId]);

  useEffect(() => {
    void refresh();
    const readUrl = (): void => setLocation(parseLocation(window.location.search));
    const refreshVisible = (): void => {
      if (document.visibilityState === 'visible') void refresh();
    };
    readUrl();
    window.addEventListener('popstate', readUrl);
    document.addEventListener('visibilitychange', refreshVisible);
    const interval = setInterval(refreshVisible, REFRESH_EVERY_MS);
    const timers = timersRef.current;

    return () => {
      window.removeEventListener('popstate', readUrl);
      document.removeEventListener('visibilitychange', refreshVisible);
      clearInterval(interval);
      timers.forEach(clearTimeout);
    };
  }, [refresh]);

  const go = useCallback((next: ResearchLocation) => {
    const { pathname, search } = window.location;
    // The whole place, so it survives when its last part disappears
    const whole = view ? resolveLocation(view, next) : next;
    // A wording or argument just written may not be in this view yet
    const target = view && isMissing(view, next) ? next : whole;
    const nextSearch = buildSearch(search, target);
    if (nextSearch !== search) window.history.pushState(null, '', `${pathname}${nextSearch}`);
    setLocation(target);
    if (target.paragraph !== location.paragraph) setLead(null);
  }, [view, location.paragraph]);

  const write = useCallback<ResearchModeContextValue['write']>(
    async (path, method, body, conflictMessage) => {
      try {
        const response = await fetch(path, {
          method,
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          ...(body && { body: JSON.stringify(body) }),
        });
        if (!response.ok) {
          const refusal = (await response.json().catch(() => ({}))) as { existingId?: string };
          const { existingId } = refusal;
          if (existingId) {
            await refresh();

            return { ok: false, existingId };
          }
          if (response.status === STATUS.UNAUTHORIZED) setIsSigningIn(true);
          else if (response.status === STATUS.CONFLICT && conflictMessage) showToast('error', conflictMessage);
          else showToast('error', t('researchMode.notSaved'));
          // It may be refused because the mode was turned off or the text is gone
          await refresh();

          return { ok: false };
        }
        const result = (await response.json()) as {
          argumentId?: string;
          itemId?: string;
          suggestion?: { suggestionId?: string };
        };
        await refresh();
        timersRef.current.push(
          ...REFRESH_AFTER_WRITE_MS.map((wait) => setTimeout(() => void refresh(), wait))
        );

        return { ok: true, id: result.argumentId ?? result.itemId ?? result.suggestion?.suggestionId };
      } catch (error) {
        showToast('error', t('researchMode.notSaved'));
        logError(error, { operation: 'researchMode.write', documentId, metadata: { path, method } });

        return { ok: false };
      }
    },
    [documentId, refresh, showToast, t]
  );

  const writeBlock = view?.writeBlock ?? null;
  const mayAct = useCallback(() => {
    if (writeBlock === 'signIn') {
      setIsSigningIn(true);

      return false;
    }
    if (isSurveyOwed) {
      openSurveyModal();

      return false;
    }

    return writeBlock === null;
  }, [writeBlock, isSurveyOwed, openSurveyModal]);

  const resolved = useMemo(() => (view ? resolveLocation(view, location) : location), [view, location]);
  const isLost = view !== null && isMissing(view, location);
  const value = useMemo(
    () => ({ documentId, status, view, location: resolved, isLost, go, refresh, write, mayAct, keepDraft, drafts, lead, setLead, wanted, wantPlace }),
    [documentId, status, view, resolved, isLost, go, refresh, write, mayAct, keepDraft, drafts, lead, wanted]
  );

  return (
    <ResearchModeContext.Provider value={value}>
      {children}
      <HintLayer />
      {isSigningIn && (
        <Modal title={t('Sign In Required')} onClose={() => setIsSigningIn(false)}>
          {/* Reloads this address, so the reader lands where they were */}
          <LoginModal onClose={() => setIsSigningIn(false)} hideGuestOption />
        </Modal>
      )}
    </ResearchModeContext.Provider>
  );
}
