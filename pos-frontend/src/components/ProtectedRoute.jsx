import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../AuthContext';

const ProtectedRoute = ({ children, allowedRoles }) => {
  const { user, loading, logout } = useAuth();
  const location = useLocation();

  if (loading) {
    return <div style={{ height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>Memuat...</div>;
  }

  if (!user) {
    const isDeveloperRoute =
      (Array.isArray(allowedRoles) && allowedRoles.length === 1 && allowedRoles[0] === 'Developer') ||
      location.pathname.startsWith('/superadmin/developer') ||
      location.pathname.startsWith('/superadmin/stores') ||
      location.pathname.startsWith('/developer');
    return <Navigate to={isDeveloperRoute ? '/developer/login' : '/login'} replace />;
  }

  if (allowedRoles) {
    const userRoleNames = [];
    if (user.role) userRoleNames.push(user.role);
    if (Array.isArray(user.roles)) {
      user.roles.forEach(r => {
        if (typeof r === 'string') userRoleNames.push(r);
        else if (r && r.name) userRoleNames.push(r.name);
      });
    }

    const hasAllowedRole = allowedRoles.some(role => userRoleNames.includes(role));
    if (!hasAllowedRole) {
      if (userRoleNames.includes('Developer')) {
        return <Navigate to="/superadmin/developer-portal" replace />;
      } else if (userRoleNames.includes('Superadmin')) {
        return <Navigate to="/superadmin/dashboard" replace />;
      } else if (userRoleNames.includes('Kasir')) {
        return <Navigate to="/cashier" replace />;
      }
      return (
        <div
          style={{
            minHeight: '100vh',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1.5rem',
            background: 'var(--bg-app, #f8fafc)',
            color: 'var(--text-main, #0f172a)',
          }}
        >
          <div
            style={{
              width: '100%',
              maxWidth: '420px',
              background: 'var(--bg-panel, #ffffff)',
              border: '1px solid var(--border, #e2e8f0)',
              borderRadius: '14px',
              padding: '2rem',
              textAlign: 'center',
              boxShadow: 'var(--shadow-lg)',
            }}
          >
            <h2 style={{ margin: '0 0 0.5rem 0', fontSize: '1.25rem', fontWeight: 700 }}>
              Akses Tidak Valid
            </h2>
            <p style={{ margin: '0 0 1.5rem 0', fontSize: '0.88rem', color: 'var(--text-muted, #64748b)', lineHeight: 1.5 }}>
              Akun Anda tidak memiliki peran (role) yang dikenali untuk mengakses halaman ini. Silakan keluar dan masuk kembali dengan akun yang valid.
            </p>
            <button
              type="button"
              onClick={logout}
              className="btn-primary"
              style={{ width: '100%', justifyContent: 'center' }}
            >
              Keluar (Logout)
            </button>
          </div>
        </div>
      );
    }
  }

  return children;
};

export default ProtectedRoute;
