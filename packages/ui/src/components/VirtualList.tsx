import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { rowOffsets, variableWindow } from './visibleWindow';

type VirtualListProps<T> = {
  items: readonly T[];
  rowHeight: number;
  heightOf?: (item: T) => number;
  renderRow: (item: T, index: number) => ReactNode;
  getKey: (item: T) => string;
  className?: string;
  scrollToIndex?: number;
  label: string;
};

export function VirtualList<T>({
  items,
  rowHeight,
  heightOf,
  renderRow,
  getKey,
  className,
  scrollToIndex,
  label,
}: VirtualListProps<T>) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState({ scrollTop: 0, height: 600 });
  const offsets = useMemo(
    () => rowOffsets(items.map((item) => (heightOf ? heightOf(item) : rowHeight))),
    [items, heightOf, rowHeight],
  );

  useEffect(() => {
    const element = containerRef.current;
    if (!element) {
      return;
    }
    const update = () =>
      setViewport({ scrollTop: element.scrollTop, height: element.clientHeight });
    const observer = new ResizeObserver(update);
    observer.observe(element);
    element.addEventListener('scroll', update, { passive: true });
    return () => {
      observer.disconnect();
      element.removeEventListener('scroll', update);
    };
  }, []);

  useEffect(() => {
    const element = containerRef.current;
    if (!element || scrollToIndex === undefined || scrollToIndex < 0) {
      return;
    }
    const top = offsets[scrollToIndex] ?? 0;
    const bottom = offsets[scrollToIndex + 1] ?? top;
    if (top < element.scrollTop) {
      element.scrollTop = top;
    } else if (bottom > element.scrollTop + element.clientHeight) {
      element.scrollTop = bottom - element.clientHeight;
    }
  }, [scrollToIndex, offsets]);

  const { start, end } = variableWindow(offsets, viewport.scrollTop, viewport.height);

  return (
    <div ref={containerRef} className={className} role="rowgroup" aria-label={label}>
      <div style={{ height: offsets.at(-1) ?? 0, position: 'relative' }}>
        {items.slice(start, end).map((item, offset) => (
          <div
            key={getKey(item)}
            style={{
              position: 'absolute',
              top: offsets[start + offset] ?? 0,
              left: 0,
              right: 0,
              height: (offsets[start + offset + 1] ?? 0) - (offsets[start + offset] ?? 0),
            }}
          >
            {renderRow(item, start + offset)}
          </div>
        ))}
      </div>
    </div>
  );
}
