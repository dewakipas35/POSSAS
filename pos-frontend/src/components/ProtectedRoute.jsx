import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../AuthContext';

const ProtectedRoute = ({ children, allowedRoles }) => {
  const { user, loading } = useAuth();

  if (loading) {
    return <div style={{ height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>Memuat...</div>;
  }

  if (!user) {
    return <Navigate to="/login" replace />;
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
