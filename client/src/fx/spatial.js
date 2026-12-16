// Per-section look for the logged-in app and the super-admin console: which 3D backdrop
// (fx/three/SpatialStage.jsx), which page entrance (fx/PageTransition.jsx, fx/Interactions.jsx)
// and which loading animation (components/CategoryLoader.jsx). Kept out of the 3D chunk so the
// layout can read it without loading three.js.
//
// scenes:    aura (dashboard), vault (POS), galaxy (customers), terrain (insights),
//            prisms (rewards), ripples (campaigns), scan (QR check-in), calm (other app pages),
//            globe (admin overview), cluster (businesses), stars (reviews), pipeline (database)
// entrances: rise (3D card rise), slide (crisp horizontal), holo (holographic scale-reveal),
//            swing (the default 3D page swing)
const ROUTES = [
  { re: /^\/app\/?$/, scene: 'aura', enter: 'swing', loader: 'tree' },
  { re: /^\/app\/pos(\/|$)/, scene: 'vault', enter: 'slide', loader: 'vault' },
  { re: /^\/app\/customers(\/|$)/, scene: 'galaxy', enter: 'slide', loader: 'orbit' },
  { re: /^\/app\/insights(\/|$)/, scene: 'terrain', enter: 'holo', loader: 'bars' },
  { re: /^\/app\/rewards(\/|$)/, scene: 'prisms', enter: 'rise', loader: 'prism' },
  { re: /^\/app\/campaigns(\/|$)/, scene: 'ripples', enter: 'rise', loader: 'shock' },
  { re: /^\/app\/messages(\/|$)/, scene: 'calm', enter: 'swing', loader: 'signal' },
  { re: /^\/app\/qr(\/|$)/, scene: 'scan', enter: 'holo', loader: 'reticle' },
  { re: /^\/app\/subscription(\/|$)/, scene: 'calm', enter: 'swing', loader: 'card' },
  { re: /^\/app\/settings(\/|$)/, scene: 'calm', enter: 'swing', loader: 'gears' },
  { re: /^\/app\/feedback(\/|$)/, scene: 'calm', enter: 'swing', loader: 'heart' },
  { re: /^\/admin\/?$/, scene: 'globe', enter: 'holo', loader: 'globe' },
  { re: /^\/admin\/businesses(\/|$)/, scene: 'cluster', enter: 'slide', loader: 'network' },
  { re: /^\/admin\/reviews(\/|$)/, scene: 'stars', enter: 'rise', loader: 'stars' },
  { re: /^\/admin\/database(\/|$)/, scene: 'pipeline', enter: 'holo', loader: 'pipeline' },
];
const OTHER = { scene: 'calm', enter: 'swing', loader: 'emblem' };

export function spatialOf(pathname) {
  return ROUTES.find((r) => r.re.test(pathname)) || OTHER;
}

// The POS page fires this after a sale or redemption: the vault's gold coins burst outwards
export const POS_BURST_EVENT = 'l360:pos-burst';
export const posBurst = () => window.dispatchEvent(new Event(POS_BURST_EVENT));
