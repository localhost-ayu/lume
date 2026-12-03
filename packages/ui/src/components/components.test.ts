import { describe, expect, it } from 'vitest';
import { flowGeometry } from './flowPath';
import { visibleWindow } from './visibleWindow';

describe('visibleWindow', () => {
  it('renders only the rows in view plus overscan', () => {
    expect(visibleWindow(1000, 32, 3200, 320, 2)).toEqual({ start: 98, end: 113 });
  });

  it('clamps to the list bounds', () => {
    expect(visibleWindow(5, 32, 0, 600)).toEqual({ start: 0, end: 5 });
    expect(visibleWindow(0, 32, 0, 600)).toEqual({ start: 0, end: 0 });
  });
});

describe('flowGeometry', () => {
  it('maps values across the width with zero inside the range', () => {
    const geometry = flowGeometry([0, 100, -100], 200, 100, 0);
    expect(geometry.points).toEqual([
      { x: 0, y: 50 },
      { x: 100, y: 0 },
      { x: 200, y: 100 },
    ]);
    expect(geometry.zeroY).toBe(50);
    expect(geometry.line).toBe('M0,50 L100,0 L200,100');
    expect(geometry.area).toBe('M0,50 L100,0 L200,100 L200,50 L0,50 Z');
  });

  it('handles flat and empty series', () => {
    expect(flowGeometry([0, 0], 100, 50, 0).points.every((p) => p.y === 25)).toBe(true);
    expect(flowGeometry([], 100, 50).line).toBe('');
  });
});

describe('flowGeometry slots', () => {
  it('spaces points over the full month even when only part of it has passed', () => {
    const geometry = flowGeometry([0, 10], 300, 100, 0, 4);
    expect(geometry.points.map((p) => p.x)).toEqual([0, 100]);
  });
});
