import { describe, expect, it } from 'vitest';
import { flowGeometry, labelTops, riverGeometry } from './flowPath';
import { rowOffsets, variableWindow, visibleWindow } from './visibleWindow';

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

describe('riverGeometry', () => {
  it('shares one scale for the actual line and the projection that starts today', () => {
    const geometry = riverGeometry([0, 100], [100, 50, -100], 4, 300, 100, 0);
    expect(geometry.points).toEqual([
      { x: 0, y: 50 },
      { x: 100, y: 0 },
    ]);
    expect(geometry.projectionPoints.map((p) => p.x)).toEqual([100, 200, 300]);
    expect(geometry.projection).toBe('M100,0 L200,25 L300,100');
    expect(geometry.area).toBe('M0,50 L100,0 L100,100 L0,100 Z');
    expect(geometry.zeroY).toBe(50);
  });

  it('draws nothing without values', () => {
    const geometry = riverGeometry([], [], 31, 300, 100);
    expect(geometry.line).toBe('');
    expect(geometry.area).toBe('');
  });
});

describe('labelTops', () => {
  it('keeps labels on the open side of the line', () => {
    expect(labelTops([{ x: 500, y: 30 }], 200, 150)).toEqual([36]);
    expect(labelTops([{ x: 500, y: 170 }], 200, 150)).toEqual([140]);
  });

  it('stacks labels that would touch into the next free row', () => {
    const tops = labelTops(
      [
        { x: 0, y: 30 },
        { x: 40, y: 50 },
        { x: 600, y: 30 },
      ],
      200,
      150,
    );
    expect(tops).toEqual([36, 86, 36]);
  });
});

describe('variableWindow', () => {
  const offsets = rowOffsets([40, 20, 20, 40, 20]);

  it('builds running offsets', () => {
    expect(offsets).toEqual([0, 40, 60, 80, 120, 140]);
  });

  it('finds the rows a viewport covers', () => {
    expect(variableWindow(offsets, 50, 40, 0)).toEqual({ start: 1, end: 4 });
    expect(variableWindow(offsets, 0, 10, 0)).toEqual({ start: 0, end: 1 });
    expect(variableWindow(offsets, 500, 100, 1)).toEqual({ start: 3, end: 5 });
  });

  it('is empty without rows', () => {
    expect(variableWindow([0], 0, 100)).toEqual({ start: 0, end: 0 });
  });
});
