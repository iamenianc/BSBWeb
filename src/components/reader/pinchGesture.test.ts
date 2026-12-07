import { describe, expect, it } from 'vitest';
import { classifyGestureScale, classifyPinchDistance } from './pinchGesture';

describe('pinchGesture', () => {
  it('ignores tiny jitter and sub-threshold movements', () => {
    expect(classifyPinchDistance(120, 112)).toBeNull();
    expect(classifyPinchDistance(120, 130)).toBeNull();
    // Tiny finger separation shouldn't trigger on minor 8px wobble
    expect(classifyPinchDistance(40, 32)).toBeNull();
    expect(classifyPinchDistance(40, 48)).toBeNull();
  });

  it('triggers BOOKS on zoom-out motion (fingers moving together)', () => {
    expect(classifyPinchDistance(150, 118)).toBe('BOOKS');
    // Wide starting span triggers reliably via absolute pixel delta
    expect(classifyPinchDistance(300, 250)).toBe('BOOKS');
  });

  it('triggers DISPLAY on zoom-in motion (fingers spreading apart)', () => {
    expect(classifyPinchDistance(120, 152)).toBe('DISPLAY');
    // Wide starting span triggers reliably via absolute pixel delta
    expect(classifyPinchDistance(280, 330)).toBe('DISPLAY');
  });

  it('classifies Safari GestureEvent scale fallback accurately', () => {
    expect(classifyGestureScale(1.0)).toBeNull();
    expect(classifyGestureScale(0.92)).toBeNull();
    expect(classifyGestureScale(1.08)).toBeNull();
    expect(classifyGestureScale(0.82)).toBe('BOOKS');
    expect(classifyGestureScale(1.2)).toBe('DISPLAY');
  });
});
