// Read a CSV export into rows of { column: value }.
export function parseCsv(text) {
  const lines = text.split("\n");
  const head = lines[0].split(",");
  return lines.slice(1).map((line) => {
    const cells = line.split(",");
    return Object.fromEntries(head.map((h, i) => [h, cells[i]]));
  });
}
