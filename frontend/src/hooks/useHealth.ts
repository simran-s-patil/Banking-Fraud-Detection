import { useQuery } from '@tanstack/react-query'
import { fetchHealth } from '../api/health'

export function useHealth() {
  return useQuery({
    queryKey: ['health'],
    queryFn:  fetchHealth,
    refetchInterval: 60_000,         // poll every 60 s
    retry: 2,
    staleTime: 30_000,
  })
}
