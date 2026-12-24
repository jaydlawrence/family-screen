import { useState, useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import axios from 'axios';
import { useWeather } from '../hooks/useWeather';
import { Menu, Settings, X } from 'lucide-react';
import { WeatherIcon } from './WeatherIcon';
import { clsx } from 'clsx';

interface TopHeaderProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
}

export function TopHeader({ activeTab, setActiveTab }: TopHeaderProps) {
  const [time, setTime] = useState(new Date());
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const timer = setInterval(() => setTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Close menu when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const { data: displayName } = useQuery({
    queryKey: ['system', 'display-name'],
    queryFn: async ({ signal }) =>
      (await axios.get<{ displayName: string }>('/api/system/display-name', { signal })).data.displayName,
  });
  const { data: weather } = useWeather();

  const formatDate = (date: Date) => {
    return date.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
  };

  const formatTime = (date: Date) => {
    return date.toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    });
  };

  return (
    <header className="h-20 bg-surface border-b border-border-subtle flex items-center px-10 justify-between shadow-sm z-50 relative">
      <div className="flex items-center gap-6">
        <div className="flex items-center gap-3">
          <span className="text-2xl font-black text-text-primary tracking-tight">
            {displayName ?? 'Our Family'}
          </span>
          <span className="text-2xl font-light text-text-secondary opacity-40">|</span>
          <span className="text-2xl font-black text-text-primary tracking-tight">
            {formatDate(time)}
          </span>
          <span className="text-2xl font-light text-text-secondary opacity-40">|</span>
          <span className="text-2xl font-black text-text-primary tracking-tight">
            {formatTime(time)}
          </span>
        </div>

        {weather && (
          <div className="flex items-center gap-4 ml-8 bg-surface-inset px-5 py-2 rounded-2xl border border-border-subtle">
            <WeatherIcon condition={weather.condition} className="w-8 h-8" />
            <span className="text-2xl font-black text-text-primary">
              {Math.round(weather.temperature)}°F
            </span>
          </div>
        )}
      </div>

      <div className="flex items-center relative" ref={menuRef}>
        <button
          aria-label="Settings menu"
          aria-expanded={isMenuOpen}
          onClick={() => setIsMenuOpen(!isMenuOpen)}
          className={clsx(
            "p-3 rounded-2xl transition-all duration-200",
            isMenuOpen ? "bg-primary text-on-primary shadow-lg" : "text-text-secondary hover:bg-surface-inset hover:text-text-primary"
          )}
        >
          {isMenuOpen ? <X size={28} /> : <Menu size={28} />}
        </button>

        {isMenuOpen && (
          <div className="absolute top-16 right-0 w-64 bg-surface border border-border-subtle shadow-2xl rounded-3xl p-3 z-[60] animate-in fade-in zoom-in-95 duration-200 origin-top-right">
            <button
              onClick={() => {
                setActiveTab('system');
                setIsMenuOpen(false);
              }}
              className={clsx(
                "w-full flex items-center gap-4 p-4 rounded-2xl transition-colors",
                activeTab === 'system' ? "bg-primary/10 text-primary" : "text-text-secondary hover:bg-surface-inset"
              )}
            >
              <div className={clsx(
                "p-2 rounded-xl",
                activeTab === 'system' ? "bg-primary text-on-primary" : "bg-surface-inset text-text-secondary"
              )}>
                <Settings size={20} />
              </div>
              <span className="font-bold text-lg">System Settings</span>
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
