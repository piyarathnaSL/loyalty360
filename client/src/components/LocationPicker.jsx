import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef } from 'react';

// Interactive OpenStreetMap: click anywhere or drag the gold pin to set the store location.
// Shows the check-in geofence as a circle when it is on.
const COLOMBO = [6.9271, 79.8612];

const pinIcon = L.divIcon({
  className: 'map-pin',
  html: '<div class="map-pin-body"><span></span></div><div class="map-pin-shadow"></div>',
  iconSize: [34, 46],
  iconAnchor: [17, 44],
});

export default function LocationPicker({ lat, lng, radiusM, showRadius, onChange }) {
  const box = useRef(null);
  const map = useRef(null);
  const marker = useRef(null);
  const circle = useRef(null);
  const change = useRef(onChange);
  change.current = onChange;
  const has = Number.isFinite(lat) && Number.isFinite(lng);

  // create the map once
  useEffect(() => {
    const m = L.map(box.current, { zoomControl: true, attributionControl: true, scrollWheelZoom: true })
      .setView(has ? [lat, lng] : COLOMBO, has ? 16 : 12);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(m);
    const place = (ll) => change.current(Number(ll.lat.toFixed(6)), Number(ll.lng.toFixed(6)));
    m.on('click', (e) => place(e.latlng));
    marker.current = L.marker(has ? [lat, lng] : COLOMBO, { icon: pinIcon, draggable: true, autoPan: true });
    marker.current.on('dragend', () => place(marker.current.getLatLng()));
    if (has) marker.current.addTo(m);
    circle.current = L.circle(has ? [lat, lng] : COLOMBO, { radius: radiusM || 200, className: 'map-fence', interactive: false });
    map.current = m;
    // the card may still be animating in; recompute the size once it has settled
    const t = setTimeout(() => m.invalidateSize(), 300);
    return () => {
      clearTimeout(t);
      m.remove();
      map.current = null;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // follow location changes (typed in, "use my location", or picked on the map)
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    if (!has) {
      marker.current.remove();
      circle.current.remove();
      return;
    }
    const ll = L.latLng(lat, lng);
    marker.current.setLatLng(ll);
    if (!m.hasLayer(marker.current)) marker.current.addTo(m);
    if (!m.getBounds().pad(-0.15).contains(ll)) m.setView(ll, Math.max(m.getZoom(), 15), { animate: true });
  }, [lat, lng, has]);

  // geofence circle
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    if (has && showRadius) {
      circle.current.setLatLng([lat, lng]).setRadius(radiusM || 200);
      if (!m.hasLayer(circle.current)) circle.current.addTo(m);
    } else {
      circle.current.remove();
    }
  }, [lat, lng, has, radiusM, showRadius]);

  return (
    <div className="geo-map picker">
      <div ref={box} className="geo-map-canvas" />
      <div className="geo-map-hint small">{has ? 'Drag the pin or click the map to move your store' : 'Click the map to place your store'}</div>
    </div>
  );
}
