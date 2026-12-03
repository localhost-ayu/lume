import { useEffect, useRef, useState, type ReactNode } from 'react';
import { visibleWindow } from './visibleWindow';

type VirtualListProps<T> = {
  items: readonly T[];
  rowHeight: number;
  renderRow: (item: T, index: number) => ReactNode;
  getKey: (item: T) => string;
  className?: string;
  scrollToIndex?: number;
  label: string;
};

export function VirtualList<T>({
  items,
  rowHeight,
  renderRow,
  getKey,
  className,
  scrollToIndex,
  label,
}: VirtualListProps<T>) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState({ scrollTop: 0, height: 600 });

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
    const top = scrollToIndex * rowHeight;
    if (top < element.scrollTop) {
      element.scrollTop = top;
    } else if (top + rowHeight > element.scrollTop + element.clientHeight) {
      element.scrollTop = top + rowHeight - element.clientHeight;
    }
  }, [scrollToIndex, rowHeight]);

  const { start, end } = visibleWindow(
    items.length,
    rowHeight,
    viewport.scrollTop,
    viewport.height,
  );

  return (
    <div ref={containerRef} className={className} role="rowgroup" aria-label={label}>
      <div style={{ height: items.length * rowHeight, position: 'relative' }}>
        {items.slice(start, end).map((item, offset) => (
          <div
            key={getKey(item)}
            style={{
              position: 'absolute',
              top: (start + offset) * rowHeight,
              left: 0,
              right: 0,
              height: rowHeight,
            }}
          >
            {renderRow(item, start + offset)}
          </div>
        ))}
      </div>
    </div>
  );
}
