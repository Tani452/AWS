import React, { createContext, useContext, useState, useEffect } from 'react';
import {
  apiGetCurrentUser,
  apiLogin,
  apiSignUp,
  apiConfirmSignUp,
  apiResetPassword,
  apiConfirmResetPassword,
  apiSignOut,
} from '../api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function checkAuth() {
      try {
        const currentUser = await apiGetCurrentUser();
        setUser(currentUser);
      } catch {
        setUser(null);
      } finally {
        setLoading(false);
      }
    }
    checkAuth();
  }, []);

  const login = async (email, password) => {
    setLoading(true);
    setUser(null);
    try {
      const u = await apiLogin(email, password);
      setUser(u);
      return u;
    } finally {
      setLoading(false);
    }
  };

  const signup = async (email, password, name = '', phone = '') => {
    return await apiSignUp(email, password, name, phone);
  };

  const forgotPassword = async (email) => {
    return await apiResetPassword(email);
  };

  const confirmForgotPassword = async (email, code, newPassword) => {
    return await apiConfirmResetPassword(email, code, newPassword);
  };

  const verify = async (email, code) => {
    setLoading(true);
    try {
      const u = await apiConfirmSignUp(email, code);
      setUser(u);
      return u;
    } finally {
      setLoading(false);
    }
  };

  const logout = async () => {
    setUser(null);
    await apiSignOut();
  };

  const isGovernment =
    (user?.email || '').toLowerCase() === 'government_incharge1@example.com' ||
    (user?.userId || user?.sub) === '690e94f8-4051-7090-91b1-99e0389461f6';

  return (
    <AuthContext.Provider value={{ user, isGovernment, loading, login, signup, verify, forgotPassword, confirmForgotPassword, logout }}>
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
