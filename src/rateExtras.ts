// Navigate, photo, average, export and "rates near this application"
type Api = (action: string, payload?: any) => Promise<any>;
const esc = (s: unknown) => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
let api: Api, photoIds = new Set<string>();

export function initExtras(callApi: Api) {
  api = callApi;
  const form = document.getElementById('arForm')!;
  form.querySelector('button[type=submit]')!.insertAdjacentHTML('beforebegin',
    '<label class="col-span-2 block font-semibold"><span class="block mb-1">Site Photo (optional, needs internet)</span><input id="arPhoto" type="file" accept="image/*" class="w-full" /></label>');
}

export async function loadPhotoIds() {
  try { const res = await api('listPhotos'); if (res.ok) photoIds = new Set(res.ids); } catch {}
}

// Shrinks the picture so it uploads quickly on mobile data
async function shrink(file: File) {
  const img = await createImageBitmap(file), scale = Math.min(1, 1024 / Math.max(img.width, img.height));
  const canvas = Object.assign(document.createElement('canvas'), { width: img.width * scale, height: img.height * scale });
  canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.7);
}

export async function uploadPhoto(id: string, file: File | undefined) {
  if (!file) return '';
  try {
    const res = await api('addPhoto', { id, data: await shrink(file) });
    if (!res.ok) throw new Error(res.error);
    photoIds.add(id);
    return 'Photo saved.';
  } catch { return 'Property saved, but the photo could not be uploaded.'; }
}

// Buttons shown under a property's history
export function addActions(box: HTMLElement, records: { id: string; lat: number; lng: number }[]) {
  const card = box.firstElementChild;
  if (!card) return;
  const { lat, lng } = records[0], withPhoto = records.find(r => photoIds.has(r.id));
  const cls = 'px-3 py-2 rounded-lg border font-semibold cursor-pointer';
  card.insertAdjacentHTML('beforeend', `<div class="flex flex-wrap gap-2 pt-2"><a class="${cls}" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}">Navigate</a>${withPhoto ? `<button type="button" class="${cls}">View Photo</button>` : ''}</div>`);
  card.querySelector('button')?.addEventListener('click', async e => {
    const button = e.target as HTMLButtonElement;
    button.textContent = 'Loading...';
    try {
      const res = await api('getPhoto', { id: withPhoto!.id });
      if (!res.ok || !String(res.data).startsWith('data:image/jpeg;base64,')) throw new Error();
      button.outerHTML = `<img alt="Site photo" class="w-full rounded-lg" src="${esc(res.data)}" />`;
    } catch { button.textContent = 'Could not load. Tap to retry'; }
  });
}

export function averageText(list: { category: string; rate: number }[], names: string[]) {
  return names.map(n => {
    const rates = list.filter(x => x.category === n).map(x => x.rate);
    return rates.length ? `${n} ₹${Math.round(rates.reduce((a, b) => a + b, 0) / rates.length).toLocaleString('en-IN')}` : '';
  }).filter(Boolean).join(', ');
}

export function addExportButtons(box: HTMLElement, head: string[], rows: (string | number)[][]) {
  if (!rows.length) return;
  box.insertAdjacentHTML('afterbegin', '<div class="flex gap-2 pb-2 text-sm font-semibold"><button type="button" class="px-3 py-2 rounded-lg border cursor-pointer">Export Excel</button><button type="button" class="px-3 py-2 rounded-lg border cursor-pointer">Export PDF</button></div>');
  const [excel, pdf] = box.firstElementChild!.querySelectorAll('button');
  excel.addEventListener('click', () => {
    // A leading = + - @ would run as a formula in Excel
    const cell = (v: string | number) => `"${String(v).replace(/^([=+@]|-(?!\d))/, "'$1").replace(/"/g, '""')}"`;
    const csv = '\ufeff' + [head, ...rows].map(r => r.map(cell).join(',')).join('\r\n');
    const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([csv], { type: 'text/csv' })), download: 'area-rates.csv' });
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  });
  pdf.addEventListener('click', () => {
    const win = window.open('', '_blank');
    if (!win) return alert('Allow pop-ups to export the PDF.');
    const tr = (r: (string | number)[], tag: string) => `<tr>${r.map(v => `<${tag}>${esc(v)}</${tag}>`).join('')}</tr>`;
    win.document.write(`<title>Area Rates</title><style>body{font:12px sans-serif}table{border-collapse:collapse;width:100%}td,th{border:1px solid #999;padding:4px;text-align:left}</style><h2>Area Rates</h2><table>${tr(head, 'th')}${rows.map(r => tr(r, 'td')).join('')}</table>`);
    win.document.close();
    win.print();
  });
}

// Finds the application's address on the map and searches rates around it
export async function ratesNear(address: string) {
  const status = document.getElementById('arStatus')!;
  status.textContent = 'Finding the address...';
  try {
    const res = await api('geocode', { address });
    if (!res.ok) throw new Error(res.error);
    (document.getElementById('arSearch') as HTMLInputElement).value = `${res.lat.toFixed(6)}, ${res.lng.toFixed(6)}`;
    (document.getElementById('arSearchForm') as HTMLFormElement).requestSubmit();
    status.textContent = `Showing rates near: ${res.found} (approximate location)`;
  } catch (err: any) { status.textContent = err.message || 'Could not find this address.'; }
}