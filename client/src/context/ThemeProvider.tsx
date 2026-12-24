import { useCallback, useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from 'react';
import { useWeather } from '../hooks/useWeather';
import { ThemeContext } from './ThemeContext';
import { isSolarNight, readSolarTimes, type ThemeMode } from './solarTheme';

function loadSolarTimes() {
  try {
    return readSolarTimes(JSON.parse(localStorage.getItem('theme-solar-times') ?? 'null'));
  } catch {
    return undefined;
  }
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setSelectedMode] = useState<ThemeMode>(() => {
    const saved = localStorage.getItem('theme-mode');
    return saved === 'light' || saved === 'dark' ? saved : 'auto';
  });
  const [now, setNow] = useState(() => new Date());
  const { data: weather } = useWeather({ refresh: true });
  const reportedTimes = useMemo(() => readSolarTimes(weather?.solarTimes), [weather]);
  const solarTimes = useMemo(() => reportedTimes ?? loadSolarTimes(), [reportedTimes]);
  const isDark = mode === 'auto' ? isSolarNight(now, solarTimes) : mode === 'dark';

  useEffect(() => {
    if (reportedTimes) localStorage.setItem('theme-solar-times', JSON.stringify(reportedTimes));
  }, [reportedTimes]);

  useLayoutEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
  }, [isDark]);

  useEffect(() => {
    localStorage.setItem('theme-mode', mode);
    if (mode !== 'auto') return;
    const checkTime = () => setNow(new Date());
    const timer = window.setInterval(checkTime, 1000);
    document.addEventListener('visibilitychange', checkTime);
    window.addEventListener('focus', checkTime);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', checkTime);
      window.removeEventListener('focus', checkTime);
    };
  }, [mode]);

  const setMode = useCallback((next: ThemeMode) => {
    setNow(new Date());
    setSelectedMode(next);
  }, []);
  const value = useMemo(() => ({ mode, setMode }), [mode, setMode]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
