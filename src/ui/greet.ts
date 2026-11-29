/** "Good morning" and the date, as the header shows them on a computer and the home screen on a phone. */
export function dayGreeting(hi: boolean, now = new Date()): { greeting: string; today: string } {
  const hour = now.getHours();
  return {
    greeting: hi ? 'नमस्ते' : hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening',
    today: now.toLocaleDateString(hi ? 'hi-IN' : 'en-IN', { weekday: 'long', day: 'numeric', month: 'long' }),
  };
}
