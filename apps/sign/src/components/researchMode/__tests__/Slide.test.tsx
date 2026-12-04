import { act, render, screen } from '@testing-library/react';
import Slide, { SLIDE_MS } from '../Slide';

function welcomeMotion(matches: boolean): void {
  window.matchMedia = (() => ({ matches })) as unknown as typeof window.matchMedia;
}

const slide = (isOpen: boolean, isReplaced = false) => (
  <Slide isOpen={isOpen} isReplaced={isReplaced}>
    {isOpen ? <button type="button">inside</button> : null}
  </Slide>
);

describe('Slide', () => {
  const original = window.matchMedia;
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => {
    jest.useRealTimers();
    window.matchMedia = original;
  });

  it('keeps what it showed until it has slid closed', () => {
    welcomeMotion(true);
    const { rerender } = render(slide(true));
    screen.getByText('inside').focus();
    rerender(slide(false));
    expect(screen.getByText('inside')).toBeTruthy();
    expect(document.activeElement).toBe(document.body);
    act(() => {
      jest.advanceTimersByTime(SLIDE_MS);
    });
    expect(screen.queryByText('inside')).toBeNull();
  });

  it('is gone at once for who wants less motion, or when replaced', () => {
    welcomeMotion(false);
    const { rerender } = render(slide(true));
    rerender(slide(false));
    expect(screen.queryByText('inside')).toBeNull();
    welcomeMotion(true);
    rerender(slide(true));
    rerender(slide(false, true));
    expect(screen.queryByText('inside')).toBeNull();
  });
});
