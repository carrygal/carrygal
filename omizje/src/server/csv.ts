import "server-only";

function cell(v: string | number | null | undefined) {
  const s = v === null || v === undefined ? "" : String(v);
  // Neutralise spreadsheet formula injection.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[";\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function slugify(s: string) {
  return (
    s
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^\w]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .toLowerCase()
      .slice(0, 60) || "izvoz"
  );
}

/** Semicolon-separated CSV with BOM: opens correctly in Excel with Slovenian locale. */
export function csvResponse(rows: (string | number | null | undefined)[][], name: string) {
  const body = "\uFEFF" + rows.map((r) => r.map(cell).join(";")).join("\r\n");
  return new Response(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${slugify(name)}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
