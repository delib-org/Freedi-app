'use client';

/**
 * SwipeCard Component
 *
 * Displays a proposal card with swipe gesture and throw animation support.
 *
 * Interaction modes:
 * - Manual swipe (touch/mouse): Swipe left/right to rate
 * - Button clicks: the rating buttons along the bottom of the card, one above
 *   each swipe zone, rate with precise values
 *
 * Rating scale (-1 to +1):
 * - Strong swipe right (>160px) = +1 (Strongly Agree)
 * - Moderate swipe right (>80px) = +0.5 (Agree)
 * - Moderate swipe left (<-80px) = -0.5 (Disagree)
 * - Strong swipe left (<-160px) = -1 (Strongly Disagree)
 */

import React, { useRef, useState, useEffect, useCallback } from 'react';
import { Statement } from '@freedi/shared-types';
import { useTranslation } from '@freedi/shared-i18n/next';
import clsx from 'clsx';
import Image from 'next/image';
import { SWIPE, ZONES } from '@/constants/common';
import {
  CARD_IMAGE_INTRINSIC,
  CARD_IMAGE_SIZES,
  isOptimizableImageUrl,
} from '@/lib/utils/imageOptimization';
import { useVisualScale } from './visualScale';
import type { EvaluationScaleKey } from '@freedi/shared-types';
import { playWhooshSound } from './soundEffects';
import RatingButton from '../RatingButton';
import type { RatingValue } from '../RatingButton';
import EvaluationFace from '@/components/icons/EvaluationFace';
import InlineMarkdown from '@/components/shared/InlineMarkdown';
import { getParagraphsText } from '@/lib/utils/paragraphUtils';
import { calculateInitialZone, centerZoneIndex, isVerticalSwipeComplete } from './swipeZones';
import SwipeConfirmation from './SwipeConfirmation';
import { BOTTOM_NAV_ATTR, calculateFitHeight, decideGestureAxis } from './cardFit';
import type { GestureAxis } from './cardFit';

export interface SwipeCardProps {
  statement: Statement;
  onSwipe: (rating: RatingValue) => void | Promise<void>;
  /** A rating button on the card was pressed. Without it the card has no buttons. */
  onRate?: (rating: RatingValue) => void;
  /** The participant's earlier rating of this card, highlighted on its button. */
  selectedRating?: RatingValue;
  /** Evaluation scale; undefined = five-step agree-disagree (default). */
  ratingMode?: EvaluationScaleKey;
  totalCards: number;
  currentIndex: number;
  programmaticThrow?: { rating: RatingValue; direction: 'left' | 'right' } | null;
  onCommentClick?: () => void;
  /** Present only for admins: opens the card image sheet. */
  onImageEditClick?: () => void;
  /** Play swipe and button sounds. Off when the survey admin silenced sound effects. */
  soundEffects?: boolean;
}


export default function SwipeCard({
  statement,
  onSwipe,
  onRate,
  selectedRating,
  ratingMode,
  totalCards,
  currentIndex,
  programmaticThrow,
  onCommentClick,
  onImageEditClick,
  soundEffects = true,
}: SwipeCardProps) {
  const { t, tWithParams } = useTranslation();
  const playWhoosh = useCallback(() => {
    if (soundEffects) playWhooshSound();
  }, [soundEffects]);
  const imageUrl = statement.imagesURL?.main;
  // The text under the title: embedded paragraphs, or the cached preview of
  // paragraph child statements. Skipped when it only repeats the title.
  const bodyText = (getParagraphsText(statement.paragraphs) || statement.description || '').trim();
  const body = bodyText !== statement.statement?.trim() ? bodyText : '';

  // Ordered left→right, one zone per step (five, or three on the -1 · 0 · +1
  // scale). Shared cross-app scale so the swipe zones, center value and
  // confirmation match the buttons exactly.
  const scale = useVisualScale(ratingMode);
  const totalZones = scale.length;
  const centerZone = centerZoneIndex(totalZones);

  const [dragStart, setDragStart] = useState<number | null>(null);
  const [dragX, setDragX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [isThrowing, setIsThrowing] = useState(false);
  const [throwDirection, setThrowDirection] = useState<'left' | 'right' | 'up' | null>(
    null
  );
  const [isEntering, setIsEntering] = useState(true);
  const [isTouchDevice, setIsTouchDevice] = useState(false);

  // Synchronous ref guard to prevent double-fires within the same render cycle
  const isThrowingRef = useRef(false);

  // Zone tracking
  const [, setCurrentZone] = useState<number | null>(null);
  const [dragStartZone, setDragStartZone] = useState<number | null>(null);
  const [isVerticalDrag, setIsVerticalDrag] = useState(false);
  const [highlightedZone, setHighlightedZone] = useState<number | null>(null);

  // Vertical tracking
  const [dragY, setDragY] = useState(0);
  const [dragStartY, setDragStartY] = useState<number | null>(null);

  // Confirmation for first few swipes (learning mode)
  const [showConfirmation, setShowConfirmation] = useState(false);
  const [pendingRating, setPendingRating] = useState<RatingValue | null>(null);
  const [pendingDirection, setPendingDirection] = useState<'left' | 'right' | 'up' | null>(null);

  const cardRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const animationFrameRef = useRef<number | null>(null);

  // Picture + text taller than their space scroll inside the card; the
  // rating row stays put. A touch on scrollable content waits to see whether
  // it is a scroll (vertical) or a swipe (horizontal).
  const [isContentScrollable, setIsContentScrollable] = useState(false);
  const [fitHeight, setFitHeight] = useState<number | null>(null);
  const gestureAxisRef = useRef<GestureAxis>('swipe');

  // Show confirmation for first 3 evaluations
  const LEARNING_MODE_COUNT = 3;
  const isLearningMode = currentIndex < LEARNING_MODE_COUNT;

  // Cleanup RAF on unmount
  useEffect(() => {
    return () => {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    };
  }, []);

  // Reset state when statement changes (new card)
  useEffect(() => {
    setDragX(0);
    setDragY(0);
    setDragStart(null);
    setDragStartY(null);
    setIsDragging(false);
    setIsThrowing(false);
    isThrowingRef.current = false;
    setThrowDirection(null);
    setIsEntering(true);
    setCurrentZone(null);
    setDragStartZone(null);
    setIsVerticalDrag(false);
    setHighlightedZone(null);

    const timer = setTimeout(() => {
      setIsEntering(false);
    }, SWIPE.CARD_ENTER_DURATION);

    return () => clearTimeout(timer);
  }, [statement.statementId]);

  // Cap the card so its rating row ends above the survey's fixed bottom bar
  useEffect(() => {
    const card = cardRef.current;
    const slot = card?.parentElement;
    if (!card || !slot) return;

    const measure = () => {
      const bar = document.querySelector<HTMLElement>(`[${BOTTOM_NAV_ATTR}]`);
      // The slot, not the card: the card's own box moves with its transforms
      const next = calculateFitHeight({
        viewportHeight: window.innerHeight,
        cardTopInDocument: slot.getBoundingClientRect().top + window.scrollY,
        bottomBarHeight: bar?.offsetHeight ?? 0,
      });
      setFitHeight((prev) => (prev === next ? prev : next));
    };

    measure();
    window.addEventListener('resize', measure);
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    observer?.observe(document.body);

    return () => {
      window.removeEventListener('resize', measure);
      observer?.disconnect();
    };
  }, []);

  // Does the picture + text overflow its space?
  useEffect(() => {
    const content = contentRef.current;
    if (!content) return;

    const check = () => {
      setIsContentScrollable(content.scrollHeight > content.clientHeight + 1);
    };

    content.scrollTop = 0; // A new card starts at its top
    check();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(check);
    observer.observe(content);
    Array.from(content.children).forEach((child) => observer.observe(child));

    return () => observer.disconnect();
  }, [statement.statementId, imageUrl, body, fitHeight]);

  // Handle drag start (touch/mouse)
  const handleDragStart = useCallback((clientX: number, clientY: number, isTouch: boolean) => {
    if (isThrowing || isThrowingRef.current || isEntering) return;
    setIsTouchDevice(isTouch);
    setDragStart(clientX);
    setDragStartY(clientY);
    setIsDragging(true);

    // Calculate starting zone
    const initialZone = calculateInitialZone(clientX, cardRef.current, totalZones);
    setDragStartZone(initialZone);
    setCurrentZone(initialZone); // Set current zone immediately
    setHighlightedZone(initialZone); // Show emoji on touched zone immediately

    // Check if center zone (special vertical-only behavior)
    if (initialZone === centerZone) {
      setIsVerticalDrag(true);
    } else {
      setIsVerticalDrag(false);
    }
  }, [isThrowing, isEntering, totalZones, centerZone]);

  // Handle drag move
  const handleDragMove = useCallback((clientX: number, clientY: number) => {
    if (dragStart === null || dragStartY === null || isThrowing || dragStartZone === null) return;

    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
    }

    animationFrameRef.current = requestAnimationFrame(() => {
      if (isVerticalDrag) {
        // CENTER ZONE: Vertical only (upward)
        const deltaY = clientY - dragStartY;
        // Only allow upward movement (negative deltaY)
        setDragY(Math.min(0, deltaY));
        setDragX(0); // Lock horizontal
      } else {
        // NORMAL: Horizontal drag with directional lock
        const deltaX = clientX - dragStart;

        // Universal directional lock based on zone position
        if (dragStartZone < centerZone) {
          // Negative zones (left of center) - only allow leftward movement
          setDragX(Math.min(0, deltaX));
        } else if (dragStartZone > centerZone) {
          // Positive zones (right of center) - only allow rightward movement
          setDragX(Math.max(0, deltaX));
        } else {
          // Center zone shouldn't reach here (isVerticalDrag handles it)
          setDragX(0);
        }
      }
    });
  }, [dragStart, dragStartY, dragStartZone, isThrowing, isVerticalDrag, centerZone]);

  // Reset drag state helper
  const resetDragState = useCallback(() => {
    setDragX(0);
    setDragY(0);
    setDragStart(null);
    setDragStartY(null);
    setIsDragging(false);
    setCurrentZone(null);
    setHighlightedZone(null);
    setDragStartZone(null);
    setIsVerticalDrag(false);
  }, []);

  // Handle drag end
  const handleDragEnd = useCallback(() => {
    if (dragStart === null || isThrowing || isThrowingRef.current) return;

    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
    }

    if (isVerticalDrag) {
      // CENTER ZONE: Check vertical threshold
      if (isVerticalSwipeComplete(dragY)) {
        const rating = scale[centerZone].value;

        if (isLearningMode) {
          // Show confirmation in learning mode
          setPendingRating(rating);
          setPendingDirection('up');
          setShowConfirmation(true);
          resetDragState(); // Reset card position while showing confirmation
        } else {
          // Direct throw without confirmation
          isThrowingRef.current = true;
          setIsThrowing(true);
          setThrowDirection('up');
          playWhoosh();
          setTimeout(() => onSwipe(rating), SWIPE.SWIPE_DURATION);
        }
      } else {
        resetDragState(); // Insufficient swipe
      }
    } else {
      // NORMAL: Check if horizontal drag meets minimum threshold
      const dragDistance = Math.abs(dragX);

      if (dragDistance >= ZONES.HORIZONTAL_SWIPE_THRESHOLD && dragStartZone !== null) {
        // Sufficient horizontal swipe - evaluate rating using the initially grabbed zone
        const rating = scale[dragStartZone].value;
        // Negative zones (left of center) throw left, positive zones (right of center) throw right
        const direction = dragStartZone < centerZone ? 'left' : 'right';

        if (isLearningMode) {
          // Show confirmation in learning mode
          setPendingRating(rating);
          setPendingDirection(direction);
          setShowConfirmation(true);
          resetDragState(); // Reset card position while showing confirmation
        } else {
          // Direct throw without confirmation
          isThrowingRef.current = true;
          setIsThrowing(true);
          setThrowDirection(direction);
          playWhoosh();
          setTimeout(() => onSwipe(rating), SWIPE.SWIPE_DURATION);
        }
      } else {
        // Insufficient swipe - return card to center
        resetDragState();
      }
    }
  }, [dragStart, dragY, dragX, dragStartZone, isVerticalDrag, isThrowing, onSwipe, resetDragState, isLearningMode, scale, centerZone, playWhoosh]);

  // Handle confirmation - user confirms their rating
  const handleConfirm = useCallback(() => {
    if (pendingRating === null || pendingDirection === null) return;

    setShowConfirmation(false);
    isThrowingRef.current = true;
    setIsThrowing(true);
    setThrowDirection(pendingDirection);
    playWhoosh();
    setTimeout(() => {
      onSwipe(pendingRating);
      setPendingRating(null);
      setPendingDirection(null);
    }, SWIPE.SWIPE_DURATION);
  }, [pendingRating, pendingDirection, onSwipe, playWhoosh]);

  // Handle cancel - user wants to change their mind
  const handleCancel = useCallback(() => {
    setShowConfirmation(false);
    setPendingRating(null);
    setPendingDirection(null);
    // Card already reset by resetDragState in handleDragEnd
  }, []);

  // Handle programmatic throw (from button clicks)
  useEffect(() => {
    if (programmaticThrow && !isThrowing && !isThrowingRef.current && !isEntering) {
      const { rating, direction } = programmaticThrow;

      isThrowingRef.current = true;
      setThrowDirection(direction);
      setIsThrowing(true);

      playWhoosh();

      setTimeout(() => {
        onSwipe(rating);
      }, SWIPE.SWIPE_DURATION);
    }
  }, [programmaticThrow, isThrowing, isEntering, onSwipe, playWhoosh]);

  // Setup touch event listeners with passive: false to allow preventDefault
  useEffect(() => {
    const card = cardRef.current;
    if (!card) return;

    const handleTouchMove = (e: TouchEvent) => {
      if (dragStart !== null && dragStartY !== null) {
        const touch = e.touches[0];

        if (gestureAxisRef.current === 'pending') {
          const axis = decideGestureAxis(touch.clientX - dragStart, touch.clientY - dragStartY);
          if (axis === 'pending') return;
          gestureAxisRef.current = axis;
          if (axis === 'scroll') {
            resetDragState(); // Let the content scroll natively
            return;
          }
        }

        e.preventDefault(); // Prevent scrolling while swiping
        handleDragMove(touch.clientX, touch.clientY);
      }
    };

    // Add with { passive: false } to allow preventDefault
    card.addEventListener('touchmove', handleTouchMove, { passive: false });

    return () => {
      card.removeEventListener('touchmove', handleTouchMove);
    };
  }, [dragStart, dragStartY, handleDragMove, resetDragState]);

  // Calculate rotation based on drag or throw
  const rotation = isThrowing
    ? (throwDirection === 'right' ? 30 : throwDirection === 'left' ? -30 : 0)
    : Math.max(-30, Math.min(30, (dragX / 100) * SWIPE.ROTATION_FACTOR));

  // CSS classes
  const cardClasses = clsx('swipe-card', {
    'swipe-card--dragging': isDragging,
    'swipe-card--throwing': isThrowing,
    'swipe-card--entering': isEntering,
    'swipe-card--idle': !isDragging && !isThrowing && !isEntering,
    'swipe-card--vertical-drag': isVerticalDrag,
    'swipe-card--with-image': Boolean(imageUrl),
    'swipe-card--with-ratings': Boolean(onRate),
    'swipe-card--fitted': fitHeight !== null,
    'swipe-card--scrollable': isContentScrollable,
  });

  return (
    <div
      ref={cardRef}
      className={cardClasses}
      role="article"
      aria-label={`${tWithParams('Proposal {{index}} of {{total}}', { index: currentIndex + 1, total: totalCards })}: ${statement.statement}`}
      tabIndex={0}
      style={{
        ...(fitHeight !== null && { '--swipe-card-fit-height': `${fitHeight}px` }),
        transform: isThrowing
          ? (throwDirection === 'up'
              ? `translateY(-1000px) rotate(0deg) scale(0.8)`
              : `translateX(${throwDirection === 'right' ? 1000 : -1000}px) rotate(${rotation}deg) scale(1)`)
          : isEntering
            ? `translateX(0) rotate(0) scale(0.8)`
            : isVerticalDrag
              ? `translateY(${dragY}px) rotate(0deg) scale(1)`
              : `translateX(${dragX}px) rotate(${rotation}deg) scale(1)`,
        opacity: isThrowing || isEntering ? 0 : 1,
        transition: isThrowing
          ? `transform ${SWIPE.SWIPE_DURATION}ms ease-out, opacity ${SWIPE.SWIPE_DURATION}ms ease-out`
          : isEntering
            ? `transform ${SWIPE.CARD_ENTER_DURATION}ms ease-out, opacity ${SWIPE.CARD_ENTER_DURATION}ms ease-out`
            : (isDragging ? 'none' : 'transform 0.2s'),
      } as React.CSSProperties}
      onTouchStart={(e) => {
        const touch = e.touches[0];
        const onScrollableContent =
          isContentScrollable && e.target instanceof Node && Boolean(contentRef.current?.contains(e.target));
        gestureAxisRef.current = onScrollableContent ? 'pending' : 'swipe';
        handleDragStart(touch.clientX, touch.clientY, true);
      }}
      onTouchEnd={handleDragEnd}
      onTouchCancel={handleDragEnd}
      onMouseDown={(e) => {
        if (!isTouchDevice) {
          handleDragStart(e.clientX, e.clientY, false);
        }
      }}
      onMouseMove={(e) => {
        if (!isTouchDevice && isDragging) {
          handleDragMove(e.clientX, e.clientY);
        }
      }}
      onMouseUp={() => {
        if (!isTouchDevice) {
          handleDragEnd();
        }
      }}
      onMouseLeave={() => {
        if (!isTouchDevice && isDragging) {
          handleDragEnd();
        }
      }}
    >
      {/* Swipe zones: invisible until one is grabbed */}
      <div className="swipe-card__zones">
        {scale.map((zone) => (
          <div
            key={zone.zoneIndex}
            className={clsx(
              'swipe-card__zone',
              highlightedZone === zone.zoneIndex && 'swipe-card__zone--active'
            )}
            aria-hidden="true"
          >
            <span className="swipe-card__zone-emoji">
              <EvaluationFace value={zone.value} mode={ratingMode} />
            </span>
          </div>
        ))}
      </div>

      {/* Suggestion number badge */}
      <div className="swipe-card__number">
        #{currentIndex + 1}
      </div>

      {/* Content wrapper (above zones) */}
      <div className="swipe-card__content-wrapper" ref={contentRef}>
        {imageUrl && (
          // Resized WebP/AVIF for the card's width instead of the full-size upload.
          // width/height only seed the aspect ratio; CSS sizes the picture.
          <Image
            className="swipe-card__image"
            src={imageUrl}
            alt={statement.imagesURL?.alt ?? ''}
            width={CARD_IMAGE_INTRINSIC.width}
            height={CARD_IMAGE_INTRINSIC.height}
            sizes={CARD_IMAGE_SIZES}
            loading="eager"
            unoptimized={!isOptimizableImageUrl(imageUrl)}
            draggable={false}
          />
        )}
        <div className="swipe-card__content">
          {statement.statement}
          {body && (
            <p className="swipe-card__body">
              <InlineMarkdown text={body} />
            </p>
          )}
        </div>
      </div>

      {/* Vertical indicator for center zone */}
      {isVerticalDrag && (
        <div className="swipe-card__vertical-indicator">↑</div>
      )}

      {/* Comment button */}
      {onCommentClick && !isThrowing && !isEntering && (
        <button
          className="swipe-card__comment-btn"
          type="button"
          onClick={(e) => { e.stopPropagation(); onCommentClick(); }}
          onTouchStart={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          aria-label={t('Add comment')}
        >
          💬
        </button>
      )}

      {onImageEditClick && !isThrowing && !isEntering && (
        <button
          className="swipe-card__image-btn"
          type="button"
          onClick={(e) => { e.stopPropagation(); onImageEditClick(); }}
          onTouchStart={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          aria-label={imageUrl ? t('Change image') : t('Add image')}
        >
          🖼️
        </button>
      )}

      {/* Rating buttons, one per zone. Pressing one must not start a swipe. */}
      {onRate && (
        <div
          className="swipe-card__ratings"
          onTouchStart={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
        >
          {scale.map((entry) => (
            <div
              key={entry.value}
              className={clsx(
                'swipe-card__rating',
                highlightedZone === entry.zoneIndex && 'swipe-card__rating--active'
              )}
            >
              <RatingButton
                rating={entry.value}
                ratingMode={ratingMode}
                onClick={onRate}
                disabled={isThrowing || isEntering}
                isSelected={selectedRating === entry.value}
                soundEffects={soundEffects}
              />
            </div>
          ))}
        </div>
      )}

      {/* Screen reader announcements */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {currentIndex + 1} {t('of')} {totalCards}
      </div>

      {/* Confirmation modal for learning mode - rendered via portal to escape card transforms */}
      {showConfirmation && pendingRating !== null && (
        <SwipeConfirmation
          rating={pendingRating}
          ratingMode={ratingMode}
          onCancel={handleCancel}
          onConfirm={handleConfirm}
        />
      )}
    </div>
  );
}
