import { Calendar, WandSparkles, GraduationCap, ShoppingCart, Utensils, Banknote, ListTodo, Image } from 'lucide-react';

export const optionalTabs = [
  { id: 'calendar', icon: Calendar, label: 'Calendar' },
  { id: 'todo', icon: ListTodo, label: 'TO DO' },
  { id: 'lists', icon: ShoppingCart, label: 'Shopping' },
  { id: 'chores', icon: WandSparkles, label: 'Chores' },
  { id: 'homeschool', icon: GraduationCap, label: 'School' },
  { id: 'meals', icon: Utensils, label: 'Meals' },
  { id: 'money', icon: Banknote, label: 'Money' },
  { id: 'photos', icon: Image, label: 'Photos' },
] as const;

export type OptionalTab = typeof optionalTabs[number]['id'];
export const hiddenTabsKey = 'hidden-sidebar-tabs';

export function readHiddenTabs(pending = new Map<OptionalTab, boolean>()): OptionalTab[] {
  let saved: unknown = [];
  try {
    saved = JSON.parse(localStorage.getItem(hiddenTabsKey) ?? '[]');
  } catch {
    // A damaged preference should leave the sidebar usable.
  }
  return optionalTabs.map(tab => tab.id).filter(id =>
    pending.get(id) ?? (Array.isArray(saved) && saved.includes(id)),
  );
}
