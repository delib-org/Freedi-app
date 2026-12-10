/** The emails of Research Mode: built here, sent by the notification queue. */
import { EMAIL_SECTIONS_PLACEHOLDER } from '@freedi/shared-types';
import { DEFAULT_LANGUAGE, getDirection, isValidLanguage, languages, LanguagesEnum, translate } from '@freedi/shared-i18n';

const MAX_TEXT = 3000;

export type EventKind = 'strengthen' | 'critique' | 'question' | 'premise' | 'consequence';

const HEADING: Record<EventKind, string> = {
  strengthen: 'email.newStrengthen',
  critique: 'email.newCritique',
  question: 'email.newQuestion',
  premise: 'email.newPart',
  consequence: 'email.newConsequence',
};
const KIND_LABEL: Record<EventKind, string> = {
  strengthen: 'argument',
  critique: 'argument',
  question: 'question',
  premise: 'part',
  consequence: 'consequence',
};

export interface ResearchEvent {
  documentTitle: string;
  /** null: it is about the whole document. */
  currentText: string | null;
  /** The text is a question about the whole document, not a paragraph. */
  isQuestionOfDocument?: boolean;
  /** Another document for the same question; `proposedText` is its title. */
  isNewDocument?: boolean;
  /** The wording it proposes, or argues about when that is not the current one. */
  proposedText: string | null;
  argument?: { text: string; kind: EventKind; replyTo: string | null; sourceUrl?: string };
  url: string;
}

export interface EmailTexts {
  subject: string;
  html: string;
}

export function emailLanguage(...candidates: Array<string | undefined>): LanguagesEnum {
  return (
    candidates.find((candidate): candidate is LanguagesEnum => candidate !== undefined && isValidLanguage(candidate)) ??
    DEFAULT_LANGUAGE
  );
}

function translator(language: LanguagesEnum): (key: string) => string {
  return (key) => translate(`researchMode.${key}`, languages[language]);
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/\r?\n/g, '<br>');
}

/** Paragraphs are HTML; an email shows their words only. */
export function plainText(html: string): string {
  return html
    .replace(/<(br|\/p|\/li|\/div)[^>]*>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .trim();
}

function block(label: string, text: string): string {
  const short = text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}…` : text;

  return `<p style="margin:12px 0 2px;font-weight:bold;">${escapeHtml(label)}</p><blockquote dir="auto" style="margin:0;padding:8px 12px;background:#f4f5f7;">${escapeHtml(short)}</blockquote>`;
}

/** One event, as a part of an email. It names nobody: names may be hidden, or removed before it is sent. */
export function buildSection(event: ResearchEvent, language: LanguagesEnum, isShort = false): string {
  const t = translator(language);
  const { argument } = event;
  const isNewDocQuestion = event.currentText === null && argument?.kind === 'question';
  const proposalHeading = event.isQuestionOfDocument ? 'email.newAnswer' : 'email.newWording';
  const heading = t(
    event.isNewDocument
      ? 'docs.email.newDocument'
      : isNewDocQuestion
        ? 'email.newDocQuestion'
        : argument
          ? HEADING[argument.kind]
          : proposalHeading
  );
  const proposedLabel = event.isNewDocument ? 'docs.title' : event.isQuestionOfDocument ? 'proposedAnswer' : 'proposedWording';
  const title = `<h2 style="font-size:17px;margin:20px 0 0;">${escapeHtml(heading)}</h2>`;
  const link = `<p><a href="${escapeHtml(event.url)}">${escapeHtml(t('email.open'))}</a></p>`;
  if (isShort) return title + link;

  const parts = [
    title,
    ...(event.currentText === null
      ? []
      : [block(t(event.isQuestionOfDocument ? 'question' : 'currentWording'), event.currentText)]),
    ...(event.proposedText === null ? [] : [block(t(proposedLabel), event.proposedText)]),
    ...(argument?.replyTo ? [block(t('email.replyTo'), argument.replyTo)] : []),
    ...(argument ? [block(t(KIND_LABEL[argument.kind]), argument.text)] : []),
    ...(argument?.sourceUrl ? [`<p dir="ltr">${escapeHtml(argument.sourceUrl)}</p>`] : []),
    link,
  ];

  return parts.join('');
}

/** Everything around the sections, which are put in at delivery. */
export function buildEmail(
  documentTitle: string,
  unsubscribeUrl: string,
  language: LanguagesEnum,
  isDaily: boolean
): EmailTexts {
  const t = translator(language);
  const subject = t(isDaily ? 'email.subjectDaily' : 'email.subject')
    .replace('{document}', () => documentTitle)
    .replace(/[\r\n]+/g, ' ');
  const html = `<!DOCTYPE html><html lang="${language}" dir="${getDirection(language)}"><body dir="${getDirection(language)}" style="font-family:Arial,sans-serif;line-height:1.6;color:#222;max-width:640px;margin:0 auto;padding:20px;"><h1 style="font-size:20px;">${escapeHtml(documentTitle)}</h1>${EMAIL_SECTIONS_PLACEHOLDER}<p style="font-size:13px;color:#555;margin-top:28px;">${escapeHtml(t('email.why'))} <a href="${escapeHtml(unsubscribeUrl)}">${escapeHtml(t('email.unsubscribe'))}</a></p></body></html>`;

  return { subject, html };
}
