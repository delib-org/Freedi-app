import { render } from '@testing-library/react';
import DocumentView from '../DocumentView';

const cardProps: Array<Record<string, unknown>> = [];
const loaded: string[] = [];

jest.mock('next/dynamic', () => ({
  __esModule: true,
  default: (load: () => unknown) => {
    const name = /researchMode\/(\w+)|paragraph\/(\w+)/.exec(String(load))?.slice(1).find(Boolean) ?? 'unknown';

    return (props: Record<string, unknown> & { children?: React.ReactNode }) => {
      loaded.push(name);
      if (name === 'ParagraphCard') cardProps.push(props);

      return <div data-name={name}>{props.children}</div>;
    };
  },
}));
jest.mock('@freedi/shared-i18n/next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('../DocumentClient', () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
jest.mock('@/components/providers/IdentityDisplayProvider', () => ({ IdentityDisplayProvider: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
jest.mock('../../shared/UserAvatar', () => ({ __esModule: true, default: () => null }));
jest.mock('../../versions/VersionSelector', () => ({ __esModule: true, default: () => null }));
jest.mock('../../accessibility', () => ({ AccessibilityWidget: () => null }));
jest.mock('../AgreementJourney', () => ({ __esModule: true, default: () => null }));
jest.mock('@/hooks/useRealtimeSignatureCounts', () => ({ useRealtimeSignatureCounts: () => ({ signedCount: 0, rejectedCount: 0 }) }));
jest.mock('@/lib/firebase/client', () => ({}));
jest.mock('@/hooks/useParagraphSuggestions', () => ({ useRealtimeParagraphs: (_id: string, initial: unknown) => initial }));

const document_ = { statementId: 'd', statement: 'Document' } as never;
const paragraphs = [
  { paragraphId: 'h', content: 'Title', type: 'h2', order: 0 },
  { paragraphId: 'p', content: 'Text', type: 'paragraph', order: 1 },
] as never;

function show(researchMode?: boolean): HTMLElement {
  cardProps.length = 0;
  loaded.length = 0;

  return render(
    <DocumentView
      document={document_} paragraphs={paragraphs} user={null} userSignature={null}
      userEvaluations={{}} commentCounts={{}} researchMode={researchMode}
    />,
  ).container;
}

describe('DocumentView and Research Mode', () => {
  it.each([undefined, false])('off (%p): no research part, the interaction bar and the comments button as always', (mode) => {
    const container = show(mode);
    expect(new Set(loaded)).toEqual(new Set(['ParagraphCard']));
    expect(cardProps.every(({ frozen }) => frozen === false)).toBe(true);
    expect(container.querySelector('[aria-label="Show all comments"]')).not.toBeNull();
  });

  it('off and never mentioned give the same page', () => {
    expect(show(false).innerHTML).toBe(show(undefined).innerHTML);
  });

  it('on: wordings replace the interaction bar of discussed paragraphs only', () => {
    const container = show(true);
    expect(loaded).toEqual(expect.arrayContaining(['ResearchModeProvider', 'ResearchWorkBar', 'FilteredParagraph']));
    const frozenOf = (id: string) =>
      cardProps.find(({ paragraph }) => (paragraph as { paragraphId: string }).paragraphId === id)?.frozen;
    expect(frozenOf('p')).toBe(true);
    expect(frozenOf('h')).toBe(false);
    expect(container.querySelector('[aria-label="Show all comments"]')).toBeNull();
  });
});
