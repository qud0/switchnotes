import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { X, LogIn, Shield, User, Lock, AlertCircle } from 'lucide-react';

export default function LoginModal({ isOpen, onClose }) {
  const { login, switchRoleQuickly } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!username.trim() || !password) {
      setError('Заполните логин и пароль');
      return;
    }
    setLoading(true);
    setError('');
    try {
      await login(username.trim(), password);
      onClose();
    } catch (err) {
      setError(err.message || 'Ошибка авторизации');
    } finally {
      setLoading(false);
    }
  };

  const handleQuickLogin = async (role) => {
    setLoading(true);
    setError('');
    try {
      await switchRoleQuickly(role);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-sm" style={{ backgroundColor: 'var(--bg-backdrop)' }}>
      <div className="relative w-full max-w-md rounded-md ui-modal shadow-md p-6 max-h-[95vh] overflow-y-auto animate-pop-in">
        <div className="flex items-center justify-between pb-4 border-b border-edge">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-sm bg-accent-tint text-accent-text border border-accent-border">
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-ink">Авторизация в системе</h2>
              <p className="text-xs text-ink-muted">Управление доступом SwitchBook RBAC</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="whitespace-nowrap p-1.5 rounded-lg btn-ghost"
            title="Закрыть"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div className="mt-4 p-3 rounded-xl flex items-center gap-2.5 text-sm" style={{ backgroundColor: 'var(--danger-tint)', borderColor: 'var(--danger-border)', borderWidth: '1px', color: 'var(--danger-text)' }}>
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-ink-secondary mb-1.5">
              Имя пользователя (логин)
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="admin / engineer / operator / viewer"
                className="w-full pl-10 pr-4 py-2.5 rounded-xl ui-input text-sm"
                autoFocus
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-ink-secondary mb-1.5">
              Пароль
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full pl-10 pr-4 py-2.5 rounded-xl ui-input text-sm"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="whitespace-nowrap w-full mt-2 py-2.5 px-4 rounded-xl btn-primary text-sm flex items-center justify-center gap-2 shadow-md"
          >
            <LogIn className="w-4 h-4" />
            {loading ? 'Вход в систему...' : 'Войти'}
          </button>
        </form>

        {/* Быстрый вход под предустановленными ролями */}
        <div className="mt-6 pt-5 border-t border-edge">
          <p className="text-xs text-ink-muted mb-3 text-center">
            Быстрый вход под стандартными учетными записями:
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => handleQuickLogin('admin')}
              className="p-2.5 rounded-sm text-left transition border cursor-pointer"
              style={{ backgroundColor: 'var(--danger-tint)', borderColor: 'var(--danger-border)' }}
            >
              <div className="text-xs font-bold" style={{ color: 'var(--danger-text)' }}>Admin</div>
              <div className="text-[10px] font-mono tabular-nums text-ink-muted mt-0.5">admin / admin123</div>
            </button>
            <button
              type="button"
              onClick={() => handleQuickLogin('engineer')}
              className="p-2.5 rounded-sm bg-accent-tint border border-accent-border text-left transition hover:brightness-95 cursor-pointer"
            >
              <div className="text-xs font-bold text-accent-text">Engineer / NetOps</div>
              <div className="text-[10px] font-mono tabular-nums text-ink-muted mt-0.5">engineer / engineer123</div>
            </button>
            <button
              type="button"
              onClick={() => handleQuickLogin('operator')}
              className="p-2.5 rounded-sm text-left transition border cursor-pointer"
              style={{ backgroundColor: 'var(--info-tint)', borderColor: 'var(--info-border)' }}
            >
              <div className="text-xs font-bold" style={{ color: 'var(--info-text)' }}>Operator / Helpdesk</div>
              <div className="text-[10px] font-mono tabular-nums text-ink-muted mt-0.5">operator / operator123</div>
            </button>
            <button
              type="button"
              onClick={() => handleQuickLogin('viewer')}
              className="whitespace-nowrap p-2.5 rounded-sm btn-secondary text-left cursor-pointer"
            >
              <div className="text-xs font-bold text-ink">Auditor / Read-Only</div>
              <div className="text-[10px] font-mono tabular-nums text-ink-muted mt-0.5">viewer / viewer123</div>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
