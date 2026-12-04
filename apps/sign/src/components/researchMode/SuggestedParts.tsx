'use client';

import { useState } from 'react';
import { ResearchLink, sameWords } from '@freedi/shared-types';
import { useTranslation } from '@freedi/shared-i18n/next';
import Button from '@/components/shared/Button';
import { askDraft } from '@/lib/researchMode/askDraft';
import type { PartView, WordingView } from '@/lib/researchMode/viewTypes';
import Icon from './Icon';
import { useResearchMode } from './ResearchModeProvider';
import styles from './ResearchMode.module.scss';

const MIN_TEXT = 3;

interface SuggestedPartsProps {
  wording: WordingView;
  link: PartView['link'];
}

/** What the AI suggests, one by one. Only what the reader adds is kept, as theirs. */
export default function SuggestedParts({ wording, link }: SuggestedPartsProps) {
  const { t } = useTranslation();
  const { view, write, mayAct } = useResearchMode();
  const [state, setState] = useState<'idle' | 'asking' | 'ready' | 'failed' | 'limit'>('idle');
  const [texts, setTexts] = useState<string[]>([]);
  const [savingIndex, setSavingIndex] = useState<number | null>(null);
  const isPremise = link === ResearchLink.premise;

  const ask = async (): Promise<void> => {
    if (!mayAct()) return;
    setState('asking');
    const draft = await askDraft(wording.wordingId, isPremise ? 'premises' : 'consequences');
    setState(draft.state);
    if (draft.state !== 'ready') return;
    setTexts(draft.texts.filter((text) => !wording.parts.some((part) => sameWords(part.text, text))));
  };
  const drop = (index: number): void => setTexts((all) => all.filter((_, each) => each !== index));
  const add = async (index: number): Promise<void> => {
    setSavingIndex(index);
    const { ok } = await write('/api/research/arguments', 'POST', { parentId: wording.wordingId, text: texts[index], link });
    setSavingIndex(null);
    if (ok) drop(index);
  };

  if (view?.writeBlock !== null) return null;

  return (
    <div className={styles.suggestions}>
      {texts.length === 0 && (
        <button type="button" className={styles.add} disabled={state === 'asking'} onClick={() => void ask()}>
          <Icon name="sparkle" /> {t(state === 'asking' ? 'researchMode.suggesting' : 'researchMode.suggestAi')}
        </button>
      )}
      <p role="status" className={styles.help}>
        {state === 'ready' && t(texts.length > 0 ? 'researchMode.suggestHelp' : 'researchMode.suggestNone')}
        {state === 'failed' && t('researchMode.suggestFailed')}
        {state === 'limit' && t('researchMode.askLimit')}
      </p>
      {texts.map((text, index) => (
        // The list only shrinks, and each field holds its own text
        <div key={index} className={styles.composer}>
          <textarea
            dir="auto"
            rows={2}
            aria-label={t('researchMode.suggestAi')}
            value={text}
            onChange={(event) => setTexts((all) => all.map((each, at) => (at === index ? event.target.value : each)))}
          />
          <div className={styles.group}>
            <Button
              size="small"
              loading={savingIndex === index}
              disabled={savingIndex !== null || text.trim().length < MIN_TEXT}
              onClick={() => void add(index)}
            >
              {t('researchMode.suggestAdd')}
            </Button>
            <Button size="small" variant="ghost" className={styles.key} disabled={savingIndex !== null} onClick={() => drop(index)}>
              {t('researchMode.suggestNo')}
            </Button>
          </div>
        </div>
      ))}
    </div>
  );
}
