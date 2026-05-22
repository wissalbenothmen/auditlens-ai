import { useState, useEffect, useCallback } from 'react';
import api from '../services/api';
import type { User } from '../types';

interface AuthState {
  user: User | null;
  loading: boolean;
  token: string | null;
}

export function useAuth() {
  const [state, setState] = useState<AuthState>({
    user: null,
    loading: true,
    token: localStorage.getItem('access_token'),
  });

  const fetchMe = useCallback(async () => {
    const token = localStorage.getItem('access_token');
    if (!token) {
      setState({ user: null, loading: false, token: null });
      return;
    }
    try {
      const { data } = await api.get<User>('/auth/me');
      setState({ user: data, loading: false, token });
    } catch {
      localStorage.removeItem('access_token');
      setState({ user: null, loading: false, token: null });
    }
  }, []);

  useEffect(() => { fetchMe(); }, [fetchMe]);

  const login = async (email: string, password: string) => {
    const form = new URLSearchParams();
    form.append('username', email);
    form.append('password', password);
    const { data } = await api.post('/auth/token', form, {
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    });
    localStorage.setItem('access_token', data.access_token);
    await fetchMe();
    return data;
  };

  const logout = () => {
    localStorage.removeItem('access_token');
    setState({ user: null, loading: false, token: null });
  };

  return { ...state, login, logout };
}
