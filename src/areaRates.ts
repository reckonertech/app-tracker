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
    $('arSync').textContent = 'Google Sheet se synced';
  } catch {
    $('arSync').textContent = `Sheet se connect nahi hua. ${pending().length} record sirf is phone par hain (browser data clear karne par mit jayenge).`;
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

  const latest = new Map<string, Rate>();
  [...server, ...pending()].sort((a, b) => a.date.localeCompare(b.date))
    .forEach(r => latest.set(`${r.name.toLowerCase()}|${r.type}`, r));
  const near = [...latest.values()]
    .map(r => ({ r, d: Math.round(me.distanceTo([r.lat, r.lng])) }))
    .filter(x => x.d <= radius).sort((a, b) => a.d - b.d);

  const price = (r: Rate) => `₹${Number(r.rate).toLocaleString('en-IN')}/${esc(r.unit)}`;
  near.forEach(({ r }) => L.circleMarker([r.lat, r.lng], { radius: 7, color: '#B6891B', fillOpacity: 0.9 })
    .bindTooltip(`${esc(r.name)}<br><b>${price(r)}</b>`, { permanent: true, direction: 'top' }).addTo(layer));
  $('arList').innerHTML = near.length
    ? near.map(({ r, d }) => `<div class="clay-card p-3 flex justify-between gap-3 text-sm"><div><b>${esc(r.name)}</b><br>${esc(r.type)} · ${d} m door · ${esc(r.date.slice(0, 10))}</div><b style="color:var(--teal)">${price(r)}</b></div>`).join('')
    : `<p class="text-sm" style="color:var(--muted)">${radius} m ke andar koi record nahi.</p>`;
}

export function initAreaRates(callApi: Api) {
  api = callApi;
  $('arRadius').value = localStorage.getItem('reckoner_radius') || '500';
  $('arRadius').addEventListener('change', () => { localStorage.setItem('reckoner_radius', $('arRadius').value); centred = false; if (here && map) map.setView([here.lat, here.lng], $('arRadius').value === '300' ? 17 : 16); draw(); });
  $('arForm').addEventListener('submit', async (e: Event) => {
    e.preventDefault();
    if (!here) return status('Location abhi nahi mili, thoda ruko.');
    if (here.acc > 100) return status(`GPS kamzor hai (±${Math.round(here.acc)} m). Khuli jagah mein jaakar Save karo.`);
    const record: Rate = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, name: $('arName').value.trim(), type: $('arType').value, rate: Number($('arRate').value), unit: $('arUnit').value, lat: here.lat, lng: here.lng, date: new Date().toISOString() };
    if (!record.name || !(record.rate > 0)) return status('Naam aur sahi rate bharo.');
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
  if (!navigator.geolocation) return status('Is browser mein location support nahi hai.');
  centred = false;
  status('Location dhoond rahe hain...');
  watch = navigator.geolocation.watchPosition(p => {
    here = { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy };
    status(`Location mil gayi (±${Math.round(here.acc)} m)`);
    if (!centred) { map!.setView([here.lat, here.lng], 16); centred = true; }
    draw();
  }, err => status(err.code === 1 ? 'Location permission Allow karo.' : 'Location nahi mil rahi.'), { enableHighAccuracy: true, maximumAge: 5000 });
}

export function stopAreaRates() {
  if (watch !== null) navigator.geolocation.clearWatch(watch);
  watch = null;
  here = null;
}
