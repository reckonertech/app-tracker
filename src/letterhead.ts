// Company header used on every PDF and Excel export
const COMPANY = 'RECKONER TECHNICAL SERVICES (OPC) PRIVATE LIMITED';
const ADDRESS = 'Registered Address: H. No. 111, Ward No. 2, Saoner, Nagpur, Maharashtra – 441102';
const LOGO = './app-icon-192.png';
type Rows = (string | number)[][];
const esc = (s: unknown) => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

// The logo is read in advance so it is already inside the page when printing starts
let logoData = new URL(LOGO, location.href).href;
fetch(LOGO).then(r => r.ok ? r.blob() : Promise.reject()).then(blob => {
  const reader = new FileReader();
  reader.onload = () => { logoData = String(reader.result); };
  reader.readAsDataURL(blob);
}).catch(() => {});

export function printDoc(title: string, head: string[], rows: Rows) {
  const win = window.open('', '_blank');
  if (!win) return alert('Allow pop-ups to save the PDF.');
  const tr = (r: (string | number)[], tag: string) => `<tr>${r.map(v => `<${tag}>${esc(v)}</${tag}>`).join('')}</tr>`;
  win.document.write(`<title>${esc(title)}</title><style>body{font:12px sans-serif;margin:24px}header{display:flex;align-items:center;gap:14px;border-bottom:2px solid #000;padding-bottom:10px}header img{width:70px;height:70px;object-fit:contain}h1{font-size:16px;margin:0 0 4px}p{margin:0}h2{font-size:14px}table{border-collapse:collapse;width:100%}thead{display:table-header-group}td,th{border:1px solid #999;padding:5px;text-align:left}</style>
    <header><img src="${logoData}" alt="Logo"><div><h1>${COMPANY}</h1><p>${ADDRESS}</p></div></header>
    <h2>${esc(title)}</h2><table>${head.length ? `<thead>${tr(head, 'th')}</thead>` : ''}<tbody>${rows.map(r => tr(r, 'td')).join('')}</tbody></table>`);
  win.document.close();
  // print only after the logo has loaded
  const logo = win.document.querySelector('img')!;
  const print = () => { win.focus(); win.print(); };
  if (logo.complete) print(); else logo.onload = logo.onerror = print;
}

export async function excelFile(filename: string, title: string, head: string[], rows: Rows) {
  const ExcelJS = (await import('exceljs')).default;
  const book = new ExcelJS.Workbook(), sheet = book.addWorksheet(title.slice(0, 31));
  sheet.columns = head.map((h, i) => ({ width: Math.min(45, Math.max(14, h.length + 4, ...rows.map(r => String(r[i] ?? '').length + 2))) }));
  [COMPANY, ADDRESS, title].forEach((text, i) => {
    sheet.mergeCells(i + 1, 2, i + 1, Math.max(head.length, 6));
    const cell = sheet.getCell(i + 1, 2);
    cell.value = text;
    cell.font = { bold: i !== 1, size: i === 0 ? 14 : 11 };
    sheet.getRow(i + 1).height = 22;
  });
  try {
    const bytes = await (await fetch(LOGO)).arrayBuffer();
    sheet.addImage(book.addImage({ buffer: bytes as any, extension: 'png' }), { tl: { col: 0.1, row: 0.1 }, ext: { width: 72, height: 72 } });
  } catch {} // the report is still useful without the logo
  sheet.addRow([]);
  const header = sheet.addRow(head);
  header.font = { bold: true };
  header.eachCell(c => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFDF5DC' } }; });
  rows.forEach(r => sheet.addRow(r));
  const blob = new Blob([await book.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: filename });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}