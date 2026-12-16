import { useLocation } from 'react-router-dom';
import { spatialOf } from '../fx/spatial.js';
import RingsBackground from './RingsBackground.jsx';
import SpatialBackground from './SpatialBackground.jsx';

// Business app (/app) and super admin (/admin): one persistent 3D stage that morphs per
// sidebar section. Login, signup and customer pages: the 3D gold rings (beside the form on
// login/signup, centred and dimmed elsewhere).
export default function Backdrop() {
  const { pathname } = useLocation();
  if (/^\/(app|admin)(\/|$)/.test(pathname)) return <SpatialBackground scene={spatialOf(pathname).scene} />;
  return <RingsBackground side={/^\/(login|signup)?$/.test(pathname)} />;
}
