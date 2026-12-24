import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { clsx } from 'clsx';

import { dateKey } from '../utils/dateKey';
import { MEAL_CATEGORIES, useMeals } from './meals';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function MealPlan() {
  const [viewDate, setViewDate] = useState(new Date());

  const startOfWeek = new Date(viewDate);
  const day = startOfWeek.getDay();
  startOfWeek.setDate(startOfWeek.getDate() - day);
  startOfWeek.setHours(0, 0, 0, 0);

  const { data: meals, isLoading } = useMeals();

  const navigateWeek = (direction: number) => {
    const newDate = new Date(viewDate);
    newDate.setDate(viewDate.getDate() + direction * 7);
    setViewDate(newDate);
  };

  const weekDays = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(startOfWeek);
    d.setDate(startOfWeek.getDate() + i);
    return d;
  });

  const getMealForDate = (date: Date) => {
    return meals?.find(meal => meal.date === dateKey(date));
  };

  const renderContent = (content: string) => {
    if (!content) return null;
    return content.split('|').map((line, i) => (
      <p key={i} className="text-sm font-bold text-text-primary leading-tight mb-1">{line}</p>
    ));
  };

  if (isLoading) return <div className="p-10 text-text-primary text-xl font-bold">Loading Menu...</div>;

  return (
    <div className="p-10 h-full flex flex-col bg-background overflow-hidden">
      {/* Navigation Header */}
      <div className="flex justify-between items-center mb-8">
        <div className="flex items-center gap-6">
          <div className="flex gap-2">
            <button 
              onClick={() => navigateWeek(-1)}
              className="p-3 bg-surface border border-border-subtle rounded-2xl hover:bg-surface-inset transition-colors active:scale-90"
            >
              <ChevronLeft size={24} />
            </button>
            <button 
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
          onClick={() => setViewDate(new Date())}
          className="px-6 py-3 bg-surface border border-border-subtle rounded-2xl font-bold text-text-secondary hover:bg-surface-inset transition-colors active:scale-95"
        >
          Today
        </button>
      </div>

      {/* Meal Grid */}
      <div className="flex-1 overflow-hidden flex flex-col border border-border-subtle rounded-[2.5rem] bg-surface shadow-sm">
        {/* Days Header */}
        <div className="grid grid-cols-[100px_1fr_1fr_1fr_1fr_1fr_1fr_1fr] border-b border-border-subtle bg-surface-inset">
          <div className="p-4 border-r border-border-subtle"></div>
          {weekDays.map((date, i) => {
            const isToday = date.toDateString() === new Date().toDateString();
            return (
              <div key={i} className={clsx(
                "p-4 text-center border-r border-border-subtle last:border-r-0 flex flex-col items-center gap-1",
                isToday && "bg-primary/5"
              )}>
                <span className="text-xs font-black uppercase tracking-widest text-text-secondary">
                  {DAYS[i]}
                </span>
                <span className={clsx(
                  "text-xl font-black rounded-full w-10 h-10 flex items-center justify-center",
                  isToday ? "bg-primary text-on-primary shadow-md" : "text-text-primary"
                )}>
                  {date.getDate()}
                </span>
              </div>
            );
          })}
        </div>

        {/* Rows container */}
        <div className="min-h-0 flex-1 flex flex-col overflow-y-auto custom-scrollbar touch-none" data-pan-scroll>
          {MEAL_CATEGORIES.map((cat) => (
            <div key={cat.id} className="flex-1 grid grid-cols-[100px_1fr_1fr_1fr_1fr_1fr_1fr_1fr] border-b border-border-subtle last:border-b-0 min-h-[140px]">
              {/* Category Label */}
              <div className="p-4 border-r border-border-subtle flex items-center justify-center bg-surface-inset">
                <span className="text-xs font-black uppercase tracking-[0.2em] text-text-secondary rotate-[-90deg] whitespace-nowrap">
                  {cat.label}
                </span>
              </div>
              
              {/* Day Cells */}
              {weekDays.map((date, i) => {
                const meal = getMealForDate(date);
                const content = meal?.[cat.id] ?? '';
                const isToday = date.toDateString() === new Date().toDateString();
                
                return (
                  <div key={i} className={clsx(
                    "p-3 border-r border-border-subtle last:border-r-0 transition-colors",
                    isToday && "bg-primary/[0.02]"
                  )}>
                    <div className={clsx(
                      "w-full h-full rounded-2xl border p-4 shadow-sm flex flex-col justify-center text-center transition-all",
                      content ? `${cat.bg} ${cat.border}` : "bg-surface-inset border-transparent opacity-20"
                    )}>
                      {renderContent(content)}
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
