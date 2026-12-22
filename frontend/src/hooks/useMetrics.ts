import { useQuery } from '@tanstack/react-query'
import { fetchMetrics } from '../api/metrics'

export function useMetrics() {
  return useQuery({
    queryKey: ['metrics'],
    queryFn:  fetchMetrics,
    refetchInterval: 30_000,         // refresh every 30 s
    retry: 3,
    staleTime: 15_000,
  })
}
