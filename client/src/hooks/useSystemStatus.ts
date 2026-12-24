import { useQuery, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';

export interface ProviderStatus {
  state: 'unconfigured' | 'waiting' | 'ready' | 'empty' | 'failed';
  lastSuccessAt: string | null;
  lastFailureAt: string | null;
  stale: boolean;
}

interface SystemStatus {
  database: { connected: boolean; type: string };
  trello: ProviderStatus;
  googleCalendar: ProviderStatus;
  mealPlan: { connected: boolean; details: string };
  weather: { connected: boolean; details: string };
}

const statusKey = ['system', 'status'] as const;

function updated(before: ProviderStatus | undefined, after: ProviderStatus) {
  return before?.lastSuccessAt !== after.lastSuccessAt || before?.lastFailureAt !== after.lastFailureAt;
}

export function useSystemStatus() {
  const client = useQueryClient();
  return useQuery({
    queryKey: statusKey,
    queryFn: async ({ signal }) => {
      const previous = client.getQueryData<SystemStatus>(statusKey);
      const { data } = await axios.get<SystemStatus>('/api/system/status', { signal });
      const changed = [
        ...(updated(previous?.trello, data.trello) ? ['kanban'] : []),
        ...(updated(previous?.googleCalendar, data.googleCalendar) ? ['calendar'] : []),
      ];
      // Keep the previous status visible until active screens have read the newly synced rows.
      await Promise.all(changed.map(async key => {
        const queryKey = [key];
        await client.cancelQueries({ queryKey, type: 'active' });
        await client.invalidateQueries({ queryKey }, { throwOnError: true });
      }));
      return data;
    },
    refetchInterval: 10_000,
  });
}
