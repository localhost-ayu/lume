export type ChangelogRelease = {
  version: string;
  groups: { title: string; items: string[] }[];
};

export function latestRelease(markdown: string): ChangelogRelease | null {
  let release: ChangelogRelease | null = null;
  for (const line of markdown.split(/\r?\n/)) {
    const heading = /^## \[([^\]]+)\]/.exec(line);
    if (heading) {
      if (release) {
        break;
      }
      release = { version: heading[1] ?? '', groups: [] };
      continue;
    }
    if (!release) {
      continue;
    }
    const group = /^### (.+)/.exec(line);
    if (group) {
      release.groups.push({ title: group[1] ?? '', items: [] });
      continue;
    }
    const item = /^- (.+)/.exec(line);
    const current = release.groups.at(-1);
    if (item && current) {
      current.items.push(item[1] ?? '');
    }
  }
  return release;
}
