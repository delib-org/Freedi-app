import {
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type SensorDescriptor,
  type SensorOptions,
} from '@dnd-kit/core';
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable';

/** How far (px) the grip must move before a drag starts, so a tap still taps. */
export const REORDER_ACTIVATION_DISTANCE = 4;

/**
 * Sensors for the admin reorder lists. The drag listeners sit on the grip
 * handle only, and the handle's CSS sets `touch-action: none`, so on a phone a
 * finger on the grip drags while a finger anywhere else still scrolls.
 */
export function useReorderSensors(): SensorDescriptor<SensorOptions>[] {
  return useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: REORDER_ACTIVATION_DISTANCE },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );
}
