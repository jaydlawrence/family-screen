import { useQuery } from '@tanstack/react-query';
import axios from 'axios';

export interface Weather {
  city: string;
  temperature: number;
  condition: string;
  description: string;
  humidity: number;
  wind: number;
  solarTimes?: unknown;
  forecast: Array<{
    dayName: string;
    dayNumber: number;
    min: number;
    max: number;
    condition: string;
  }>;
  hourlyTrend: Array<{
    time: string;
    temp: number;
    precip: number;
  }>;
}

export function useWeather({ refresh = false } = {}) {
  return useQuery({
    queryKey: ['weather', 'current'],
    queryFn: async ({ signal }) => {
      const { data } = await axios.get<Weather>('/api/weather/current', { signal, timeout: 15_000 });
      return data;
    },
    staleTime: 5 * 60 * 1000,
    refetchInterval: refresh ? 5 * 60 * 1000 : false,
    refetchIntervalInBackground: true,
  });
}
