import { useLocation } from 'react-router-dom';
import AmbientBackground from './AmbientBackground.jsx';
import RingsBackground from './RingsBackground.jsx';

// Logged-in app: drifting gold constellation. Login, signup and customer pages:
// the 3D gold rings (beside the form on login/signup, centred and dimmed elsewhere).
export default function Backdrop() {
  const { pathname } = useLocation();
  if (/^\/(app|admin)(\/|$)/.test(pathname)) return <AmbientBackground />;
  return <RingsBackground side={/^\/(login|signup)?$/.test(pathname)} />;
}
