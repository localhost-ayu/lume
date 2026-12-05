export type CsvRow = {
  line: number;
  cells: string[];
};

export function detectDelimiter(text: string): ',' | ';' {
  const sample = text.split(/\r?\n/).slice(0, 10).join('\n');
  const semicolons = sample.match(/;/g)?.length ?? 0;
  const commas = sample.match(/,/g)?.length ?? 0;
  return semicolons > commas ? ';' : ',';
}

export function parseCsv(text: string, delimiter = detectDelimiter(text)): CsvRow[] {
  const rows: CsvRow[] = [];
  let cells: string[] = [];
  let cell = '';
  let quoted = false;
  let line = 1;
  let rowLine = 1;

  const endRow = () => {
    cells.push(cell);
    if (cells.some((value) => value.trim() !== '')) {
      rows.push({ line: rowLine, cells: cells.map((value) => value.trim()) });
    }
    cells = [];
    cell = '';
  };

  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') {
        cell += '"';
        index++;
      } else if (char === '"') {
        quoted = false;
      } else {
        if (char === '\n') {
          line++;
        }
        cell += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === delimiter) {
      cells.push(cell);
      cell = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[index + 1] === '\n') {
        index++;
      }
      endRow();
      line++;
      rowLine = line;
    } else {
      cell += char;
    }
  }
  if (cell !== '' || cells.length > 0) {
    endRow();
  }
  return rows;
}

export function tableStart(rows: readonly CsvRow[]): number {
  return rows.findIndex(
    (row, index) => row.cells.length >= 3 && rows[index + 1]?.cells.length === row.cells.length,
  );
}

export function headerKey(cells: readonly string[]): string {
  return cells
    .map((cell) =>
      cell
        .normalize('NFD')
        .replace(/\p{Diacritic}/gu, '')
        .toLowerCase()
        .trim(),
    )
    .join(',');
}
