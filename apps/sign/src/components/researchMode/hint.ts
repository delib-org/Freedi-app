/** What an icon means: its name, and a sentence when the name is not enough. */
export interface Hint {
  'data-hint': string;
  'data-hint-more'?: string;
  'aria-description'?: string;
}

export function hint(name: string, more?: string): Hint {
  return more ? { 'data-hint': name, 'data-hint-more': more, 'aria-description': more } : { 'data-hint': name };
}
