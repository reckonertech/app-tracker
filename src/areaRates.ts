import * as L from 'leaflet';
import 'leaflet/dist/leaflet.css';

interface Rate { id: string; name: string; type: string; rate: number; unit: string; lat: number; lng: number; date: string; }
type Api = (action: string, payload?: any) => Promise<any>;

const KEY = 'reckoner_pending_rates';
const $ = (id: string) => document.getElementById(id) as any;
const esc = (s: unknown) => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
let api: Api, map: L.Map | null = null, layer: L.LayerGroup, watch: number | null = null;
let here: { lat: number; lng: number; acc: number } | null = null;
let server: Rate[] = [], centred = false;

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
  if (!here) return;
  const radius = Number($('arRadius').value), me = L.latLng(here.lat, here.lng);
  L.circle(me, { radius, color: '#B6891B', fillOpacity: 0.08 }).addTo(layer);
  L.circleMarker(me, { radius: 8, color: '#fff', fillColor: '#2563EB', fillOpacity: 1 }).addTo(layer);

  const keyOf = (r: Rate) => `${r.name.toLowerCase()}|${r.type}`;
  const all = [...server, ...pending()].sort((x, y) => x.date.localeCompare(y.date));
  const latest = new Map<string, Rate>();
  all.forEach(r => latest.set(keyOf(r), r));
  const type = $('arFilter').value, sort = $('arSort').value;
  const perSqft = (r: Rate) => r.unit === 'sq m' ? r.rate / 10.7639 : r.rate;
  const near = [...latest.values()]
    .filter(r => !type || r.type === type)
    .map(r => ({ r, d: Math.round(me.distanceTo([r.lat, r.lng])) }))
    .filter(x => x.d <= radius)
    .sort((x, y) => sort === 'low' ? perSqft(x.r) - perSqft(y.r) : sort === 'high' ? perSqft(y.r) - perSqft(x.r) : x.d - y.d);

  // Colours compare the records currently shown, in three equal price bands
  const values = near.map(x => perSqft(x.r)), min = Math.min(...values), step = (Math.max(...values) - min) / 3;
  const colour = (r: Rate) => !step ? '#D97706' : perSqft(r) < min + step ? '#15803D' : perSqft(r) <= min + 2 * step ? '#D97706' : '#B91C1C';
  const price = (r: Rate) => `₹${Number(r.rate).toLocaleString('en-IN')}/${esc(r.unit)}`;
  const day = (r: Rate) => esc(r.date.slice(0, 10));

  const history = (key: string) => {
    $('arHistory').dataset.key = key;
    const rows = all.filter(r => keyOf(r) === key).reverse();
    $('arHistory').innerHTML = rows.length ? `<div class="clay-card p-3 text-sm"><b>History: ${esc(rows[0].name)} (${esc(rows[0].type)})</b>${rows.map(r => `<div class="flex justify-between py-1"><span>${day(r)}</span><b>${price(r)}</b></div>`).join('')}</div>` : '';
  };

  near.forEach(({ r }) => L.circleMarker([r.lat, r.lng], { radius: 8, color: colour(r), fillOpacity: 0.9 })
    .bindTooltip(`${esc(r.name)}<br><b>${price(r)}</b>`, { permanent: true, direction: 'top' })
    .on('click', () => history(keyOf(r))).addTo(layer));

  $('arList').innerHTML = near.length
    ? `<div class="clay-card overflow-x-auto"><table class="w-full text-sm text-left"><thead><tr>${['Name', 'Type', 'Rate', 'Distance', 'Date'].map(h => `<th class="px-3 py-2">${h}</th>`).join('')}</tr></thead><tbody>${near.map(({ r, d }, i) => `<tr><td class="px-3 py-2"><button type="button" data-i="${i}" class="underline cursor-pointer font-semibold">${esc(r.name)}</button></td><td class="px-3 py-2">${esc(r.type)}</td><td class="px-3 py-2 font-bold whitespace-nowrap" style="color:${colour(r)}">${price(r)}</td><td class="px-3 py-2">${d} m</td><td class="px-3 py-2 whitespace-nowrap">${day(r)}</td></tr>`).join('')}</tbody></table></div>`
    : `<p class="text-sm" style="color:var(--muted)">No records within ${radius} m.</p>`;
  $('arList').querySelectorAll('button').forEach((btn: any) => btn.addEventListener('click', () => history(keyOf(near[Number(btn.dataset.i)].r))));
  const open = $('arHistory').dataset.key;
  if (open) history(open);
}

export function initAreaRates(callApi: Api) {
  api = callApi;
  $('arRadius').value = localStorage.getItem('reckoner_radius') || '500';
  $('arRadius').addEventListener('change', () => { localStorage.setItem('reckoner_radius', $('arRadius').value); centred = false; if (here && map) map.setView([here.lat, here.lng], $('arRadius').value === '300' ? 17 : 16); draw(); });
  ['arFilter', 'arSort'].forEach(id => $(id).addEventListener('change', () => { $('arHistory').dataset.key = ''; $('arHistory').innerHTML = ''; draw(); }));
  $('arForm').addEventListener('submit', async (e: Event) => {
    e.preventDefault();
    if (!here) return status('Location not found yet. Please wait.');
    if (here.acc > 100) return status(`Weak GPS (±${Math.round(here.acc)} m). Move to an open area and save.`);
    const record: Rate = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, name: $('arName').value.trim(), type: $('arType').value, rate: Number($('arRate').value), unit: $('arUnit').value, lat: here.lat, lng: here.lng, date: new Date().toISOString() };
    if (!record.name || !(record.rate > 0)) return status('Enter a name and a valid rate.');
    setPending([...pending(), record]);
    $('arForm').reset();
    await sync();
  });
}

export function startAreaRates() {
  if (!map) {
    map = L.map('arMap').setView([21.1458, 79.0882], 12);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' }).addTo(map);
    layer = L.layerGroup().addTo(map);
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
    if (!centred) { map!.setView([here.lat, here.lng], 16); centred = true; }
    draw();
  }, err => status(err.code === 1 ? 'Please allow location permission.' : 'Unable to get location.'), { enableHighAccuracy: true, maximumAge: 5000 });
}

export function stopAreaRates() {
  if (watch !== null) navigator.geolocation.clearWatch(watch);
  watch = null;
  here = null;
}