import * as L from 'leaflet';
import 'leaflet/dist/leaflet.css';

interface Rate { id: string; name: string; category?: string; type: string; rate: number; unit: string; lat: number; lng: number; date: string; }
type Api = (action: string, payload?: any) => Promise<any>;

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
    $('arSync').textContent = 'Synced with Google Sheet';
  } catch {
    $('arSync').textContent = `Could not connect to the Sheet. ${pending().length} record(s) are saved only on this phone (clearing browser data will delete them).`;
  }
  draw();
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
  // Same name and type within 100 m is one property, so its older rates form the history
  const keys = new Map<Rate, string>(), groups: Rate[] = [];
  all.forEach(r => {
    const same = groups.find(g => g.name.toLowerCase() === r.name.toLowerCase() && typeOf(g) === typeOf(r) && L.latLng(g.lat, g.lng).distanceTo([r.lat, r.lng]) <= 100);
    if (!same) groups.push(r);
    keys.set(r, String(groups.indexOf(same || r)));
  });
  const keyOf = (r: Rate) => keys.get(r)!;
  const latest = new Map<string, Rate>();
  all.forEach(r => latest.set(keyOf(r), r));
  const category = $('arFilterCategory').value, type = $('arFilter').value, sort = $('arSort').value;
  const perSqft = (r: Rate) => r.unit === 'sq m' ? r.rate / 10.7639 : r.rate;
  const near = [...latest.values()]
    .filter(r => (!category || categoryOf(r) === category) && (!type || typeOf(r) === type))
    .map(r => ({ r, d: centre ? Math.round(L.latLng(centre.lat, centre.lng).distanceTo([r.lat, r.lng])) : null }))
    .filter(x => nameQuery ? x.r.name.toLowerCase().includes(nameQuery) : x.d !== null && x.d <= radius)
    .sort((x, y) => sort === 'low' ? perSqft(x.r) - perSqft(y.r) : sort === 'high' ? perSqft(y.r) - perSqft(x.r) : (x.d ?? 0) - (y.d ?? 0));

  // Colours compare the records currently shown, in three equal price bands
  const values = near.map(x => perSqft(x.r)), min = Math.min(...values), step = (Math.max(...values) - min) / 3;
  const colour = (r: Rate) => !step ? '#D97706' : perSqft(r) < min + step ? '#15803D' : perSqft(r) <= min + 2 * step ? '#D97706' : '#B91C1C';
  const price = (r: Rate) => `₹${Number(r.rate).toLocaleString('en-IN')}/${esc(r.unit)}`;
  const day = (r: Rate) => esc(r.date.slice(0, 10));

  const history = (key: string) => {
    $('arHistory').dataset.key = key;
    const rows = all.filter(r => keyOf(r) === key).reverse();
    $('arHistory').innerHTML = rows.length ? `<div class="clay-card p-3 text-sm"><b>History: ${esc(rows[0].name)} (${esc(typeOf(rows[0]))})</b>${rows.map(r => `<div class="flex justify-between py-1"><span>${day(r)}</span><b>${price(r)}</b></div>`).join('')}</div>` : '';
  };

  near.forEach(({ r }) => L.circleMarker([r.lat, r.lng], { radius: 8, color: colour(r), fillOpacity: 0.9 })
    .bindTooltip(`${esc(r.name)}<br><b>${price(r)}</b>`, { permanent: true, direction: 'top' })
    .on('click', (e: L.LeafletMouseEvent) => { L.DomEvent.stopPropagation(e); history(keyOf(r)); }).addTo(layer));

  $('arList').innerHTML = near.length
    ? `<div class="clay-card overflow-x-auto"><table class="w-full text-sm text-left"><thead><tr>${['Property Name', 'Property Category', 'Property Type', 'Rate', 'Distance', 'Coordinates', 'Date'].map(h => `<th class="px-3 py-2">${h}</th>`).join('')}</tr></thead><tbody>${near.map(({ r, d }, i) => `<tr><td class="px-3 py-2"><button type="button" data-i="${i}" class="underline cursor-pointer font-semibold">${esc(r.name)}</button></td><td class="px-3 py-2">${esc(categoryOf(r))}</td><td class="px-3 py-2">${esc(typeOf(r))}</td><td class="px-3 py-2 font-bold whitespace-nowrap" style="color:${colour(r)}">${price(r)}</td><td class="px-3 py-2 whitespace-nowrap">${d === null ? '-' : `${d} m`}</td><td class="px-3 py-2 whitespace-nowrap">${coordText(r)}</td><td class="px-3 py-2 whitespace-nowrap">${day(r)}</td></tr>`).join('')}</tbody></table></div>`
    : `<p class="text-sm" style="color:var(--muted)">${nameQuery ? 'No property matches that name.' : centre ? `No records within ${radius} m.` : 'Waiting for your location. You can search in the meantime.'}</p>`;
  $('arList').querySelectorAll('button').forEach((btn: any) => btn.addEventListener('click', () => { const { r } = near[Number(btn.dataset.i)]; map!.setView([r.lat, r.lng], 17); history(keyOf(r)); }));
  const open = $('arHistory').dataset.key;
  if (open) history(open);
}

// Fills the Property Type list to match the chosen Property Category
function fillTypes(categoryId: string, typeId: string, allLabel?: string) {
  const category = $(categoryId).value;
  const types = category ? CATEGORIES[category] : Object.values(CATEGORIES).flat();
  $(typeId).replaceChildren(...(allLabel ? [new Option(allLabel, '')] : []), ...types.map(t => new Option(t)));
}

export function initAreaRates(callApi: Api) {
  api = callApi;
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
    if (!here) return status('Location not found yet. Please wait.');
    if (here.acc > 100) return status(`Weak GPS (±${Math.round(here.acc)} m). Move to an open area or enter coordinates.`);
    picked = { lat: here.lat, lng: here.lng };
    $('arCoords').value = coordText(picked);
    draw();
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
    setPending([...pending(), record]);
    $('arForm').reset();
    fillTypes('arCategory', 'arType');
    // Show the saved place, even when it is far from the current location
    picked = null; searched = point; nameQuery = ''; $('arSearch').value = coordText(point);
    map?.setView([point.lat, point.lng], zoom());
    status(`Saved at ${coordText(point)}`);
    await sync();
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
  if (!navigator.geolocation) return status('This browser does not support location.');
  centred = false;
  status('Finding your location...');
  watch = navigator.geolocation.watchPosition(p => {
    here = { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy };
    status(`Location found (±${Math.round(here.acc)} m)`);
    if (!centred && !searched && !nameQuery && !picked) { map!.setView([here.lat, here.lng], 16); centred = true; }
    draw();
  }, err => status(err.code === 1 ? 'Please allow location permission.' : 'Unable to get location.'), { enableHighAccuracy: true, maximumAge: 5000 });
}

export function stopAreaRates() {
  if (watch !== null) navigator.geolocation.clearWatch(watch);
  watch = null;
  here = null;
}