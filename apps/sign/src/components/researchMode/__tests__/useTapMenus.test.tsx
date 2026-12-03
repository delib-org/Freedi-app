import { fireEvent, render, screen } from '@testing-library/react';
import { useTapMenus } from '../useTapMenus';

function Page() {
  useTapMenus();

  return (
    <>
      <div data-sentence="" data-testid="outer">
        <p>outer text</p>
        <div data-sentence="" data-testid="inner">
          <p>inner text</p>
          <button type="button">vote</button>
        </div>
      </div>
    </>
  );
}

function setHover(canHover: boolean): void {
  window.matchMedia = ((query: string) => ({ matches: !canHover, media: query })) as unknown as typeof window.matchMedia;
}

describe('useTapMenus', () => {
  const original = window.matchMedia;
  afterEach(() => {
    window.matchMedia = original;
  });

  it('shows one menu at a time, and hides it on a second tap', () => {
    setHover(false);
    render(<Page />);
    fireEvent.click(screen.getByText('outer text'));
    expect(screen.getByTestId('outer').hasAttribute('data-tapped')).toBe(true);
    fireEvent.click(screen.getByText('inner text'));
    expect(screen.getByTestId('outer').hasAttribute('data-tapped')).toBe(false);
    expect(screen.getByTestId('inner').hasAttribute('data-tapped')).toBe(true);
    fireEvent.click(screen.getByText('inner text'));
    expect(screen.getByTestId('inner').hasAttribute('data-tapped')).toBe(false);
  });

  it('keeps the menu when one of its controls is used', () => {
    setHover(false);
    render(<Page />);
    fireEvent.click(screen.getByText('inner text'));
    fireEvent.click(screen.getByText('vote'));
    expect(screen.getByTestId('inner').hasAttribute('data-tapped')).toBe(true);
  });

  it('does nothing where the pointer can hover', () => {
    setHover(true);
    render(<Page />);
    fireEvent.click(screen.getByText('outer text'));
    expect(screen.getByTestId('outer').hasAttribute('data-tapped')).toBe(false);
  });
});
