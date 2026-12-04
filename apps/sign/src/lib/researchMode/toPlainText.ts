/** Paragraphs are HTML; a form shows their words. In the browser only. */
export function toPlainText(html: string): string {
  const { body } = new DOMParser().parseFromString(html, 'text/html');

  return body.textContent?.trim() ?? '';
}
