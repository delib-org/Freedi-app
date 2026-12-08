/**
 * @jest-environment jsdom
 */

/**
 * RatingButton Component Tests
 *
 * Tests the 5-level agreement scale (-1 to +1)
 */

import { render, fireEvent, screen } from '@testing-library/react';
import RatingButton from '../RatingButton';
import { RATING } from '@/constants/common';
import { playClickSound } from '../../SwipeCard/soundEffects';

// Mock sound effects
jest.mock('../../SwipeCard/soundEffects', () => ({
  playClickSound: jest.fn(),
}));

// Mock RatingIcon (SVG component) to render testable text
jest.mock('@/components/icons/RatingIcon', () => ({
  __esModule: true,
  default: ({ rating }: { rating: number }) => <span data-testid="rating-icon">{`icon-${rating}`}</span>,
}));

// Mock i18n
jest.mock('@freedi/shared-i18n/next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

describe('RatingButton', () => {
  it('should render button with icon', () => {
    const onClick = jest.fn();
    render(<RatingButton rating={RATING.AGREE} onClick={onClick} />);

    expect(screen.getByRole('button')).toBeInTheDocument();
    expect(screen.getByTestId('rating-icon')).toBeInTheDocument();
  });

  it('should call onClick when clicked', () => {
    const onClick = jest.fn();
    render(<RatingButton rating={RATING.AGREE} onClick={onClick} />);

    fireEvent.click(screen.getByRole('button'));

    expect(onClick).toHaveBeenCalledWith(RATING.AGREE);
  });

  it('should not call onClick when disabled', () => {
    const onClick = jest.fn();
    render(<RatingButton rating={RATING.AGREE} onClick={onClick} disabled />);

    fireEvent.click(screen.getByRole('button'));

    expect(onClick).not.toHaveBeenCalled();
  });

  it('should apply disabled class when disabled', () => {
    const onClick = jest.fn();
    render(<RatingButton rating={RATING.AGREE} onClick={onClick} disabled />);

    const button = screen.getByRole('button');
    expect(button).toHaveClass('rating-button--disabled');
    expect(button).toBeDisabled();
  });

  it('should apply correct variant class for strongly agree', () => {
    const onClick = jest.fn();
    render(<RatingButton rating={RATING.STRONGLY_AGREE} onClick={onClick} />);

    expect(screen.getByRole('button')).toHaveClass('rating-button--strongly-agree');
  });

  it('should apply correct variant class for agree', () => {
    const onClick = jest.fn();
    render(<RatingButton rating={RATING.AGREE} onClick={onClick} />);

    expect(screen.getByRole('button')).toHaveClass('rating-button--agree');
  });

  it('should apply correct variant class for neutral', () => {
    const onClick = jest.fn();
    render(<RatingButton rating={RATING.NEUTRAL} onClick={onClick} />);

    expect(screen.getByRole('button')).toHaveClass('rating-button--neutral');
  });

  it('should apply correct variant class for disagree', () => {
    const onClick = jest.fn();
    render(<RatingButton rating={RATING.DISAGREE} onClick={onClick} />);

    expect(screen.getByRole('button')).toHaveClass('rating-button--disagree');
  });

  it('should apply correct variant class for strongly disagree', () => {
    const onClick = jest.fn();
    render(<RatingButton rating={RATING.STRONGLY_DISAGREE} onClick={onClick} />);

    expect(screen.getByRole('button')).toHaveClass('rating-button--strongly-disagree');
  });

  it('should apply size class', () => {
    const onClick = jest.fn();
    render(<RatingButton rating={RATING.AGREE} onClick={onClick} size="large" />);

    expect(screen.getByRole('button')).toHaveClass('rating-button--large');
  });

  it('should have accessible label', () => {
    const onClick = jest.fn();
    render(<RatingButton rating={RATING.STRONGLY_AGREE} onClick={onClick} />);

    expect(screen.getByRole('button')).toHaveAttribute('aria-label', 'Strongly Agree');
  });

  it('should apply selected class when isSelected is true', () => {
    const onClick = jest.fn();
    render(<RatingButton rating={RATING.AGREE} onClick={onClick} isSelected />);

    expect(screen.getByRole('button')).toHaveClass('rating-button--selected');
  });

  it('should not apply selected class when isSelected is false', () => {
    const onClick = jest.fn();
    render(<RatingButton rating={RATING.AGREE} onClick={onClick} />);

    expect(screen.getByRole('button')).not.toHaveClass('rating-button--selected');
  });

  it('should render all rating variants with icons', () => {
    const ratings = [
      RATING.STRONGLY_AGREE,
      RATING.AGREE,
      RATING.NEUTRAL,
      RATING.DISAGREE,
      RATING.STRONGLY_DISAGREE,
    ];

    ratings.forEach((value) => {
      const { container } = render(
        <RatingButton rating={value} onClick={jest.fn()} />
      );
      expect(container.textContent).toContain(`icon-${value}`);
    });
  });

  it('should have correct rating values', () => {
    // Verify the rating scale is -1 to +1 with 0.5 increments
    expect(RATING.STRONGLY_DISAGREE).toBe(-1);
    expect(RATING.DISAGREE).toBe(-0.5);
    expect(RATING.NEUTRAL).toBe(0);
    expect(RATING.AGREE).toBe(0.5);
    expect(RATING.STRONGLY_AGREE).toBe(1);
  });

  describe('reactions mode', () => {
    it('applies the reaction variant class for a positive value', () => {
      render(<RatingButton rating={1} ratingMode="reactions" onClick={jest.fn()} />);
      expect(screen.getByRole('button')).toHaveClass('rating-button--reaction-love');
    });

    it('renders the emoji character instead of the thumbs icon', () => {
      render(<RatingButton rating={1} ratingMode="reactions" onClick={jest.fn()} />);
      // No RatingIcon in reaction mode
      expect(screen.queryByTestId('rating-icon')).not.toBeInTheDocument();
      expect(screen.getByRole('button').textContent).toContain('❤️');
    });

    it('submits the reaction value on click', () => {
      const onClick = jest.fn();
      render(<RatingButton rating={0.75} ratingMode="reactions" onClick={onClick} />);
      fireEvent.click(screen.getByRole('button'));
      expect(onClick).toHaveBeenCalledWith(0.75);
    });
  });

  describe('three-point mode', () => {
    it('labels the ends as plain agree / disagree', () => {
      render(<RatingButton rating={1} ratingMode="three-point" onClick={jest.fn()} />);
      expect(screen.getByRole('button')).toHaveAttribute('aria-label', 'Agree');
      expect(screen.getByRole('button')).toHaveClass('rating-button--strongly-agree');
    });

    it('shows a single thumb for the full value', () => {
      render(<RatingButton rating={-1} ratingMode="three-point" onClick={jest.fn()} />);
      expect(screen.getByTestId('rating-icon')).toHaveTextContent('icon--0.5');
    });

    it('submits the full value on click', () => {
      const onClick = jest.fn();
      render(<RatingButton rating={-1} ratingMode="three-point" onClick={onClick} />);
      fireEvent.click(screen.getByRole('button'));
      expect(onClick).toHaveBeenCalledWith(-1);
    });
  });

  describe('sound effects', () => {
    beforeEach(() => {
      jest.mocked(playClickSound).mockClear();
    });

    it('clicks by default', () => {
      render(<RatingButton rating={RATING.AGREE} onClick={jest.fn()} />);
      fireEvent.click(screen.getByRole('button'));

      expect(playClickSound).toHaveBeenCalledTimes(1);
    });

    it('stays silent when sound effects are off, and still rates', () => {
      const onClick = jest.fn();
      render(<RatingButton rating={RATING.AGREE} onClick={onClick} soundEffects={false} />);
      fireEvent.click(screen.getByRole('button'));

      expect(playClickSound).not.toHaveBeenCalled();
      expect(onClick).toHaveBeenCalledWith(RATING.AGREE);
    });
  });
});
