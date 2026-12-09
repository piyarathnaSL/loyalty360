import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, getToken, setToken } from './api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [state, setState] = useState({ loading: Boolean(getToken()), user: null, tenant: null });

  const refresh = useCallback(async () => {
    if (!getToken()) return setState({ loading: false, user: null, tenant: null });
    try {
      const data = await api('/auth/me');
      setState({ loading: false, user: data.user, tenant: data.tenant });
    } catch {
      setToken(null);
      setState({ loading: false, user: null, tenant: null });
    }
  }, []);

  useEffect(() => {
    refresh();
    const onLogout = () => setState({ loading: false, user: null, tenant: null });
    window.addEventListener('l360:logout', onLogout);
    return () => window.removeEventListener('l360:logout', onLogout);
  }, [refresh]);

  const signIn = (data) => {
    setToken(data.token);
    setState({ loading: false, user: data.user, tenant: data.tenant });
  };
  const logout = () => {
    setToken(null);
    setState({ loading: false, user: null, tenant: null });
  };
  const setTenant = (tenant) => setState((s) => ({ ...s, tenant }));

  return (
    <AuthContext.Provider value={{ ...state, signIn, logout, refresh, setTenant }}>{children}</AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
