import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, setCsrfToken } from '../lib/api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const navigate = useNavigate();
  const [state, setState] = useState({
    loading: true,
    user: null,
    csrfToken: null,
    session: null,
    app: null
  });

  const applyMe = useCallback((payload) => {
    setCsrfToken(payload.csrfToken);
    setState({
      loading: false,
      user: payload.user,
      csrfToken: payload.csrfToken,
      session: payload.session || null,
      app: payload.app || null
    });
  }, []);

  const clear = useCallback(() => {
    setCsrfToken(null);
    setState({ loading: false, user: null, csrfToken: null, session: null, app: null });
  }, []);

  const refresh = useCallback(async () => {
    try {
      const payload = await api.get('/auth/me');
      applyMe(payload);
      return payload.user;
    } catch (error) {
      if (error.status === 401) clear();
      throw error;
    }
  }, [applyMe, clear]);

  useEffect(() => {
    let cancelled = false;
    api.get('/auth/me')
      .then((payload) => {
        if (!cancelled) applyMe(payload);
      })
      .catch(() => {
        if (!cancelled) setState((previous) => ({ ...previous, loading: false, user: null }));
      });
    return () => {
      cancelled = true;
    };
  }, [applyMe]);

  useEffect(() => {
    const onUnauthorized = () => {
      setState((previous) => (previous.user ? { loading: false, user: null, csrfToken: null, session: null, app: null } : previous));
    };
    const onPasswordRequired = () => {
      setState((previous) => previous.user ? { ...previous, user: { ...previous.user, mustChangePassword: true } } : previous);
    };
    window.addEventListener('panda:unauthorized', onUnauthorized);
    window.addEventListener('panda:password-required', onPasswordRequired);
    return () => {
      window.removeEventListener('panda:unauthorized', onUnauthorized);
      window.removeEventListener('panda:password-required', onPasswordRequired);
    };
  }, []);

  const login = useCallback(async ({ email, password, remember }) => {
    const payload = await api.post('/auth/login', { email, password, remember });
    applyMe({
      user: payload.user,
      csrfToken: payload.csrfToken,
      session: null,
      app: null
    });
    return payload;
  }, [applyMe]);

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout', {});
    } catch {
      // Session may already be expired.
    }
    clear();
    navigate('/login', { replace: true });
  }, [clear, navigate]);

  const value = useMemo(() => ({
    ...state,
    isAuthenticated: Boolean(state.user),
    isAdmin: state.user?.role === 'admin',
    isEmployee: state.user?.role === 'employee',
    login,
    logout,
    refresh,
    clear
  }), [state, login, logout, refresh, clear]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
