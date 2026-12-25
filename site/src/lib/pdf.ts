/** Draws one page with lines of text, which is enough for a sample invoice. The format is PDF 1.4 with a built-in face. */
type Line = { x: number; y: number; size: number; text: string; bold?: boolean };

function draw(lines: Line[], rules: number[]): Blob {
  const safe = (s: string) => s.replace(/[^\x20-\x7e]/g, '?').replace(/([\\()])/g, '\\$1');
  const ink = [
    ...lines.map((l) => `BT /${l.bold ? 'B' : 'R'} ${l.size} Tf ${l.x} ${l.y} Td (${safe(l.text)}) Tj ET`),
    ...rules.map((y) => `0.6 w 50 ${y} m 370 ${y} l S`),
  ].join('\n');
  const parts = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 420 595] /Contents 4 0 R /Resources << /Font << /R 5 0 R /B 6 0 R >> >> >>',
    `<< /Length ${ink.length} >>\nstream\n${ink}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>',
  ];
  let file = '%PDF-1.4\n';
  const at = parts.map((p, i) => {
    const here = file.length;
    file += `${i + 1} 0 obj\n${p}\nendobj\n`;
    return here;
  });
  const table = file.length;
  file += `xref\n0 ${parts.length + 1}\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${parts.length + 1} /Root 1 0 R >>\nstartxref\n${table}\n%%EOF\n`;
  return new Blob([file], { type: 'application/pdf' });
}

export type Sample = { site: string; number: number; dollars: number; account: string };

/** An invoice that nobody owes, to try the invoice desk with. Every one is different, so nobody else has used it. */
export const sampleInvoice = ({ site, number, dollars, account }: Sample): Blob =>
  draw(
    [
      { x: 50, y: 520, size: 26, text: `Invoice ${number}`, bold: true },
      { x: 50, y: 494, size: 12, text: site },
      { x: 50, y: 462, size: 11, text: 'To: Your Company' },
      { x: 50, y: 404, size: 11, text: 'Website, December 2026' },
      { x: 320, y: 404, size: 11, text: dollars.toFixed(2) },
      { x: 50, y: 376, size: 11, text: 'Total, US dollars', bold: true },
      { x: 320, y: 376, size: 11, text: dollars.toFixed(2), bold: true },
      { x: 50, y: 326, size: 11, text: 'Please pay to this Stellar account:' },
      { x: 50, y: 308, size: 8, text: account },
      { x: 50, y: 262, size: 9, text: 'This is a sample. Nobody owes this money.' },
    ],
    [394, 366],
  );
