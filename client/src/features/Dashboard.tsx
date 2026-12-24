import { useQuery } from '@tanstack/react-query';
import axios from 'axios';
import {
  Calendar as CalendarIcon,
  Droplets,
  TrendingUp,
  Navigation,
  ListTodo
} from 'lucide-react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { WeatherIcon } from '../components/WeatherIcon';
import { TodayMeals } from './TodayMeals';
import { useWeather, type Weather } from '../hooks/useWeather';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

interface Event {
  id: string;
  title: string;
  time: string;
  color: string;
}

interface Task {
  id: string;
  content: string;
  assignee?: string | null;
}


const WeatherChart = ({ data }: { data: Weather['hourlyTrend'] }) => {
  if (!data || data.length === 0) return null;

  const temps = data.map(d => d.temp);
  const minTemp = Math.min(...temps);
  const maxTemp = Math.max(...temps);
  const range = (maxTemp - minTemp) || 1;

  const getX = (i: number) => (i / (data.length - 1)) * 100;
  const getY = (t: number) => 40 - ((t - minTemp) / range) * 25 - 5; // 40 is our new viewBox height

  const linePoints = data.map((d, i) => `${getX(i)},${getY(d.temp)}`).join(' ');
  const areaPoints = `${linePoints} 100,40 0,40`;

  return (
    <div className="h-48 my-4 flex flex-col overflow-hidden flex-shrink-0">
      <div className="flex justify-between items-center mb-2 flex-shrink-0">
        <span className="text-[10px] font-black text-blue-100 uppercase flex items-center gap-2 tracking-widest opacity-80">
          <TrendingUp size={14} /> 24h Trend
        </span>
        <span className="text-[10px] font-bold text-blue-100">{minTemp}° – {maxTemp}°</span>
      </div>

      <div className="flex-1 relative mt-2 min-h-0">
        <svg className="w-full h-full overflow-visible block" viewBox="0 0 100 40">
          <defs>
            <linearGradient id="areaGrad" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="white" stopOpacity="0.2" />
              <stop offset="100%" stopColor="white" stopOpacity="0" />
            </linearGradient>
          </defs>

          <path d={`M ${areaPoints}`} fill="url(#areaGrad)" />

          <polyline
            fill="none"
            stroke="white"
            strokeWidth="0.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={linePoints}
            className="opacity-80"
          />

          {/* Sparse Labels */}
          {data.map((d, i) => {
            if (i % 3 !== 0) return null;
            const x = getX(i);
            const y = getY(d.temp);
            const nextPoint = data[i + 3];
            const hideLabel = nextPoint && Math.abs(getY(nextPoint.temp) - y) < 2 && getX(i + 3) - x < 15;

            return (
              <g key={i}>
                <circle cx={x} cy={y} r="0.8" fill="white" />
                {!hideLabel && (
                  <text x={x} y={y - 4} fontSize="4" fill="white" textAnchor="middle" fontWeight="bold">{d.temp}°</text>
                )}
                <text x={x} y={38} fontSize="3" fill="white" opacity="0.85" textAnchor="middle" fontWeight="bold">{d.time}</text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
};

export function Dashboard() {
  const { data: events, isLoading: loadingEvents } = useQuery<Event[]>({
    queryKey: ['calendar', 'today'],
    queryFn: async () => {
      const res = await axios.get('/api/calendar/today');
      return res.data;
    },
  });

  const { data: weather } = useWeather();

  const { data: urgentTasks, isLoading: loadingUrgent } = useQuery<Task[]>({
    queryKey: ['kanban', 'urgent'],
    queryFn: async () => {
      const res = await axios.get('/api/kanban/focus');
      return res.data;
    },
  });

  return (
    <div className="p-10 h-full flex flex-col bg-background overflow-hidden gap-10">

      <div className="grid grid-cols-12 gap-8 flex-1 min-h-0">

        {/* Pro Weather Widget */}
        <div className="col-span-4 min-h-0 min-w-0 bg-gradient-to-br from-indigo-700 via-blue-700 to-sky-800 dark:from-[#242c51] dark:via-[#1d304f] dark:to-[#153c4b] rounded-[3rem] p-10 shadow-2xl flex flex-col text-white border border-white/20 relative overflow-y-auto custom-scrollbar touch-none" data-pan-scroll>
          {/* Header Info */}
          <div className="flex justify-between items-start mb-6">
            <div>
              <p className="text-blue-100 font-black tracking-[0.2em] uppercase text-[10px] mb-2">{weather?.city || 'WEATHER STATION'}</p>
              <div className="flex items-baseline gap-2">
                <h2 className="text-8xl font-black tracking-tighter leading-none">{weather ? Math.round(weather.temperature) : '--'}</h2>
                <span className="text-4xl font-bold text-blue-100">°F</span>
              </div>
              <p className="text-2xl font-bold mt-4 text-white drop-shadow-sm capitalize">{weather?.description || 'Loading...'}</p>
            </div>
            <WeatherIcon condition={weather?.condition || ''} onDarkSurface className="w-24 h-24 drop-shadow-xl" />
          </div>

          {/* Quick Metrics Grid */}
          <div className="grid grid-cols-2 gap-4 mb-6">
            <div className="bg-white/10 backdrop-blur-xl rounded-3xl p-4 border border-white/10 flex items-center gap-4">
              <Droplets className="text-blue-200 w-8 h-8" />
              <div>
                <p className="text-[10px] uppercase font-black text-blue-200">Humidity</p>
                <p className="text-xl font-black">{weather?.humidity}%</p>
              </div>
            </div>
            <div className="bg-white/10 backdrop-blur-xl rounded-3xl p-4 border border-white/10 flex items-center gap-4">
              <Navigation className="text-blue-200 w-8 h-8" />
              <div>
                <p className="text-[10px] uppercase font-black text-blue-200">Wind</p>
                <p className="text-xl font-black">{weather?.wind} <span className="text-xs font-bold text-blue-100">mph</span></p>
              </div>
            </div>
          </div>

          {/* Dynamic Chart - Increased margin to prevent overlapping */}
          <div className="h-48 flex flex-col mb-12 flex-shrink-0">
            {weather && <WeatherChart data={weather.hourlyTrend} />}
          </div>

          {/* Vertical Forecast List - Distribute evenly to fill tall space */}
          <div className="flex-1 flex flex-col shrink-0">
            <p className="text-[10px] font-black text-blue-100 uppercase tracking-widest mb-4 opacity-80">Next 4 Days</p>
            <div className="flex-1 flex flex-col justify-between gap-4">
              {weather?.forecast.map((f, i) => (
                <div key={i} className="bg-white/10 backdrop-blur-md rounded-[2.5rem] p-6 flex items-center justify-between group hover:bg-white/20 transition-all border border-white/5 flex-1">
                  <div className="flex items-center gap-6">
                    <div className="w-14 text-center">
                      <p className="text-xs font-black text-blue-200 uppercase tracking-tighter">{f.dayName.slice(0, 3)}</p>
                      <p className="text-3xl font-black leading-none mt-1">{f.dayNumber}</p>
                    </div>
                    <div className="h-10 w-px bg-white/20" />
                    <WeatherIcon condition={f.condition} onDarkSurface className="w-12 h-12" />
                  </div>

                  <div className="flex items-center gap-8">
                    <div className="text-right">
                      <p className="text-3xl font-black leading-none">{f.max}°</p>
                      <p className="text-[10px] font-bold text-blue-200 mt-1 uppercase tracking-widest">High</p>
                    </div>
                    <div className="text-right w-14">
                      <p className="text-2xl font-bold text-blue-100 leading-none">{f.min}°</p>
                      <p className="text-[9px] font-bold text-blue-100 mt-1 uppercase tracking-widest text-right">Low</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="col-span-8 min-w-0 min-h-0 grid grid-rows-[minmax(16rem,1fr)_auto_auto] gap-5 overflow-y-auto custom-scrollbar touch-none" data-pan-scroll>
          {/* Schedule Widget */}
          <div className="min-h-0 bg-surface rounded-[3rem] p-6 shadow-xl border border-border-subtle flex flex-col">
            <div className="flex items-center justify-between mb-5">
              <div className="flex items-center gap-5">
                <div className="bg-primary/10 p-5 rounded-3xl text-primary shadow-inner">
                  <CalendarIcon size={36} />
                </div>
                <div>
                  <h2 className="text-4xl font-black text-text-primary tracking-tight">Today's Schedule</h2>
                  <p className="text-text-secondary font-bold mt-1 uppercase tracking-widest text-xs">Family Overview</p>
                </div>
              </div>
              <div className="px-6 py-3 bg-surface-inset rounded-2xl border border-border-subtle shadow-sm">
                <p className="text-lg font-black text-text-secondary">{events?.length || 0} EVENTS</p>
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto pr-6 custom-scrollbar touch-none" data-pan-scroll>
              {loadingEvents ? (
                <div className="flex flex-col gap-8">
                  {[1, 2, 3].map(i => <div key={i} className="h-28 bg-surface-inset rounded-[2rem] animate-pulse" />)}
                </div>
              ) : events && events.length > 0 ? (
                events.map((event) => (
                  <div key={event.id} className="flex items-center gap-10 mb-10 last:mb-0 group cursor-pointer">
                    <div className="w-32 text-right flex-shrink-0">
                      <p className="text-2xl font-black text-text-secondary group-hover:text-primary transition-colors tracking-tighter">{event.time}</p>
                    </div>
                    <div className="w-1.5 h-16 rounded-full bg-surface-inset flex-shrink-0 group-hover:bg-primary/30 transition-colors shadow-inner" />
                    <div className={cn(
                      "flex-1 p-8 rounded-[2rem] font-black text-2xl shadow-md border border-current/25 transition-all group-hover:scale-[1.02] active:scale-95",
                      event.color
                    )}>
                      {event.title}
                    </div>
                  </div>
                ))
              ) : (
                <div className="h-full flex flex-col items-center justify-center text-center text-text-secondary">
                  <CalendarIcon size={100} className="text-primary mb-6" />
                  <p className="text-3xl font-black text-text-secondary">Pure Serenity</p>
                  <p className="text-text-secondary text-lg font-bold">Your schedule is wide open.</p>
                </div>
              )}
            </div>
          </div>

          <TodayMeals />

          {/* Current Tasks Widget */}
          <div className="min-w-0 bg-surface rounded-[3rem] p-6 shadow-xl border border-border-subtle flex flex-col">
            <div className="flex items-center gap-4 mb-3">
              <div className="bg-primary/10 p-3 rounded-2xl text-primary shadow-inner">
                <ListTodo size={24} />
              </div>
              <h2 className="text-2xl font-black text-text-primary tracking-tight">Current Tasks</h2>
            </div>
            <div className="flex-1 flex gap-6 overflow-x-auto pb-2 custom-scrollbar touch-none" data-pan-scroll>
              {loadingUrgent ? (
                <div className="h-16 w-64 bg-surface-inset rounded-[2rem] animate-pulse" />
              ) : urgentTasks && urgentTasks.length > 0 ? (
                urgentTasks.map((task) => (
                  <div key={task.id} className="min-w-[280px] px-5 py-3 border-4 border-border-subtle bg-surface-inset rounded-[2.5rem] flex items-start gap-6 hover:border-primary/20 transition-all group">
                    <div className="w-9 h-9 rounded-full border-[6px] border-border-subtle flex-shrink-0 mt-0.5 bg-surface group-hover:border-primary transition-colors shadow-sm"></div>
                    <div>
                      <p className="text-2xl font-black text-text-primary break-words leading-none mb-3">{task.content}</p>
                      <p className="text-sm font-black text-text-secondary uppercase tracking-widest">{task.assignee || ''}</p>
                    </div>
                  </div>
                ))
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center text-text-secondary">
                  <p className="text-2xl font-black">All Done!</p>
                </div>
              )}
            </div>
          </div>
        </div>

      </div>
    </div>
  );
}
