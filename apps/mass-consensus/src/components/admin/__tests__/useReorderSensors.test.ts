/**
 * @jest-environment jsdom
 */

import { renderHook } from '@testing-library/react';
import { KeyboardSensor, PointerSensor } from '@dnd-kit/core';
import { REORDER_ACTIVATION_DISTANCE, useReorderSensors } from '../useReorderSensors';

describe('useReorderSensors', () => {
  it('drags by pointer (mouse and touch) and by keyboard', () => {
    const { result } = renderHook(() => useReorderSensors());
    const kinds = result.current.map((descriptor) => descriptor.sensor);

    expect(kinds).toEqual([PointerSensor, KeyboardSensor]);
  });

  it('starts a pointer drag only after a small move, so a tap on the grip stays a tap', () => {
    const { result } = renderHook(() => useReorderSensors());
    const pointer = result.current[0];

    expect(pointer.options).toEqual(
      expect.objectContaining({
        activationConstraint: { distance: REORDER_ACTIVATION_DISTANCE },
      })
    );
    expect(REORDER_ACTIVATION_DISTANCE).toBeGreaterThan(0);
  });
});
