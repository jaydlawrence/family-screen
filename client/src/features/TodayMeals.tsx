import { useEffect, useState } from 'react';
import { clsx } from 'clsx';
import { Utensils } from 'lucide-react';
import { dateKey } from '../utils/dateKey';
import { MEAL_CATEGORIES, useMeals } from './meals';

export function TodayMeals() {
  const { data: meals, isPending, isError } = useMeals();
  const [today, setToday] = useState(() => dateKey(new Date()));

  useEffect(() => {
    const timer = window.setInterval(() => setToday(dateKey(new Date())), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const meal = meals?.find(entry => entry.date === today);
  const menu = MEAL_CATEGORIES.map(category => ({
    ...category,
    items: (meal?.[category.id] ?? '').split('|').map(item => item.trim()).filter(Boolean),
  }));
  const hasMeals = menu.some(category => category.items.length > 0);

  return (
    <section aria-labelledby="today-meals-heading" className="min-w-0 rounded-[3rem] border border-border-subtle bg-surface p-6 shadow-xl">
      <div className="mb-3 flex items-center gap-4">
        <div className="rounded-2xl bg-primary/10 p-3 text-primary shadow-inner">
          <Utensils size={24} aria-hidden="true" />
        </div>
        <h2 id="today-meals-heading" className="text-2xl font-black tracking-tight text-text-primary">Today's Meals</h2>
      </div>
      {hasMeals ? (
        <dl className="grid max-h-40 grid-cols-2 gap-2 overflow-y-auto custom-scrollbar lg:grid-cols-4 touch-none" data-pan-scroll>
          {menu.map(({ id, label, bg, border, items }) => (
            <div key={id} className={clsx('min-w-0 rounded-2xl border px-3 py-2', bg, border)}>
              <dt className="text-xs font-bold uppercase tracking-wide text-text-secondary">{label}</dt>
              <dd className="text-base font-bold wrap-anywhere text-text-primary">
                {items.length ? items.map((item, index) => <div key={index}>{item}</div>) : '—'}
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <p role="status" className="font-semibold text-text-secondary">
          {isPending ? 'Loading meals…' : isError ? 'Meal plan unavailable.' : 'No meals planned for today.'}
        </p>
      )}
    </section>
  );
}
