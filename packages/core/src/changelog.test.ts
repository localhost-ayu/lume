import { describe, expect, it } from 'vitest';
import { latestRelease } from './changelog';

const markdown = `# Changelog

Intro text.

## [0.5.0] - 2026-12-04

New look.

### Added

- Screens for recurrences.
- Backup timeline.

### Fixed

- Onboarding copy.

## [0.4.0] - 2026-12-03

### Added

- Moon identity.
`;

describe('latestRelease', () => {
  it('reads only the newest release, grouped by heading', () => {
    expect(latestRelease(markdown)).toEqual({
      version: '0.5.0',
      groups: [
        { title: 'Added', items: ['Screens for recurrences.', 'Backup timeline.'] },
        { title: 'Fixed', items: ['Onboarding copy.'] },
      ],
    });
  });

  it('returns null without releases', () => {
    expect(latestRelease('# Changelog\n')).toBeNull();
  });
});
