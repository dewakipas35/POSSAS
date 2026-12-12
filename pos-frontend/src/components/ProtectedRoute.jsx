import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../AuthContext';

const ProtectedRoute = ({ children, allowedRoles }) => {
  const { user, loading } = useAuth();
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
      return <Navigate to="/login" replace />;
    }
  }

  return children;
};

export default ProtectedRoute;
