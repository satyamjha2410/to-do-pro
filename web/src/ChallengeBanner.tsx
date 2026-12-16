import { useEffect, useState } from 'react';
import { useMatch } from 'react-router-dom';
import { CHALLENGE_DAYS, challengeDay, quoteFor } from './challenge';
import { localDate } from './date';

export function ChallengeBanner() {
  const [today, setToday] = useState(localDate());
  // Keeps the day number right when the app is left open past midnight.
  useEffect(() => { const timer = setInterval(() => setToday(localDate()), 60_000); return () => clearInterval(timer); }, []);
  // On a Day page the header follows the date being viewed; on other pages it shows today.
  const requested = useMatch('/day/:date')?.params.date ?? today;
  const shown = Number.isFinite(challengeDay(requested)) ? requested : today;
  const day = challengeDay(shown);
  const left = CHALLENGE_DAYS - day;
  const status = day > CHALLENGE_DAYS ? 'Complete 🎉' : day >= 1 ? `Challenge day ${day} of ${CHALLENGE_DAYS}` : '';
  return <section className="challenge-banner" aria-label={`${CHALLENGE_DAYS} day challenge`}>
    <p className="challenge-title">{CHALLENGE_DAYS}-day challenge</p>
    {status && <p className="challenge-status">{status}</p>}
    {day >= 1 && day <= CHALLENGE_DAYS && <>
      <progress value={day} max={CHALLENGE_DAYS} aria-label="Challenge progress" />
      <p className="muted">{left === 0 ? 'Final day. Finish strong!' : `${left} day${left === 1 ? '' : 's'} to go`}</p>
    </>}
    <p className="quote">“{quoteFor(shown)}”</p>
  </section>;
}
