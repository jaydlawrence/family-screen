import { useState, useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import axios from 'axios';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { dateKey } from '../utils/dateKey';
import { useSwipeScroll } from '../hooks/useSwipeScroll';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

interface WeekEvent {
  id: string;
  title: string;
  day: string;
  date: string; // YYYY-MM-DD
  time: string;
  startMinute: number;
  endMinute: number;
  color: string;
  isAllDay: boolean;
}

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const HOURS = Array.from({ length: 24 }, (_, i) => i);

const MINUTES_PER_DAY = 24 * 60;
const MINIMUM_EVENT_MINUTES = 15;

function displayStart(event: WeekEvent) {
  return Math.min(event.startMinute, MINUTES_PER_DAY - MINIMUM_EVENT_MINUTES);
}

function displayEnd(event: WeekEvent) {
  return Math.max(event.endMinute, displayStart(event) + MINIMUM_EVENT_MINUTES);
}

function layoutTimedEvents(timedEvents: WeekEvent[]) {
  const sorted = [...timedEvents].sort((a, b) => displayStart(a) - displayStart(b) || a.id.localeCompare(b.id));
  const positioned: Array<WeekEvent & { left: number; width: number }> = [];
  let group: Array<{ event: WeekEvent; lane: number }> = [];
  let laneEnds: number[] = [];
  let groupEnd = 0;

  function finishGroup() {
    const width = 100 / laneEnds.length;
    for (const { event, lane } of group) positioned.push({ ...event, left: lane * width, width });
    group = [];
    laneEnds = [];
    groupEnd = 0;
  }

  for (const event of sorted) {
    const start = displayStart(event);
    const end = displayEnd(event);
    if (group.length && start >= groupEnd) finishGroup();
    const freeLane = laneEnds.findIndex(laneEnd => laneEnd <= start);
    const lane = freeLane < 0 ? laneEnds.length : freeLane;
    laneEnds[lane] = end;
    group.push({ event, lane });
    groupEnd = Math.max(groupEnd, end);
  }
  if (group.length) finishGroup();
  return positioned;
}

export function CalendarView() {
  const [viewDate, setViewDate] = useState(new Date());
  const [now, setNow] = useState(new Date());
  const swipeScroll = useSwipeScroll('vertical');
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  // Update "now" every minute for the time bar
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);

  const startOfWeek = new Date(viewDate);
  const day = startOfWeek.getDay();
  const diff = startOfWeek.getDate() - day + (day === 0 ? -6 : 1); // Adjust to Monday
  startOfWeek.setDate(diff);
  startOfWeek.setHours(0, 0, 0, 0);

  const weekKey = dateKey(startOfWeek);
  const weekDays = DAYS.map((day, index) => {
    const date = new Date(startOfWeek);
    date.setDate(startOfWeek.getDate() + index);
    return { day, date, key: dateKey(date) };
  });
  const { data: events, isLoading } = useQuery<WeekEvent[]>({
    queryKey: ['calendar', 'week', weekKey],
    queryFn: async () => {
      const res = await axios.get(`/api/calendar/week?start=${weekKey}`);
      return res.data;
    },
  });

  // Auto-scroll when the week finishes loading
  useEffect(() => {
    const grid = scrollContainerRef.current;
    if (isLoading || !grid) return;
    const now = new Date();
    const minutes = now.getHours() * 60 + now.getMinutes();
    grid.scrollTop = minutes / MINUTES_PER_DAY * grid.scrollHeight - grid.clientHeight / 2;
  }, [isLoading]);

  const daysWithEvents = weekDays.map(day => {
    const dayEvents = (events ?? []).filter(event => event.date === day.key);
    return {
      ...day,
      allDay: dayEvents.filter(event => event.isAllDay),
      timed: layoutTimedEvents(dayEvents.filter(event => !event.isAllDay)),
    };
  });

  const navigateWeek = (direction: number) => {
    const newDate = new Date(viewDate);
    newDate.setDate(viewDate.getDate() + direction * 7);
    setViewDate(newDate);
  };

  const goToToday = () => {
    setViewDate(new Date());
  };

  const todayKey = dateKey(now);
  const timeBarPosition = (now.getHours() + now.getMinutes() / 60) * 5;

  return (
    <div className="p-10 h-full flex flex-col bg-background overflow-hidden">
      {/* Navigation Header - Unified with MealPlan style */}
      <div className="flex justify-between items-center mb-8">
        <div className="flex items-center gap-6">
          <div className="flex gap-2">
            <button 
              aria-label="Previous week"
              onClick={() => navigateWeek(-1)}
              className="p-3 bg-surface border border-border-subtle rounded-2xl hover:bg-surface-inset transition-colors active:scale-90"
            >
              <ChevronLeft size={24} />
            </button>
            <button 
              aria-label="Next week"
              onClick={() => navigateWeek(1)}
              className="p-3 bg-surface border border-border-subtle rounded-2xl hover:bg-surface-inset transition-colors active:scale-90"
            >
              <ChevronRight size={24} />
            </button>
          </div>
          <div>
            <h1 className="text-3xl font-black text-text-primary tracking-tight">
              Week of {startOfWeek.toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}
            </h1>
          </div>
        </div>
        <button 
          onClick={goToToday}
          className="px-6 py-3 bg-surface border border-border-subtle rounded-2xl font-bold text-text-secondary hover:bg-surface-inset transition-colors active:scale-95"
        >
          Today
        </button>
      </div>

      {/* Calendar Container */}
      <div className="flex-1 bg-surface rounded-[2rem] shadow-xl border border-border-subtle flex flex-col overflow-hidden">
        {/* Day Headers */}
        <div className="flex border-b border-border-subtle bg-surface-inset flex-shrink-0">
          <div className="w-20 flex-shrink-0 border-r border-border-subtle"></div>
          {weekDays.map(({ day, date, key }) => {
            const active = key === todayKey;
            
            return (
              <div key={day} className={cn(
                "flex-1 py-4 text-center border-r border-border-subtle last:border-0 relative",
                active && "bg-primary/5"
              )}>
                <p className={cn("text-xs font-bold uppercase tracking-widest mb-1", active ? "text-primary" : "text-text-secondary")}>
                  {day.slice(0, 3)}
                </p>
                <p className={cn("text-2xl font-black", active ? "text-primary" : "text-text-secondary")}>
                  {date.getDate()}
                </p>
                {active && <div className="absolute bottom-0 left-0 right-0 h-1 bg-primary rounded-t-full" />}
              </div>
            );
          })}
        </div>

        {/* All-Day Events Row */}
        <div className="flex border-b border-border-subtle bg-surface flex-shrink-0 min-h-[3.5rem]">
          <div className="w-20 flex-shrink-0 border-r border-border-subtle bg-surface-inset flex items-center justify-center">
            <span className="text-[10px] font-black text-text-secondary uppercase tracking-tighter vertical-text">All Day</span>
          </div>
          {daysWithEvents.map(({ day, key, allDay }) => (
            <div key={day} className={cn(
              "flex-1 p-1.5 border-r border-border-subtle last:border-0 flex flex-col gap-1",
              key === todayKey && "bg-primary/[0.02]"
            )}>
              {!isLoading && allDay.map(event => (
                  <div
                    key={event.id}
                    className={cn(
                      "rounded-lg px-3 py-1.5 text-xs font-bold shadow-sm border border-current/25 truncate animate-in fade-in slide-in-from-top-1",
                      event.color
                    )}
                  >
                    {event.title}
                  </div>
                ))}
            </div>
          ))}
        </div>

        {/* Time Grid */}
        <div className="flex-1 overflow-y-auto relative scrollbar-hide touch-none" ref={scrollContainerRef} {...swipeScroll}>
          <div className="flex relative min-h-full">
            
            {/* Time Labels */}
            <div className="w-20 flex-shrink-0 bg-surface-inset border-r border-border-subtle relative z-10">
              {HOURS.map((hour) => (
                <div key={hour} className="h-[5rem] flex justify-end pr-4 pt-2 text-sm font-bold text-text-secondary">
                  {hour % 12 || 12} {hour < 12 ? 'AM' : 'PM'}
                </div>
              ))}
            </div>

            {/* Grid Columns */}
            <div className="flex-1 flex relative">
              {/* Horizontal grid lines overlay */}
              <div className="absolute inset-0 pointer-events-none flex flex-col">
                {HOURS.map((hour) => (
                  <div key={hour} className="h-[5rem] border-b border-border-subtle w-full"></div>
                ))}
              </div>

              {/* Current Time Bar Overlay */}
              {weekDays.some(({ key }) => key === todayKey) && (
                <div 
                  className="absolute left-0 right-0 z-20 flex items-center pointer-events-none"
                  style={{ top: `${timeBarPosition}rem` }}
                >
                  <div className="w-3 h-3 bg-red-500 rounded-full -ml-1.5 shadow-sm" />
                  <div className="flex-1 h-0.5 bg-red-500/50" />
                </div>
              )}

              {/* Vertical day columns */}
              {daysWithEvents.map(({ day, key, timed }) => (
                <div key={day} className={cn(
                  "flex-1 border-r border-border-subtle last:border-0 relative",
                  key === todayKey && "bg-primary/[0.02]"
                )}>
                  {/* Events for this day */}
                  {!isLoading && timed.map(event => {
                      const start = displayStart(event);
                      const shownMinutes = displayEnd(event) - start;
                      const compact = shownMinutes < 40;
                      return (
                        <div
                          key={event.id}
                          title={`${event.title} · ${event.time}`}
                          className={cn(
                            "absolute rounded-2xl shadow-md border border-current/25 overflow-hidden transition-all hover:scale-[1.02] active:scale-95 cursor-pointer z-10 animate-in zoom-in-95",
                            compact ? "px-2 py-0.5" : "p-4",
                            event.color
                          )}
                          style={{
                            top: `${start / 60 * 5}rem`,
                            height: `${shownMinutes / 60 * 5}rem`,
                            left: `${event.left + 2}%`,
                            width: `${event.width - 4}%`,
                          }}
                        >
                          {compact ? (
                            <div className="flex items-center gap-1 text-[10px] leading-tight">
                              <span className="shrink-0 font-semibold">{event.time}</span>
                              <p className="min-w-0 truncate font-bold">{event.title}</p>
                            </div>
                          ) : (
                            <>
                              <p className="font-bold text-base leading-tight mb-1">{event.title}</p>
                              <p className="text-xs font-semibold flex items-center gap-1">
                                <span className="w-1.5 h-1.5 rounded-full bg-current opacity-50" />
                                {event.time}
                              </p>
                            </>
                          )}
                        </div>
                      );
                    })}
                </div>
              ))}
            </div>

          </div>
        </div>
      </div>
    </div>
  );
}
