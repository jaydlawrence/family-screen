import { useQuery } from '@tanstack/react-query';
import axios from 'axios';

interface Meal {
  date: string;
  breakfast: string;
  lunch: string;
  dinner: string;
  snack: string;
}

export const MEAL_CATEGORIES = [
  { id: 'breakfast', label: 'Breakfast', bg: 'bg-meal-breakfast', border: 'border-meal-breakfast-border' },
  { id: 'lunch', label: 'Lunch', bg: 'bg-meal-lunch', border: 'border-meal-lunch-border' },
  { id: 'dinner', label: 'Dinner', bg: 'bg-meal-dinner', border: 'border-meal-dinner-border' },
  { id: 'snack', label: 'Snack', bg: 'bg-meal-snack', border: 'border-meal-snack-border' },
] as const;

export function useMeals() {
  return useQuery<Meal[]>({
    queryKey: ['meals'],
    queryFn: async () => {
      const res = await axios.get<Meal[]>('/api/meals');
      return res.data;
    },
    refetchInterval: 300000,
  });
}
