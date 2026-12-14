import { useState, useEffect, useCallback, useRef } from 'react';
import api from '../api';
import { useAuth } from '../AuthContext';
import useAutoRefresh from './useAutoRefresh';

const useOpenCashierSessions = () => {
  const { user } = useAuth();
  const [openSessions, setOpenSessions] = useState([]);
  const [openSessionsCount, setOpenSessionsCount] = useState(0);
  const requestIdRef = useRef(0);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const refreshOpenSessions = useCallback(async () => {
    if (!user) {
      if (isMountedRef.current) {
        setOpenSessions([]);
        setOpenSessionsCount(0);
      }
      return;
    }

    const reqId = ++requestIdRef.current;
    try {
      const res = await api.get('/cashier-sessions', {
        params: { status: 'open', per_page: 20 },
      });
      if (!isMountedRef.current || reqId !== requestIdRef.current) return;

      const list = Array.isArray(res.data?.data) ? res.data.data : [];
      const count = Number(
        res.data?.active_count ?? res.data?.total ?? list.length ?? 0
      );

      setOpenSessions(list);
      setOpenSessionsCount(Number.isFinite(count) && count > 0 ? count : 0);
    } catch {
      if (!isMountedRef.current || reqId !== requestIdRef.current) return;
      setOpenSessions([]);
      setOpenSessionsCount(0);
    }
  }, [user]);

  useEffect(() => {
    refreshOpenSessions();
  }, [refreshOpenSessions]);

  useAutoRefresh(refreshOpenSessions, 15000, {
    enabled: Boolean(user),
    resource: ['cashier_sessions'],
  });

  const hasOpenSession = openSessionsCount > 0;
  const currentUserHasOpenSession =
    Boolean(user?.id) &&
    openSessions.some((s) => String(s.user_id) === String(user.id));
  const hasOtherOpenSession = hasOpenSession && !currentUserHasOpenSession;

  return {
    openSessions,
    openSessionsCount,
    hasOpenSession,
    currentUserHasOpenSession,
    hasOtherOpenSession,
    refreshOpenSessions,
  };
};

export default useOpenCashierSessions;
