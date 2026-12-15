export function neutralizeCsvCell(value: string | number | boolean | null | undefined): string {
  const str = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

export function formatCsvRow(cells: Array<string | number | boolean | null | undefined>): string {
  return cells
    .map((cell) => {
      const safe = neutralizeCsvCell(cell);
      const escaped = safe.replace(/"/g, '""');
      return `"${escaped}"`;
    })
    .join(",");
}

export function triggerFileDownload(
  filename: string,
  content: string,
  mimeType = "text/plain;charset=utf-8"
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
