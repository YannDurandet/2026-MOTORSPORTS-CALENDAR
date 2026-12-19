/**
 * seriesTimes.js — puts the series pages (/series/{slug}, /series/{slug}/{season})
 * in the visitor's timezone. The pages are pre-rendered in Paris time; this
 * rewrites, when the visitor's zone (or their manual override, see tz.js) isn't
 * Paris:
 *  - the `.meta` line under the title ("SYSTEM TIMEZONE: PARIS (CET/CEST)"),
 *  - every `[data-tz-label]` ("Paris (CET/CEST)" in the notes above the rounds),
 *  - every race chip carrying `data-race-ts` (RoundsList.astro), from the exact
 *    start instant, with the weekday added when the race falls on another day
 *    there than in Paris.
 */
import { SOURCE_TIMEZONE, USER_TIMEZONE, TZ_IS_OVERRIDE } from './tz.js';

const dayIn = (d, timeZone) =>
    d.toLocaleDateString('en-GB', { weekday: 'short', timeZone }).toUpperCase();
const timeIn = (d, timeZone) =>
    d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone });

export function localiseSeriesPage() {
    if (USER_TIMEZONE === SOURCE_TIMEZONE) return;
    const friendly = USER_TIMEZONE.replace(/_/g, ' ');

    const meta = document.querySelector('.header--left > .meta');
    if (meta) {
        meta.textContent = TZ_IS_OVERRIDE
            ? `TIMES SHOWN IN: ${friendly.toUpperCase()} (MANUAL)`
            : `ALL TIMES IN YOUR TIMEZONE: ${friendly.toUpperCase()}`;
    }

    document.querySelectorAll('[data-tz-label]').forEach(el => {
        el.textContent = `in your timezone (${friendly})`;
    });

    document.querySelectorAll('[data-race-ts]').forEach(el => {
        const d = new Date(el.dataset.raceTs);
        if (Number.isNaN(d.getTime())) return;
        // "RACE 16:00" / "START SAT 19:40": keep the word, redo the day and time.
        const word = el.textContent.trim().split(/\s+/)[0];
        const hadDay = /^[A-Z]+ [A-Z]{3} /.test(el.textContent.trim());
        const day = dayIn(d, USER_TIMEZONE);
        const showDay = hadDay || day !== dayIn(d, SOURCE_TIMEZONE);
        el.textContent = `${word} ${showDay ? `${day} ` : ''}${timeIn(d, USER_TIMEZONE)}`;
    });
}
