/**
 * This component is never rendered. 
 * Its purpose is to 'trick' the Tailwind JIT compiler into generating 
 * the utility classes that are received dynamically from the backend 
 * (Google Calendar colors, Trello board colors, etc).
 */
export function TailwindSafelist() {
  return (
    <div className="hidden">
      {/* Google Calendar Colors */}
      <div className="bg-calendar-lavender text-calendar-lavender-text" />
      <div className="bg-calendar-sage text-calendar-sage-text" />
      <div className="bg-calendar-grape text-calendar-grape-text" />
      <div className="bg-calendar-flamingo text-calendar-flamingo-text" />
      <div className="bg-calendar-banana text-calendar-banana-text" />
      <div className="bg-calendar-tangerine text-calendar-tangerine-text" />
      <div className="bg-calendar-peacock text-calendar-peacock-text" />
      <div className="bg-calendar-graphite text-calendar-graphite-text" />
      <div className="bg-calendar-blueberry text-calendar-blueberry-text" />
      <div className="bg-calendar-basil text-calendar-basil-text" />
      <div className="bg-calendar-tomato text-calendar-tomato-text" />

      {/* Meal Plan Colors */}
      <div className="bg-meal-breakfast border-meal-breakfast-border" />
      <div className="bg-meal-lunch border-meal-lunch-border" />
      <div className="bg-meal-dinner border-meal-dinner-border" />
      <div className="bg-meal-snack border-meal-snack-border" />
    </div>
  );
}
