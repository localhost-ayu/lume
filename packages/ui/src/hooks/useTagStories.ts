import {
  bubbleLayout,
  bubbleRadius,
  mergeSuggestions,
  pairKey,
  tagStories,
  type Bubble,
  type MergeSuggestion,
  type TagStory,
} from '@lume/core';
import type { Tag } from '@lume/db';
import { useCallback, useMemo } from 'react';
import { categoryColor } from '../theme/theme';
import { useActivePreset, useTags } from './data';
import { useLiveQuery, useStore } from './store';

export const tagPaletteSize = 6;
export const tagFieldSize = { width: 680, height: 420 };

const dismissedKey = 'tags.dismissedMerges';

export type TagView = {
  tag: Tag;
  story: TagStory;
  colorIndex: number;
  color: string;
  bubble: Bubble;
};

export function useTagStories() {
  const store = useStore();
  const preset = useActivePreset();
  const tags = useTags();
  const tagged = useLiveQuery('tags:tagged', (s) => s.tags.tagged());
  const dismissed = useLiveQuery(`settings:${dismissedKey}`, (s) =>
    s.settings.get<string[]>(dismissedKey),
  );

  const views: TagView[] = useMemo(() => {
    const list = tags.data ?? [];
    const stories = tagStories(
      list.map((tag) => tag.id),
      tagged.data ?? [],
    );
    const bubbles = bubbleLayout(
      stories.map((story) => bubbleRadius(story.spentCents)),
      tagFieldSize.width,
      tagFieldSize.height,
    );
    return list
      .map((tag, index) => {
        const stored = Number(tag.color);
        const colorIndex =
          tag.color !== null && Number.isInteger(stored) ? stored : index % tagPaletteSize;
        return {
          tag,
          story: stories[index] as TagStory,
          colorIndex,
          color: categoryColor(preset, colorIndex),
          bubble: bubbles[index] as Bubble,
        };
      })
      .sort((a, b) => b.story.spentCents - a.story.spentCents);
  }, [preset, tagged.data, tags.data]);

  const suggestions: MergeSuggestion[] = useMemo(
    () =>
      mergeSuggestions(
        views.map((view) => view.story),
        tagged.data ?? [],
        new Set(dismissed.data ?? []),
      ),
    [dismissed.data, tagged.data, views],
  );

  const palette = useMemo(
    () => Array.from({ length: tagPaletteSize }, (_, index) => categoryColor(preset, index)),
    [preset],
  );

  const merge = useCallback(
    async (sourceId: string, targetId: string) => {
      const done = await store.tags.merge(sourceId, targetId);
      return () => store.tags.undoMerge(done);
    },
    [store],
  );
  const remove = useCallback(
    async (id: string) => {
      await store.tags.remove(id);
      return () => store.tags.restore(id);
    },
    [store],
  );
  const dismiss = useCallback(
    (suggestion: MergeSuggestion) =>
      store.settings.set(dismissedKey, [
        ...(dismissed.data ?? []),
        pairKey(suggestion.sourceId, suggestion.targetId),
      ]),
    [dismissed.data, store],
  );
  const rename = useCallback((id: string, name: string) => store.tags.rename(id, name), [store]);
  const setColor = useCallback(
    (id: string, colorIndex: number) => store.tags.setColor(id, String(colorIndex)),
    [store],
  );

  return {
    views,
    suggestions,
    palette,
    loading: tags.loading || tagged.loading,
    error: tags.error ?? tagged.error,
    merge,
    remove,
    dismiss,
    rename,
    setColor,
  };
}
