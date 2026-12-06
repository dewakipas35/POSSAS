import { QueryClient } from '@tanstack/react-query';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 10 * 60_000,
      refetchOnWindowFocus: true,
      refetchOnReconnect: true,
      retry: 1,
    },
  },
});

const RESOURCE_QUERY_KEYS = {
  products: [['products']],
  categories: [['categories']],
  'payment-methods': [['payment-methods']],
  sales: [['sales'], ['dashboard'], ['cashier-sessions']],
  sessions: [['cashier-sessions'], ['dashboard']],
  finance: [['dashboard'], ['accounts'], ['expenses'], ['payouts'], ['reports']],
  dashboard: [['dashboard']],
  settings: [['settings']],
};

export function invalidatePosResource(resource = 'all') {
  if (!resource || resource === 'all') {
    return queryClient.invalidateQueries();
  }

  const keys = RESOURCE_QUERY_KEYS[resource];
  if (!keys) {
    return queryClient.invalidateQueries();
  }

  return Promise.all(
    keys.map((queryKey) => queryClient.invalidateQueries({ queryKey }))
  );
}
