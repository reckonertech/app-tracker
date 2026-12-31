import * as L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { initExtras, loadPhotoIds, uploadPhoto, addActions, averageText, addExportButtons } from './rateExtras';

interface Rate { id: string; name: string; category?: string; type: string; rate: number; unit: string; lat: number; lng: number; date: string; }
type Api = (action: string, payload?: any) => Promise<any>;

// One colour and one 3D building per property category
const COLOURS: Record<string, string> = { Residential: '#15803D', Commercial: '#1D4ED8', Industrial: '#C2410C' };
const colourOf = (category: string) => COLOURS[category] || '#57534E';
// Faces are one base colour, lightened or darkened by a see-through layer
const face = (points: string, c: string, shade = 0) => `<polygon points="${points}" fill="${c}"/>` + (shade ? `<polygon points="${points}" fill="${shade > 0 ? '#fff' : '#000'}" opacity="${Math.abs(shade)}"/>` : '');
function icon3d(category: string) {
  const c = colourOf(category);
  const shapes: Record<string, string> = {
    // House with a pitched roof
    Residential: face('8,23 22,29 22,43 8,37', c) + face('22,29 36,23 36,37 22,43', c, -0.28) + face('8,23 15,12 22,29', c, 0.18) + face('15,12 29,6 36,23 22,29', c, -0.45) + face('12,30 17,32 17,41 12,39', '#FEF3C7'),
    // Tall building with rows of windows
    Commercial: face('10,13 22,19 22,44 10,38', c) + face('22,19 34,13 34,38 22,44', c, -0.3) + face('10,13 22,7 34,13 22,19', c, 0.4)
      + [20, 27, 34].map(y => face(`13,${y} 19,${y + 3} 19,${y + 6} 13,${y + 3}`, '#DBEAFE') + face(`25,${y + 3} 31,${y} 31,${y + 3} 25,${y + 6}`, '#93C5FD')).join(''),
    // Factory with a saw-tooth roof and a chimney
    Industrial: face('27,6 32,6 32,26 27,28', c, -0.15) + face('4,27 24,37 24,45 4,35', c) + face('24,37 40,29 40,37 24,45', c, -0.3) + face('4,27 4,19 14,32', c, 0.2) + face('14,32 14,24 24,37', c, 0.2)
      + face('4,19 20,11 30,24 14,32', c, 0.42) + face('14,24 30,16 40,29 24,37', c, 0.42) + face('8,32 13,34.5 13,39.5 8,37', '#FFEDD5')
  };
  const other = face('10,22 22,28 22,43 10,37', c) + face('22,28 34,22 34,37 22,43', c, -0.3) + face('10,22 22,16 34,22 22,28', c, 0.4);
  return `<svg width="44" height="50" viewBox="0 0 44 50" aria-hidden="true" stroke="#fff" stroke-width="0.6" stroke-linejoin="round"><ellipse cx="22" cy="45" rx="17" ry="4" fill="#000" opacity="0.22" stroke="none"/>${shapes[category] || other}</svg>`;
}
const KEY = 'reckoner_pending_rates';
const CATEGORIES: Record<string, string[]> = {
  Residential: ['Flat', 'Bungalow', 'Villa', 'Row House', 'Duplex', 'Residential Plot'],
  Commercial: ['Shop', 'Office', 'Showroom', 'Commercial Complex', 'Shopping Mall', 'Restaurant', 'Land Complex'],
  Industrial: ['Land', 'Factory', 'Warehouse', 'Industrial Shed'],
};
// Older records have no category, and used "Plot" for a residential plot
const typeOf = (r: { type: string }) => r.type === 'Plot' ? 'Residential Plot' : r.type;
const categoryOf = (r: { type: string; category?: string }) => r.category || Object.keys(CATEGORIES).find(c => CATEGORIES[c].includes(typeOf(r))) || '';
const $ = (id: string) => document.getElementById(id) as any;
const esc = (s: unknown) => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
let canEdit: () => boolean = () => false;
let api: Api, map: L.Map | null = null, layer: L.LayerGroup, watch: number | null = null;
let here: { lat: number; lng: number; acc: number } | null = null;
let server: Rate[] = [], centred = false;
type Point = { lat: number; lng: number };
let searched: Point | null = null, picked: Point | null = null, nameQuery = '';

// Accepts "19.9975, 73.7898", "19.9975 73.7898" or "19.9975° N, 73.7898° E"
function parseCoords(text: string): Point | null {
  const m = text.trim().match(/^\(?\s*(-?\d+(?:\.\d+)?)\s*°?\s*([NS])?\s*[,\s]\s*(-?\d+(?:\.\d+)?)\s*°?\s*([EW])?\s*\)?$/i);
  if (!m) return null;
  const lat = Number(m[1]) * (m[2]?.toUpperCase() === 'S' ? -1 : 1), lng = Number(m[3]) * (m[4]?.toUpperCase() === 'W' ? -1 : 1);
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}
const coordText = (p: Point) => `${p.lat.toFixed(6)}, ${p.lng.toFixed(6)}`;
const zoom = () => $('arRadius').value === '300' ? 17 : 16;

const pending = (): Rate[] => { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; } };
const setPending = (r: Rate[]) => localStorage.setItem(KEY, JSON.stringify(r));
const status = (text: string) => { $('arStatus').textContent = text; };
let locationError = '';
const distance = (m: number) => m >= 1000 ? `${Math.round(m / 1000)} km` : `${Math.round(m)} m`;

async function sync() {
  try {
    for (const r of pending()) {
      const res = await api('addRate', { record: r });
      if (!res.saved) throw new Error('not saved');
      setPending(pending().filter(p => p.id !== r.id));
    }
    const res = await api('listRates');
    if (!Array.isArray(res.rates)) throw new Error('no rates');
    server = res.rates;
    alertNearby();
    await loadPhotoIds();
    $('arSync').textContent = 'Synced with Google Sheet';
  } catch {
    $('arSync').textContent = `Could not connect to the Sheet. ${pending().length} record(s) are saved only on this phone (clearing browser data will delete them).`;
  }
  draw();
}

// Alerts once a day per property when you are within the chosen radius
async function alertNearby() {
  if (!here || here.acc > 100) return;
  const today = new Date().toDateString();
  let seen: Record<string, string> = {};
  try { seen = JSON.parse(localStorage.getItem('reckoner_alerted') || '{}'); } catch {}
  const radius = Number($('arRadius').value), me = L.latLng(here.lat, here.lng);
  const fresh = [...server, ...pending()].filter(r => me.distanceTo([r.lat, r.lng]) <= radius && seen[r.name] !== today);
  if (!fresh.length) return;
  fresh.forEach(r => seen[r.name] = today);
  try { localStorage.setItem('reckoner_alerted', JSON.stringify(seen)); } catch {}
  const latest = new Map(fresh.sort((a, b) => a.date.localeCompare(b.date)).map(r => [r.name, r]));
  const text = [...latest.values()].slice(0, 3).map(r => `${r.name}: ₹${r.rate.toLocaleString('en-IN')}/${r.unit}`).join(', ') + (latest.size > 3 ? ` +${latest.size - 3} more` : '');
  status(`Nearby: ${text}`);
  let prefs: any = {};
  try { prefs = JSON.parse(localStorage.getItem('recknor_prefs') || '{}'); } catch {}
  if (prefs.enabled !== false && prefs.rates !== false && 'Notification' in window && Notification.permission === 'granted' && 'serviceWorker' in navigator) {
    await navigator.serviceWorker.register('./firebase-messaging-sw.js');
    const reg = await navigator.serviceWorker.ready;
    reg.showNotification('Area Rates near you', { body: text });
  }
}

// Same name and type within 100 m is one property, so its older rates form the history
function groupKeys(all: Rate[]) {
  const keys = new Map<Rate, string>(), groups: Rate[] = [];
  all.forEach(r => {
    const same = groups.find(g => g.name.toLowerCase() === r.name.toLowerCase() && typeOf(g) === typeOf(r) && L.latLng(g.lat, g.lng).distanceTo([r.lat, r.lng]) <= 100);
    if (!same) groups.push(r);
    keys.set(r, String(groups.indexOf(same || r)));
  });
  return keys;
}

// Saved properties, each with its records from oldest to newest
function properties() {
  const all = [...server].sort((x, y) => x.date.localeCompare(y.date)), keys = groupKeys(all), map = new Map<string, Rate[]>();
  all.forEach(r => map.set(keys.get(r)!, [...(map.get(keys.get(r)!) || []), r]));
  return [...map.values()];
}

let editing: Rate[] = [], choices: Rate[][] = [];
function fillEdit() {
  editing = choices[Number($('arePick').value)] || [];
  const r = editing[editing.length - 1];
  $('areSave').disabled = !r;
  if (!r) { ['areName', 'areCoords', 'areRate'].forEach(id => $(id).value = ''); return; }
  $('areName').value = r.name;
  $('areCoords').value = coordText(r);
  $('areCategory').value = categoryOf(r) || 'Residential';
  fillTypes('areCategory', 'areType');
  $('areType').value = typeOf(r);
  $('areRate').value = r.rate;
  $('areUnit').value = r.unit;
  $('areMsg').textContent = '';
}

// Lists properties matching a name, or within 100 m of a latitude, longitude
function findEdit() {
  const text = $('areFind').value.trim(), point = parseCoords(text);
  choices = properties().filter(list => {
    const r = list[list.length - 1];
    return point ? L.latLng(point.lat, point.lng).distanceTo([r.lat, r.lng]) <= 100 : r.name.toLowerCase().includes(text.toLowerCase());
  });
  $('arePick').replaceChildren(...choices.map((list, i) => { const r = list[list.length - 1]; return new Option(`${r.name} (${typeOf(r)}) - ₹${r.rate}/${r.unit}`, String(i)); }));
  if (!choices.length) $('arePick').replaceChildren(new Option('No property found', ''));
  fillEdit();
}

function openEdit(record?: Rate) {
  $('areFind').value = record ? record.name : $('arSearch').value.trim();
  findEdit();
  if (record) { const i = choices.findIndex(list => list.some(r => r.id === record.id)); if (i >= 0) { $('arePick').value = String(i); fillEdit(); } }
  $('arEditModal').classList.remove('hidden');
}
const closeEdit = () => $('arEditModal').classList.add('hidden');

// Puts the phone's location into a coordinates box, or explains why it cannot
function useLocation(inputId: string, msgId: string) {
  const say = (text: string, bad = true) => { $(msgId).textContent = text; $(msgId).style.color = bad ? 'var(--error)' : 'var(--teal)'; };
  if (!here) return say(locationError || 'Still finding your location. Wait a few seconds and tap again.');
  if (here.acc > 100) return say(`Your location is not accurate enough (off by up to ${distance(here.acc)}). Turn on GPS / Wi-Fi and allow precise location, or tap the property on the map.`);
  say('Location added. Check the coordinates above.', false);
  $(inputId).value = coordText(here);
  return { lat: here.lat, lng: here.lng };
}

function draw() {
  if (!map) return;
  layer.clearLayers();
  const radius = Number($('arRadius').value), centre = searched || here;
  if (here) L.circleMarker([here.lat, here.lng], { radius: 8, color: '#fff', fillColor: '#2563EB', fillOpacity: 1, interactive: false }).addTo(layer);
  if (centre && !nameQuery) L.circle([centre.lat, centre.lng], { radius, color: '#B6891B', fillOpacity: 0.08, interactive: false }).addTo(layer);
  if (searched) L.circleMarker([searched.lat, searched.lng], { radius: 6, color: '#1D4ED8', interactive: false }).addTo(layer);
  if (picked) L.circleMarker([picked.lat, picked.lng], { radius: 11, color: '#7C3AED', dashArray: '4', interactive: false }).addTo(layer);

  const all = [...server, ...pending()].sort((x, y) => x.date.localeCompare(y.date));
  const keys = groupKeys(all);
  const keyOf = (r: Rate) => keys.get(r)!;
  const latest = new Map<string, Rate>();
  all.forEach(r => latest.set(keyOf(r), r));
  $('arNames').replaceChildren(...[...new Set([...latest.values()].map(r => r.name))].map(n => new Option(n)));
  $('arUpdate').classList.toggle('hidden', !canEdit());
  const category = $('arFilterCategory').value, type = $('arFilter').value, sort = $('arSort').value;
  const perSqft = (r: Rate) => r.unit === 'sq m' ? r.rate / 10.7639 : r.rate;
  const near = [...latest.values()]
    .filter(r => (!category || categoryOf(r) === category) && (!type || typeOf(r) === type))
    .map(r => ({ r, d: centre ? Math.round(L.latLng(centre.lat, centre.lng).distanceTo([r.lat, r.lng])) : null }))
    .filter(x => nameQuery ? x.r.name.toLowerCase().includes(nameQuery) : x.d !== null && x.d <= radius)
    .sort((x, y) => sort === 'low' ? perSqft(x.r) - perSqft(y.r) : sort === 'high' ? perSqft(y.r) - perSqft(x.r) : (x.d ?? 0) - (y.d ?? 0));

  const price = (r: Rate) => `₹${Number(r.rate).toLocaleString('en-IN')}/${esc(r.unit)}`;
  const day = (r: Rate) => esc(r.date.slice(0, 10));

  const history = (key: string) => {
    $('arHistory').dataset.key = key;
    const rows = all.filter(r => keyOf(r) === key).reverse();
    $('arHistory').innerHTML = rows.length ? `<div class="clay-card p-3 text-sm"><b>History: ${esc(rows[0].name)} (${esc(typeOf(rows[0]))})</b>${rows.map(r => `<div class="flex justify-between py-1"><span>${day(r)}</span><b>${price(r)}</b></div>`).join('')}</div>` : '';
    addActions($('arHistory'), rows);
  };

  near.forEach(({ r }) => L.marker([r.lat, r.lng], { icon: L.divIcon({ className: '', html: icon3d(categoryOf(r)), iconSize: [44, 50], iconAnchor: [22, 45] }), title: `${r.name} (${categoryOf(r) || r.type})` })
    .bindTooltip(`<div class="ar-tip-type" style="background:${colourOf(categoryOf(r))}">${esc(typeOf(r))}</div><div class="ar-tip-body"><div class="ar-tip-name">${esc(r.name)}</div><div class="ar-tip-rate" style="color:${colourOf(categoryOf(r))}">₹${Number(r.rate).toLocaleString('en-IN')}<small>/${esc(r.unit)}</small></div></div>`, { permanent: true, direction: 'top', offset: [0, -42], className: 'ar-tip', interactive: true })
    .on('click', () => history(keyOf(r))).addTo(layer));

  const where = nameQuery ? 'matching your search' : `within ${radius} m`;
  const counts = Object.keys(CATEGORIES).map(c => `${c}: ${near.filter(n => categoryOf(n.r) === c).length}`).join(', ');
  $('arCount').textContent = !nameQuery && !centre ? 'Waiting for your location to count nearby properties.'
    : near.length ? `${near.length} ${near.length === 1 ? 'property' : 'properties'} found ${where} (${counts})`
    : `No properties found ${where}${category || type ? ' for the selected filter' : ''}.`;
  const average = averageText(near.map(n => ({ category: categoryOf(n.r), rate: perSqft(n.r) })), Object.keys(CATEGORIES));
  $('arTotal').textContent = `${average ? `Average per sq ft (${where}): ${average}. ` : ''}Total saved properties: ${latest.size}`;

  $('arList').innerHTML = near.length
    ? `<div class="clay-card overflow-x-auto"><table class="w-full text-sm text-left"><thead><tr>${['Property Name', 'Property Category', 'Property Type', 'Rate', 'Distance', 'Coordinates', 'Date', ...(canEdit() ? ['Update'] : [])].map(h => `<th class="px-3 py-2">${h}</th>`).join('')}</tr></thead><tbody>${near.map(({ r, d }, i) => `<tr><td class="px-3 py-2"><button type="button" data-i="${i}" class="underline cursor-pointer font-semibold">${esc(r.name)}</button></td><td class="px-3 py-2">${esc(categoryOf(r))}</td><td class="px-3 py-2">${esc(typeOf(r))}</td><td class="px-3 py-2 font-bold whitespace-nowrap" style="color:${colourOf(categoryOf(r))}">${price(r)}</td><td class="px-3 py-2 whitespace-nowrap">${d === null ? '-' : `${d} m`}</td><td class="px-3 py-2 whitespace-nowrap">${coordText(r)}</td><td class="px-3 py-2 whitespace-nowrap">${day(r)}</td>${canEdit() ? `<td class="px-3 py-2"><button type="button" data-edit="${i}" class="px-3 py-1 rounded-lg border text-xs font-semibold cursor-pointer" style="border-color:var(--teal);color:var(--teal)">Update</button></td>` : ''}</tr>`).join('')}</tbody></table></div>`
    : `<p class="text-sm" style="color:var(--muted)">${nameQuery ? 'No property matches that name.' : centre ? `No records within ${radius} m.` : 'Waiting for your location. You can search in the meantime.'}</p>`;
  $('arList').querySelectorAll('button[data-edit]').forEach((btn: any) => btn.addEventListener('click', () => openEdit(near[Number(btn.dataset.edit)].r)));
  $('arList').querySelectorAll('button[data-i]').forEach((btn: any) => btn.addEventListener('click', () => { const { r } = near[Number(btn.dataset.i)]; map!.setView([r.lat, r.lng], 17); history(keyOf(r)); }));
  addExportButtons($('arList'), ['Property Name', 'Property Category', 'Property Type', 'Rate', 'Unit', 'Latitude', 'Longitude', 'Date'],
    near.map(({ r }) => [r.name, categoryOf(r), typeOf(r), r.rate, r.unit, +r.lat.toFixed(6), +r.lng.toFixed(6), day(r)]));
  const open = $('arHistory').dataset.key;
  if (open) history(open);
}

// Fills the Property Type list to match the chosen Property Category
function fillTypes(categoryId: string, typeId: string, allLabel?: string) {
  const category = $(categoryId).value;
  const types = category ? CATEGORIES[category] : Object.values(CATEGORIES).flat();
  $(typeId).replaceChildren(...(allLabel ? [new Option(allLabel, '')] : []), ...types.map(t => new Option(t)));
}

export function initAreaRates(callApi: Api, mayEdit: () => boolean) {
  api = callApi;
  canEdit = mayEdit;
  initExtras(callApi);
  $('areCategory').replaceChildren(...Object.keys(CATEGORIES).map(c => new Option(c)));
  $('areCategory').addEventListener('change', () => fillTypes('areCategory', 'areType'));
  $('arUpdate').addEventListener('click', () => openEdit());
  $('areFind').addEventListener('input', findEdit);
  $('arePick').addEventListener('change', fillEdit);
  $('areCancel').addEventListener('click', closeEdit);
  $('areMine').addEventListener('click', () => useLocation('areCoords', 'areMsg'));
  $('arEditForm').addEventListener('submit', async (e: Event) => {
    e.preventDefault();
    const say = (text: string) => { $('areMsg').textContent = text; $('areMsg').style.color = 'var(--error)'; };
    const last = editing[editing.length - 1], point = parseCoords($('areCoords').value);
    const record = { id: last?.id, name: $('areName').value.trim(), category: $('areCategory').value, type: $('areType').value, rate: Number($('areRate').value), unit: $('areUnit').value, lat: point?.lat, lng: point?.lng };
    if (!last) return;
    if (!point) return say('Enter coordinates as latitude, longitude.');
    if (!record.name || !(record.rate > 0)) return say('Enter a name and a valid rate.');
    $('areSave').disabled = true; $('areSave').textContent = 'Updating...';
    try {
      const res = await api('updateRate', { ids: editing.map(r => r.id), record });
      if (!res.ok) throw new Error(res.error);
      closeEdit();
      status(`Updated ${record.name}`);
      $('arHistory').dataset.key = ''; $('arHistory').innerHTML = '';
      searched = point; nameQuery = ''; $('arSearch').value = coordText(point);
      map?.setView([point.lat, point.lng], zoom());
      await sync();
    } catch (err: any) { say(err.message || 'Could not update. Check your internet.'); }
    finally { $('areSave').disabled = false; $('areSave').textContent = 'Update'; }
  });
  $('arLegend').innerHTML = Object.keys(COLOURS).map(c => `<span class="flex items-center gap-1 font-semibold" style="color:${COLOURS[c]}">${icon3d(c)}${c}</span>`).join('');
  const names = Object.keys(CATEGORIES);
  $('arCategory').replaceChildren(...names.map(c => new Option(c)));
  $('arFilterCategory').replaceChildren(new Option('All categories', ''), ...names.map(c => new Option(c)));
  fillTypes('arCategory', 'arType');
  fillTypes('arFilterCategory', 'arFilter', 'All types');
  $('arCategory').addEventListener('change', () => fillTypes('arCategory', 'arType'));
  $('arFilterCategory').addEventListener('change', () => fillTypes('arFilterCategory', 'arFilter', 'All types'));
  $('arRadius').value = localStorage.getItem('reckoner_radius') || '500';
  $('arRadius').addEventListener('change', () => { localStorage.setItem('reckoner_radius', $('arRadius').value); const c = searched || here; if (c && map) map.setView([c.lat, c.lng], zoom()); draw(); });
  ['arFilterCategory', 'arFilter', 'arSort'].forEach(id => $(id).addEventListener('change', () => { $('arHistory').dataset.key = ''; $('arHistory').innerHTML = ''; draw(); }));
  const clearHistory = () => { $('arHistory').dataset.key = ''; $('arHistory').innerHTML = ''; };
  $('arSearchForm').addEventListener('submit', (e: Event) => {
    e.preventDefault();
    const text = $('arSearch').value.trim();
    searched = parseCoords(text);
    nameQuery = searched ? '' : text.toLowerCase();
    clearHistory();
    draw();
    if (searched) map?.setView([searched.lat, searched.lng], zoom());
    else if (nameQuery) {
      const found = [...server, ...pending()].filter(r => r.name.toLowerCase().includes(nameQuery));
      if (found.length) map?.fitBounds(L.latLngBounds(found.map(r => [r.lat, r.lng] as [number, number])), { maxZoom: 17, padding: [40, 40] });
    } else if (here) map?.setView([here.lat, here.lng], zoom());
  });
  $('arClear').addEventListener('click', () => { $('arSearch').value = ''; searched = null; nameQuery = ''; clearHistory(); draw(); if (here) map?.setView([here.lat, here.lng], zoom()); });
  $('arMine').addEventListener('click', () => {
    const point = useLocation('arCoords', 'arMineMsg');
    if (point) { picked = point; draw(); }
  });
  $('arCoords').addEventListener('change', () => {
    picked = parseCoords($('arCoords').value);
    if (picked) map?.setView([picked.lat, picked.lng], zoom());
    else status('Enter coordinates as latitude, longitude. Example: 19.997500, 73.789800');
    draw();
  });
  $('arForm').addEventListener('submit', async (e: Event) => {
    e.preventDefault();
    const point = parseCoords($('arCoords').value);
    if (!point) return status('Enter coordinates as latitude, longitude. Example: 19.997500, 73.789800');
    const record: Rate = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, name: $('arName').value.trim(), category: $('arCategory').value, type: $('arType').value, rate: Number($('arRate').value), unit: $('arUnit').value, lat: point.lat, lng: point.lng, date: new Date().toISOString() };
    if (!record.name || !(record.rate > 0)) return status('Enter a name and a valid rate.');
    const photo: File | undefined = $('arPhoto').files[0];
    setPending([...pending(), record]);
    $('arForm').reset();
    fillTypes('arCategory', 'arType');
    // Show the saved place, even when it is far from the current location
    picked = null; searched = point; nameQuery = ''; $('arSearch').value = coordText(point);
    map?.setView([point.lat, point.lng], zoom());
    status(`Saved at ${coordText(point)}`);
    await sync();
    const note = await uploadPhoto(record.id, photo);
    if (note) { status(note); draw(); }
  });
}

export function startAreaRates() {
  if (!map) {
    map = L.map('arMap').setView([21.1458, 79.0882], 12);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' }).addTo(map);
    layer = L.layerGroup().addTo(map);
    map.on('click', (e: L.LeafletMouseEvent) => { const p = e.latlng.wrap(); picked = { lat: p.lat, lng: p.lng }; $('arCoords').value = coordText(picked); draw(); });
  }
  setTimeout(() => map!.invalidateSize(), 100);
  sync();
  if (watch !== null) return;
  if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission();
  if (!navigator.geolocation) return status('This browser does not support location.');
  centred = false;
  status('Finding your location...');
  watch = navigator.geolocation.watchPosition(p => {
    here = { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy };
    locationError = '';
    status(`Location found (±${Math.round(here.acc)} m)`);
    if (!centred && !searched && !nameQuery && !picked) { map!.setView([here.lat, here.lng], 16); centred = true; }
    draw();
    alertNearby();
  }, err => {
    locationError = err.code === 1 ? 'Location is blocked. Allow Location for this site in your browser or phone settings, then reload.'
      : 'Could not get your location. Turn on Location (GPS) and internet, then try again.';
    status(locationError);
  }, { enableHighAccuracy: true, maximumAge: 5000 });
}

export function stopAreaRates() {
  if (watch !== null) navigator.geolocation.clearWatch(watch);
  watch = null;
  here = null;
}