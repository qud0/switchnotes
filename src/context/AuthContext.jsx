import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { api, setAuthToken, getAuthToken } from '../api';

const AuthContext = createContext(null);

const DEFAULT_CREDENTIALS = {
  admin: { username: 'admin', password: 'admin123' },
  engineer: { username: 'engineer', password: 'engineer123' },
  operator: { username: 'operator', password: 'operator123' },
  viewer: { username: 'viewer', password: 'viewer123' }
};

function notifyRoleChange(nextUser, reason = 'manual') {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('switchbook:role-changed', {
      detail: { user: nextUser || null, role: nextUser?.role || 'viewer', reason }
    }));
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let isMounted = true;

    async function checkAuth() {
      try {
        const token = getAuthToken();
        if (token) {
          const res = await api.getMe();
          if (res && res.authenticated && res.user && isMounted) {
            setUser(res.user);
            return;
          }
          // Token expired or invalid -> clear it and stay read-only guest
          setAuthToken(null);
        }
        if (isMounted) setUser(null);
      } catch (err) {
        if (isMounted) {
          setAuthToken(null);
          setUser(null);
          setError(err.message);
        }
      } finally {
        if (isMounted) setLoading(false);
      }
    }

    checkAuth();

    const handleUnauthorized = () => {
      setAuthToken(null);
      setUser(null);
      notifyRoleChange(null, 'unauthorized');
    };
    window.addEventListener('switchbook:unauthorized', handleUnauthorized);

    return () => {
      isMounted = false;
      window.removeEventListener('switchbook:unauthorized', handleUnauthorized);
    };
  }, []);

  const login = useCallback(async (username, password) => {
    setError(null);
    try {
      const data = await api.login(username, password);
      if (data && data.user) {
        setUser(data.user);
        notifyRoleChange(data.user);
        return data.user;
      }
    } catch (err) {
      setError(err.message);
      throw err;
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.logout();
    } catch {}
    setAuthToken(null);
    setUser(null);
    notifyRoleChange(null);
  }, []);

  const switchRoleQuickly = useCallback(async (targetRole) => {
    const creds = DEFAULT_CREDENTIALS[targetRole];
    if (!creds) return;
    try {
      setLoading(true);
      const data = await api.login(creds.username, creds.password);
      if (data && data.user) {
        setUser(data.user);
        notifyRoleChange(data.user);
      }
    } catch (err) {
      console.error(`Ошибка переключения на роль ${targetRole}:`, err);
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const res = await api.getMe();
      if (res && res.authenticated && res.user) {
        setUser(res.user);
      }
    } catch {}
  }, []);

  const role = user?.role || 'viewer';
  const isAuthenticated = Boolean(user);
  const isAdmin = isAuthenticated && role === 'admin';
  const isEngineer = isAuthenticated && (role === 'engineer' || role === 'admin');
  const isOperator = isAuthenticated && (role === 'operator' || role === 'engineer' || role === 'admin');
  const isViewer = !isAuthenticated || role === 'viewer';
  const canOperate = isOperator;
  const canEdit = isEngineer;
  const canAdmin = isAdmin;

  const value = {
    user,
    role,
    isAuthenticated,
    loading,
    error,
    login,
    logout,
    switchRoleQuickly,
    refreshUser,
    isAdmin,
    isEngineer,
    isOperator,
    isViewer,
    canOperate,
    canEdit,
    canAdmin
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
