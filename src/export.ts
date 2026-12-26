import { usd } from './money';
import type { Moment } from './stats';

export const WHAT: Record<string, string> = { created: 'Started', deposited: 'Put in', early_asked: 'Asked to open early', early_cancelled: 'Kept it shut', opened: 'Opened', contributed: 'Someone added', taken: 'Took out' };
export const explorer = (tx: string): string => `https://stellar.expert/explorer/testnet/tx/${tx}`;
const exact = (amount: bigint | null) => { if (amount === null) return ''; const s = amount.toString().padStart(8, '0'); return `${s.slice(0, -7)}.${s.slice(-7)}`.replace(/0{1,5}$/, ''); };
/** Quotes everything, and stops spreadsheets from running a vault's name as a formula. */
const cell = (text: string) => `"${(/^[=+\-@\t\r]/.test(text) ? `'${text}` : text).replace(/"/g, '""')}"`;

export function csv(moments: Moment[], name: (id: number) => string): string {
  const rows = moments.map(m => [new Date(m.at).toISOString(), name(m.vaultId), WHAT[m.type] ?? m.type, exact(m.amount), m.amount === null ? '' : 'USDC', m.txHash && explorer(m.txHash)]);
  return '\ufeff' + [['Date (UTC)', 'Vault', 'What happened', 'Amount', 'Currency', 'On Stellar'], ...rows].map(r => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

/** A plain one-column PDF, written by hand so the app doesn't need a library for it. */
export function pdf(moments: Moment[], name: (id: number) => string, title: string, note: string): Uint8Array<ArrayBuffer> {
  const plain = (s: string) => s.normalize('NFKD').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[^\x20-\x7e]/g, c => (/\p{M}/u.test(c) ? '' : '?')).replace(/[\\()]/g, c => '\\' + c);
  const lines = moments.map(m => [new Date(m.at).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }), name(m.vaultId).slice(0, 34), WHAT[m.type] ?? m.type, m.amount === null ? '' : usd(m.amount), m.txHash.slice(0, 10)]);
  const EACH = 44, pages: string[] = [], X = [48, 130, 320, 440, 505], text = (x: number, y: number, size: number, s: string, bold = false) => `BT /F${bold ? 2 : 1} ${size} Tf ${x} ${y} Td (${plain(s)}) Tj ET\n`;
  for (let i = 0; i === 0 || i < lines.length; i += EACH) {
    let s = i ? '' : text(48, 790, 20, title, true) + text(48, 770, 9, note), y = i ? 790 : 742;
    ['Date', 'Vault', 'What happened', 'Amount', 'Stellar ID'].forEach((h, c) => { s += text(X[c]!, y, 9, h, true); });
    for (const row of lines.slice(i, i + EACH)) { y -= 15.5; row.forEach((t, c) => { s += text(X[c]!, y, 9, t); }); }
    pages.push(s + text(48, 30, 8, `Page ${pages.length + 1}. Test money on Stellar's test network. Dates are in your own time zone.`));
  }
  const objects = ['<</Type/Catalog/Pages 2 0 R>>', `<</Type/Pages/Kids[${pages.map((_, i) => `${5 + i * 2} 0 R`).join(' ')}]/Count ${pages.length}>>`, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>', '<</Type/Font/Subtype/Type1/BaseFont/Helvetica-Bold>>'];
  for (const [i, s] of pages.entries()) objects.push(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Resources<</Font<</F1 3 0 R/F2 4 0 R>>>>/Contents ${6 + i * 2} 0 R>>`, `<</Length ${s.length}>>\nstream\n${s}endstream`);
  let out = '%PDF-1.4\n';
  const starts = objects.map((o, i) => { const at = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return at; }), xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${starts.map(n => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<</Size ${objects.length + 1}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`;
  return Uint8Array.from(out, c => c.charCodeAt(0));
}
export function save(name: string, content: BlobPart, type: string): void {
  const url = URL.createObjectURL(new Blob([content], { type })), a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
