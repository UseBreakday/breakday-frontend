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

/** Generate the statement on-device without sending account data to a PDF service. */
export function pdf(moments: Moment[], name: (id: number) => string, title: string, note: string): Uint8Array<ArrayBuffer> {
  const plain = (s: string) => s.normalize('NFKD').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[^\x20-\x7e]/g, c => (/\p{M}/u.test(c) ? '' : '?')).replace(/[\\()]/g, c => '\\' + c);
  const blue = '0.016 0.24 0.96', ink = '0.06 0.12 0.23', grey = '0.31 0.38 0.48';
  const [period, wallet] = note.split('. Wallet ');
  const sample = /sample/i.test(title);
  const date = (at: number) => new Date(at).toLocaleDateString('en-GB', {day:'2-digit',month:'short',year:'numeric'});
  const issued = date(Date.now());
  const money = (n: bigint) => exact(n).replace(/\B(?=(\d{3})+\.)/g, ',');
  const rows = moments.map(m => {
    const credit = m.type === 'deposited' || m.type === 'contributed';
    const debit = m.type === 'taken' || m.type === 'opened';
    return {m, incoming: credit ? m.amount : null, outgoing: debit ? m.amount : null};
  });
  const total = (key: 'incoming'|'outgoing') => money(rows.reduce((sum,r)=>sum+(r[key] ?? 0n),0n));
  const labels: Record<string,string> = {created:'Vault created',deposited:'Deposit',contributed:'Contribution',taken:'Withdrawal',opened:'Vault opened',early_asked:'Early request',early_cancelled:'Request cancelled'};
  const pages: string[] = [], each = 23, count = Math.max(1, Math.ceil(rows.length / each));
  for (let page = 0; page < count; page++) {
    let s = '';
    const box = (x:number,y:number,w:number,h:number,color:string) => { s += `${color} rg ${x} ${y} ${w} ${h} re f\n`; };
    const text = (x:number,y:number,size:number,value:string,color=ink,bold=false,width=520,right=false) => {
      // Conservative width for names, fixed digit widths for right-aligned amounts.
      const length = right ? [...value].reduce((n,c)=>n+('.,'.includes(c)?.278:.556),0) : /^[0-9.,]+$/.test(value) ? value.length*.56 : value.length*.84;
      const scale = Math.min(1,width / Math.max(1,length*size));
      const start = right ? x-length*size*scale : x;
      s += `BT ${color} rg /F${bold?2:1} ${size} Tf ${(100*scale).toFixed(2)} Tz ${start.toFixed(2)} ${y} Td (${plain(value)}) Tj ET\n`;
    };
    box(0,837,595,5,blue);
    // Vector artwork from public/icon.svg in PDF coordinates.
    s += `q .058 0 0 -.058 49 809 cm ${blue} rg
-152 102 m -152 17 -83 -52 2 -52 c 398 -52 l 483 -52 552 17 552 102 c 552 498 l 552 583 483 652 398 652 c 2 652 l -83 652 -152 583 -152 498 c f
1 1 1 rg 44 60 m 126 60 l 144 145 l 89 145 l h 137 18 m 235 18 l 208 145 l 164 145 l h 246 60 m 328 60 l 283 145 l 228 145 l h
16 162 m 254 162 l 400 162 402 338 296 364 c 424 391 410 582 254 582 c 16 582 l h
96 309 m 292 309 l 292 258 248 217 194 217 c 140 217 96 258 96 309 c h
172 458 m 154 516 l 230 516 l 212 458 l 242 438 229 392 192 392 c 155 392 142 438 172 458 c f* Q\n`;
    text(92,784,21,'Breakday',ink,true);
    // High-contrast dated seal in the header on every page.
    const circle = (r:number) => {
      const k = +(r*.552285).toFixed(3);
      return `${r} 0 m ${r} ${k} ${k} ${r} 0 ${r} c ${-k} ${r} ${-r} ${k} ${-r} 0 c ${-r} ${-k} ${-k} ${-r} 0 ${-r} c ${k} ${-r} ${r} ${-k} ${r} 0 c h`;
    };
    s += `q .995 .105 -.105 .995 488 754 cm ${blue} RG 0.94 0.96 1 rg 3 w ${circle(61)} B 1 w ${circle(55)} S\n`;
    box(-65,-13,130,28,blue);
    text(-51,-5,17,'BREAKDAY','1 1 1',true);
    text(-18,36,9,'ISSUED',blue,true);
    text(-34,21,12,issued,blue,true);
    text(sample?-24:-26,-29,11,sample?'SAMPLE':'TESTNET',blue,true);
    text(-18,-42,8,'STELLAR',blue,true);
    s+='Q\n';
    text(40,733,26,'Statement of account',ink,true);
    text(40,712,11,period ?? '',grey);
    text(40,690,9,'WALLET',blue,true);
    text(97,690,9,wallet || (sample?'Sample account':'Address unavailable'),ink,false,342);
    box(40,612,515,60,'0.94 0.96 1');
    ['MONEY IN  /  USDC','MONEY OUT  /  USDC','ACTIVITY RECORDS'].forEach((label,i)=>{
      const x=53+i*174;
      text(x,651,8,label,grey,true);
      const value=[total('incoming'),total('outgoing'),String(rows.length)][i]!;
      text(x,625,16,value,blue,true,150);
    });
    box(40,570,515,26,ink);
    const xs=[48,119,247,343,416,474];
    ['Date','Vault','Activity','In (USDC)','Out (USDC)','Reference'].forEach((h,i)=>text(xs[i]!,580,8,h,'1 1 1',true));
    rows.slice(page*each,(page+1)*each).forEach(({m,incoming,outgoing},i)=>{
      const y=554-i*19;
      if(i%2)box(40,y-6,515,19,'0.967 0.976 0.99');
      text(48,y,8.5,date(m.at),grey);
      text(119,y,8.5,name(m.vaultId),ink,false,122);
      text(247,y,8.5,labels[m.type] ?? m.type,ink,false,91);
      if(incoming!==null)text(382,y,8.5,money(incoming),blue,true,78,true);
      if(outgoing!==null)text(461,y,8.5,money(outgoing),ink,true,76,true);
      text(474,y,8,m.txHash.slice(0,12)||'-',grey,false,74);
    });
    box(40,123,515,1,'0.84 0.88 0.94');
    text(40,101,10,'Vault activity  /  Test USDC',ink,true);
    text(40,84,9,'Totals include recorded amounts only. Dates use your local time zone.',grey);
    text(40,70,9,'References show the first 12 characters of each transaction ID.',grey);
    text(40,56,9,'Test funds have no cash value. This statement is not proof of funds.',grey);
    text(40,28,9,'usedaybreak.org',blue,true);
    text(482,28,9,`Page ${page+1} of ${count}`,grey);
    pages.push(s);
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
