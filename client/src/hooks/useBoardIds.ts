import { useQuery } from '@tanstack/react-query';
import axios from 'axios';

type BoardIds = Record<'shopping' | 'todo' | 'homeschool' | 'chores', string | null>;

export function useBoardIds() {
  return useQuery({
    queryKey: ['system', 'boards'],
    queryFn: async ({ signal }) => (await axios.get<BoardIds>('/api/system/boards', { signal })).data,
    refetchInterval: 10_000,
  });
}
