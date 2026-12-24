import { Sun, CloudSun, CloudRain, CloudLightning, Snowflake, Cloud } from 'lucide-react';
import { clsx } from 'clsx';

interface WeatherIconProps {
  condition: string;
  className?: string;
  onDarkSurface?: boolean;
}

export function WeatherIcon({ condition, className, onDarkSurface = false }: WeatherIconProps) {
  const cond = condition.toLowerCase();

  if (cond.includes('sun') || cond.includes('clear')) {
    return <Sun className={clsx(className, onDarkSurface ? 'text-amber-200' : 'text-amber-700 dark:text-amber-200')} />;
  }
  if (cond.includes('storm') || cond.includes('lightning')) {
    return <CloudLightning className={clsx(className, onDarkSurface ? 'text-violet-200' : 'text-violet-700 dark:text-violet-200')} />;
  }
  if (cond.includes('rain')) {
    return <CloudRain className={clsx(className, onDarkSurface ? 'text-sky-200' : 'text-sky-700 dark:text-sky-200')} />;
  }
  if (cond.includes('snow')) {
    return <Snowflake className={clsx(className, onDarkSurface ? 'text-sky-100' : 'text-sky-700 dark:text-sky-100')} />;
  }

  const Icon = cond.includes('cloud') ? CloudSun : Cloud;
  return <Icon className={clsx(className, onDarkSurface ? 'text-blue-100' : 'text-text-secondary')} />;
}
