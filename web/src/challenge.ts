/** The 140-day challenge: 17 Dec 2026 is day 1. */
export const CHALLENGE_START = '2026-12-17';
export const CHALLENGE_DAYS = 140;

const quotes = [
  'Small steps every day add up to big change.',
  'You do not have to be perfect. You just have to show up today.',
  'Discipline is choosing what you want most over what you want now.',
  'One more day, one more win.',
  'Progress, not perfection.',
  'The pain of discipline is smaller than the pain of regret.',
  'Start where you are. Use what you have. Do what you can.',
  'Consistency beats intensity.',
  'Every lapse is a lesson. Every day is a fresh start.',
  'Be stronger than your excuses.',
  'Your future self is watching. Make them proud.',
  'Do it for the person you are becoming.',
  'It always seems impossible until it is done.',
  'Win the morning, win the day.',
  'Habits are built one day at a time.',
  'Fall seven times, stand up eight.',
  'Focus on the next right thing.',
  'The only bad workout is the one that did not happen.',
  'Motivation gets you started. Habit keeps you going.',
  'Trust the process, and keep going.',
  'Today is a good day to keep your promise to yourself.',
  'Slow progress is still progress.',
  'You are one decision away from a better day.',
  'Show up. Work hard. Repeat.',
  'Strong people are built by hard days.',
  'Your streak is a promise you keep to yourself.',
  'Dream big. Start small. Act now.',
  'Keep going. You are closer than you think.',
  'Make today count.',
  'Done is better than perfect.',
];

function dayNumber(date: string): number {
  const [year, month, day] = date.split('-').map(Number);
  const [startYear, startMonth, startDay] = CHALLENGE_START.split('-').map(Number);
  return Math.round((Date.UTC(year, month - 1, day) - Date.UTC(startYear, startMonth - 1, startDay)) / 86_400_000) + 1;
}

/** 1-based challenge day for a local YYYY-MM-DD date. Zero or less means not started; above 140 means finished. */
export function challengeDay(date: string): number { return dayNumber(date); }

/** One stable quote per calendar day, so it does not change on every render. */
export function quoteFor(date: string): string {
  const index = ((dayNumber(date) % quotes.length) + quotes.length) % quotes.length;
  return quotes[index];
}
