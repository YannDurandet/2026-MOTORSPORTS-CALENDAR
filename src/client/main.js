// =============================================
// TIMEZONE CONVERSION \u2014 imported from shared tz.js
// =============================================
import {
    DETECTED_TIMEZONE, USER_TIMEZONE, TZ_IS_OVERRIDE,
    NEEDS_TZ_CONVERSION, convertTimeStr
} from './tz.js';
import { MONTH_NAMES, weekEnd, isPastMonth, isPastWeek, isPreviewYear } from './calendarDates.js';

// The season a calendar element belongs to (month headers and grids carry data-year).
function yearOf(el) {
    return Number(el.closest('[data-year]')?.dataset.year) || new Date().getFullYear();
}
// The season the site presents as current: index.astro writes the build-time
// DEFAULT_CALENDAR_YEAR onto the calendar. It can lead the clock (the site
// shows 2027 from December 2026); without it, fall back to the clock year.
function seasonYear() {
    const season = Number(document.getElementById('calendar-container')?.dataset.season);
    return Number.isFinite(season) && season > 0 ? season : new Date().getFullYear();
}
// Seasons after the current one sit behind the preview toggle.
function inPreview(el) {
    return isPreviewYear(yearOf(el), seasonYear());
}

// =============================================
// SERIES METADATA (categories & regions)
// =============================================
// From the page's #series-meta block, which index.astro generates from
// data/seriesContent.json at build time (ADR-0002): one source, no per-series
// table to keep in sync here. A new series in seriesContent.json appears in
// the filters by itself.
const seriesMetaList = JSON.parse(document.getElementById('series-meta')?.textContent || '[]');
const metaBySlug = Object.fromEntries(seriesMetaList.map(s => [s.slug, s]));

// =============================================
// FILTER CONSTANTS
// =============================================
// One list to keep: the filter buttons follow the seriesContent.json order.
const allSeries = seriesMetaList.map(s => s.slug);
// Region/category vocabularies are derived from the data (a series classified
// under a new region gets its button automatically); the canonical order keeps
// the long-standing buttons first, new ones appended.
const CANONICAL_REGIONS = ['Worldwide', 'Europe', 'USA', 'Asia & Oceania', 'Germany', 'Japan'];
// Held in reserve: filtered out of the buttons below even if a series is
// classified under one, until we add the smaller championships and remove
// it from this list. ("Other countries" is the first reserve region.)
const RESERVE_REGIONS = ['Other countries'];
const CANONICAL_CATEGORIES = ['Open Wheel', 'Endurance', 'Rally', 'Touring', 'Bike', 'GT / Sports Car'];
const uniqOrdered = (vals, canonical) =>
    [...canonical.filter(v => vals.includes(v)), ...vals.filter(v => !canonical.includes(v))];
const ALL_REGIONS = uniqOrdered([...new Set(seriesMetaList.map(s => s.region))], CANONICAL_REGIONS)
    .filter(r => !RESERVE_REGIONS.includes(r));
const ALL_CATEGORIES = uniqOrdered([...new Set(seriesMetaList.map(s => s.category))], CANONICAL_CATEGORIES);

const seriesLabels = {
    f1: 'F1', f1a: 'F1A', fe: 'FE', sf: 'SF', wec: 'WEC', imsa: 'IMSA', wrc: 'WRC',
    indycar: 'INDYCAR', nascar: 'NASCAR', motogp: 'MOTOGP', wsbk: 'WSBK', dtm: 'DTM',
    btcc: 'BTCC', supercars: 'SUPERCARS', elms: 'ELMS', gtwce: 'GTWCE', gtwca: 'GTWCA',
    nls: 'NLS', igtc: 'IGTC', tcr: 'TCR', erc: 'ERC', h24eu: '24H EU',
    psc: 'PORSCHE SC', bgt: 'BRITISH GT', eurx: 'EURO RX', 'asian-le-mans': 'ASIAN LMS',
    oneoff: 'ONE-OFFS'
};

// =============================================
// FILTER STATE
// =============================================
const defaultFilterState = { regions: [], categories: [], hiddenSpecificSeries: [] };

function loadFilterStateFromURL() {
    const params = new URLSearchParams(window.location.search);
    const regionParam = params.get('region');
    const categoryParam = params.get('category');
    const hiddenParam = params.get('hidden');
    if (!regionParam && !categoryParam && !hiddenParam) return null;

    const state = JSON.parse(JSON.stringify(defaultFilterState));
    if (regionParam) state.regions = regionParam.split(',').filter(r => ALL_REGIONS.includes(r));
    if (categoryParam) state.categories = categoryParam.split(',').filter(c => ALL_CATEGORIES.includes(c));
    if (hiddenParam) state.hiddenSpecificSeries = hiddenParam.split(',').filter(s => allSeries.includes(s));
    return state;
}

function filterStateToURL() {
    const params = new URLSearchParams();
    if (filterState.regions.length) params.set('region', filterState.regions.join(','));
    if (filterState.categories.length) params.set('category', filterState.categories.join(','));
    if (filterState.hiddenSpecificSeries.length) params.set('hidden', filterState.hiddenSpecificSeries.join(','));
    const qs = params.toString();
    const url = window.location.pathname + (qs ? '?' + qs : '');
    window.history.replaceState(null, '', url);
}

function loadFilterState() {
    const fromURL = loadFilterStateFromURL();
    if (fromURL) {
        try { localStorage.setItem('motorsportFilters', JSON.stringify(fromURL)); } catch (e) { /* ignore */ }
        return fromURL;
    }
    try {
        const saved = localStorage.getItem('motorsportFilters');
        if (saved) return JSON.parse(saved);
    } catch (e) { /* ignore */ }
    return JSON.parse(JSON.stringify(defaultFilterState));
}

function saveFilterState() {
    try { localStorage.setItem('motorsportFilters', JSON.stringify(filterState)); } catch (e) { /* ignore */ }
}

const filterState = loadFilterState();

// Race dates per series. Read from the inline #series-data block (fetch of
// /data/series.json is only a fallback); see init().
let seriesData = {};
let seriesLoaded = false;


// =============================================
// "THIS WEEKEND" SECTION
// =============================================
function getWeekRaces() {
    const now = new Date();
    const monday = new Date(now);
    monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
    monday.setHours(0, 0, 0, 0);
    const sunday = new Date(monday);
    sunday.setDate(sunday.getDate() + 6);
    sunday.setHours(23, 59, 59, 999);
    // Extend 12h past Sunday midnight to catch races that start at midnight
    // in CET (e.g. 18:00 EDT Sunday = 00:00 CEST Monday)
    const weekEnd = sunday.getTime() + 12 * 3600000;

    let races = findRacesInWindow(monday.getTime(), weekEnd);
    if (races.length === 0) {
        const nextMon = monday.getTime() + 7 * 86400000;
        const nextEnd = weekEnd + 7 * 86400000;
        races = findRacesInWindow(nextMon, nextEnd);
    }
    return races;
}

function findRacesInWindow(startTs, endTs) {
    const now = Date.now();
    const races = [];
    for (const [key, list] of Object.entries(seriesData)) {
        if (!isSeriesVisible(key)) continue;
        for (const r of list) {
            if (r._ts >= startTs && r._ts <= endTs) {
                // A race whose time is TBC (placeholder clock in `date`) counts as
                // finished only once its day is over.
                const finished = r.tbc ? r._ts + 864e5 < now : r._ts < now;
                races.push({ seriesKey: key, name: r.name, date: r.date, _ts: r._ts, tbc: r.tbc === true, finished });
            }
        }
    }
    return races.sort((a, b) => {
        if (a.finished !== b.finished) return a.finished ? 1 : -1;
        return a._ts - b._ts;
    });
}

function formatRaceTime(isoDate) {
    const d = new Date(isoDate);
    const day = d.toLocaleDateString('en-GB', { timeZone: USER_TIMEZONE, weekday: 'short' }).toUpperCase();
    const time = d.toLocaleTimeString('en-GB', { timeZone: USER_TIMEZONE, hour: '2-digit', minute: '2-digit', hour12: false });
    return `${day} ${time}`;
}

function renderThisWeekend() {
    const section = document.getElementById('this-weekend');
    const grid = document.getElementById('this-weekend-grid');
    if (!section || !grid) return;
    // No race data yet: leave the section as the HTML shipped it rather than
    // hiding it and re-showing it once series.json arrives.
    if (!seriesLoaded) return;

    const allRaces = getWeekRaces();
    // Only show upcoming races; hide finished ones so a midnight race doesn't
    // linger as "FINISHED" in the next morning's widget.
    const races = allRaces.filter(r => !r.finished);
    if (races.length === 0) { section.hidden = true; return; }
    section.hidden = false;

    let html = '';
    for (const r of races) {
        html += `<div class="tw-card ev-${r.seriesKey}">`;
        html += `<span class="tag t-${r.seriesKey}">${seriesLabels[r.seriesKey] || r.seriesKey.toUpperCase()}</span>`;
        html += `<div class="tw-name">${r.name}</div>`;
        if (r.tbc) {
            // No published start time: show the day, and no countdown to a placeholder clock.
            html += `<div class="tw-time">${formatRaceTime(r.date).split(' ')[0]} TBC</div>`;
            html += '<div class="tw-countdown">TIME TBC</div>';
        } else {
            html += `<div class="tw-time">${formatRaceTime(r.date)}</div>`;
            html += `<div class="tw-countdown" data-ts="${r._ts}">--</div>`;
        }
        html += '</div>';
    }
    grid.innerHTML = html;
    updateThisWeekendCountdowns();
}

function updateThisWeekendCountdowns() {
    const now = Date.now();
    document.querySelectorAll('.tw-countdown[data-ts]').forEach(el => {
        const ts = parseInt(el.dataset.ts);
        const diff = ts - now;
        if (diff <= 0) {
            const card = el.closest('.tw-card');
            if (card) card.classList.add('tw-card-finished');
            const fin = document.createElement('div');
            fin.className = 'tw-finished';
            fin.textContent = 'FINISHED';
            el.replaceWith(fin);
        } else {
            const d = Math.floor(diff / 864e5), h = Math.floor((diff % 864e5) / 36e5),
                  m = Math.floor((diff % 36e5) / 6e4), s = Math.floor((diff % 6e4) / 1000);
            el.textContent = d > 0 ? `${d}d ${h}h ${m}m ${s}s` : `${h}h ${m}m ${s}s`;
        }
    });
}

// =============================================
// FILTERS
// =============================================
function initFilters() {
    const regionContainer = document.getElementById('region-filters');
    if (!regionContainer) return;

    for (const region of ALL_REGIONS) {
        const btn = document.createElement('button');
        btn.className = 'filter-btn filter-region';
        btn.textContent = region;
        btn.setAttribute('aria-pressed', filterState.regions.includes(region) ? 'true' : 'false');
        if (filterState.regions.includes(region)) btn.classList.add('active');
        btn.addEventListener('click', () => {
            const idx = filterState.regions.indexOf(region);
            if (idx >= 0) { filterState.regions.splice(idx, 1); btn.classList.remove('active'); btn.setAttribute('aria-pressed', 'false'); }
            else { filterState.regions.push(region); btn.classList.add('active'); btn.setAttribute('aria-pressed', 'true'); }
            saveFilterState(); applyFilters();
        });
        regionContainer.appendChild(btn);
    }

    const catContainer = document.getElementById('category-filters');
    if (!catContainer) return;
    for (const cat of ALL_CATEGORIES) {
        const btn = document.createElement('button');
        btn.className = 'filter-btn filter-category';
        btn.textContent = cat;
        btn.setAttribute('aria-pressed', filterState.categories.includes(cat) ? 'true' : 'false');
        if (filterState.categories.includes(cat)) btn.classList.add('active');
        btn.addEventListener('click', () => {
            const idx = filterState.categories.indexOf(cat);
            if (idx >= 0) { filterState.categories.splice(idx, 1); btn.classList.remove('active'); btn.setAttribute('aria-pressed', 'false'); }
            else { filterState.categories.push(cat); btn.classList.add('active'); btn.setAttribute('aria-pressed', 'true'); }
            saveFilterState(); applyFilters();
        });
        catContainer.appendChild(btn);
    }

    const seriesToggles = document.getElementById('series-toggles');

    // Select All / Deselect All utility buttons
    const selectAllBtn = document.createElement('button');
    selectAllBtn.className = 'filter-btn filter-util';
    selectAllBtn.textContent = 'SELECT ALL';
    selectAllBtn.setAttribute('aria-label', 'Select all series');
    selectAllBtn.addEventListener('click', () => {
        filterState.hiddenSpecificSeries = [];
        saveFilterState();
        seriesToggles.querySelectorAll('.filter-btn[data-series]').forEach(b => { b.classList.add('active'); b.setAttribute('aria-pressed', 'true'); });
        applyFilters();
    });
    seriesToggles.appendChild(selectAllBtn);

    const deselectAllBtn = document.createElement('button');
    deselectAllBtn.className = 'filter-btn filter-util';
    deselectAllBtn.textContent = 'DESELECT ALL';
    deselectAllBtn.setAttribute('aria-label', 'Deselect all series');
    deselectAllBtn.addEventListener('click', () => {
        filterState.hiddenSpecificSeries = [...allSeries];
        saveFilterState();
        seriesToggles.querySelectorAll('.filter-btn[data-series]').forEach(b => { b.classList.remove('active'); b.setAttribute('aria-pressed', 'false'); });
        applyFilters();
    });
    seriesToggles.appendChild(deselectAllBtn);

    for (const s of allSeries) {
        const btn = document.createElement('button');
        const isHidden = filterState.hiddenSpecificSeries.includes(s);
        btn.className = `filter-btn filter-${s}${isHidden ? '' : ' active'}`;
        btn.textContent = seriesLabels[s] || s.toUpperCase();
        btn.dataset.series = s;
        btn.setAttribute('aria-pressed', isHidden ? 'false' : 'true');
        btn.addEventListener('click', () => {
            const idx = filterState.hiddenSpecificSeries.indexOf(s);
            if (idx >= 0) { filterState.hiddenSpecificSeries.splice(idx, 1); btn.classList.add('active'); btn.setAttribute('aria-pressed', 'true'); }
            else { filterState.hiddenSpecificSeries.push(s); btn.classList.remove('active'); btn.setAttribute('aria-pressed', 'false'); }
            saveFilterState(); applyFilters();
        });
        seriesToggles.appendChild(btn);
    }

    const clearBtn = document.getElementById('clear-filters-btn');
    if (clearBtn) {
        clearBtn.addEventListener('click', () => {
            filterState.regions = []; filterState.categories = []; filterState.hiddenSpecificSeries = [];
            saveFilterState();
            document.querySelectorAll('.filter-region, .filter-category').forEach(b => { b.classList.remove('active'); b.setAttribute('aria-pressed', 'false'); });
            document.querySelectorAll('#series-toggles .filter-btn').forEach(b => { b.classList.add('active'); b.setAttribute('aria-pressed', 'true'); });
            applyFilters();
        });
    }

    const clearAllBtn = document.getElementById('clear-all-filters');
    if (clearAllBtn) {
        clearAllBtn.addEventListener('click', () => {
            filterState.regions = []; filterState.categories = []; filterState.hiddenSpecificSeries = [];
            saveFilterState();
            document.querySelectorAll('.filter-region, .filter-category').forEach(b => { b.classList.remove('active'); b.setAttribute('aria-pressed', 'false'); });
            document.querySelectorAll('#series-toggles .filter-btn[data-series]').forEach(b => { b.classList.add('active'); b.setAttribute('aria-pressed', 'true'); });
            applyFilters();
        });
    }
}

function isSeriesVisible(seriesKey) {
    const meta = metaBySlug[seriesKey];
    if (!meta) return true;
    if (filterState.hiddenSpecificSeries.includes(seriesKey)) return false;
    if (filterState.regions.length > 0 && !filterState.regions.includes(meta.region)) return false;
    if (filterState.categories.length > 0 && !filterState.categories.includes(meta.category)) return false;
    return true;
}

function filterRows(root) {
    for (const ev of root.querySelectorAll('.event[data-series]')) {
        ev.style.display = isSeriesVisible(ev.dataset.series) ? '' : 'none';
    }
    for (const card of root.querySelectorAll('.card')) {
        const visibleEvents = card.querySelectorAll('.event[data-series]');
        const allHidden = Array.from(visibleEvents).every(ev => ev.style.display === 'none');
        card.style.display = allHidden ? 'none' : '';
    }
}

function applyFilters() {
    filterRows(document);
    const calContainer = document.getElementById('calendar-container');
    const emptyState = document.getElementById('empty-state');
    if (calContainer && emptyState) {
        const anyVisible = calContainer.querySelector('.card:not([style*="display: none"])');
        emptyState.hidden = !!anyVisible;
    }
    // Grey-out / activate the clear-all indicator
    const activeBar = document.getElementById('filter-active-bar');
    if (activeBar) {
        const hasFilters = filterState.regions.length > 0 || filterState.categories.length > 0 || filterState.hiddenSpecificSeries.length > 0;
        activeBar.classList.toggle('has-filters', hasFilters);
    }

    filterStateToURL();
    renderThisWeekend();
}

// =============================================
// HASH / WEEK PERMALINK NAVIGATION
// =============================================
function revealHashTarget() {
    const hash = location.hash.slice(1); // strip '#'
    if (!hash) return false;

    const el = document.getElementById(hash);
    // A week of a past month may not be on the page yet.
    if (!el && /week-\d/.test(hash)) {
        loadPastMonths().then(() => { if (document.getElementById(hash)) revealHashTarget(); });
    }
    if (!el || !el.classList.contains('card')) return false;

    const behavior = document.visibilityState === 'hidden'
        || window.matchMedia('(prefers-reduced-motion: reduce)').matches
        ? 'auto' : 'smooth';

    // If card is inside the past-events accordion, open it first
    const pastContainer = el.closest('#past-events-container');
    if (pastContainer) pastContainer.open = true;

    // If card is inside a later season's preview, expand it first
    if (inPreview(el)) {
        const btn = document.querySelector('.preview-next-btn');
        if (btn && btn.getAttribute('aria-expanded') === 'false') btn.click();
    }

    // A card hidden by filters (display:none) simply doesn't scroll
    requestAnimationFrame(() => {
        el.scrollIntoView({ behavior, block: 'start' });
        // Week cards are laid out only as they near the screen: aim again once
        // the ones around the target have their real heights.
        requestAnimationFrame(() => requestAnimationFrame(() => el.scrollIntoView({ behavior, block: 'start' })));
    });

    return true;
}

// =============================================
// PAST EVENTS
// =============================================
function dimPastEvents() {
    const now = new Date();

    const pastContainer = document.getElementById('past-events-container');
    const pastSummary = document.getElementById('past-events-summary');
    const calContainer = document.getElementById('calendar-container');
    if (!pastContainer || !calContainer) return;

    let pastMonthCount = 0;
    const monthHeaders = Array.from(calContainer.querySelectorAll('.month-header'));

    for (const header of monthHeaders) {
        const year = yearOf(header);
        if (isPreviewYear(year, seasonYear())) continue; // handled by the preview toggle
        // "NOVEMBER", or "JANUARY 2027" for a tagged month
        const monthIdx = MONTH_NAMES.indexOf(header.textContent.trim().split(/\s+/)[0]);
        if (monthIdx >= 0 && isPastMonth(year, monthIdx, now, seasonYear())) {
            const grid = header.nextElementSibling;
            pastContainer.appendChild(header);
            if (grid && grid.classList.contains('cal-grid')) pastContainer.appendChild(grid);
            pastMonthCount++;
        }
    }

    const cards = calContainer.querySelectorAll('.card');
    for (const card of cards) {
        if (inPreview(card)) continue; // handled by the preview toggle
        const headText = card.querySelector('.c-head')?.textContent || '';
        const end = weekEnd(headText, yearOf(card));
        if (end && isPastWeek(end, now)) card.classList.add('past');
    }

    // Months the build left out of the page (loadPastMonths) count too.
    pastMonthCount += Number(pastContainer.dataset.months) || 0;

    if (pastMonthCount > 0 && pastSummary) {
        pastSummary.textContent = `View Past Events (${pastMonthCount} Month${pastMonthCount > 1 ? 's' : ''})`;
        // Note: <details>/<summary> manage open/closed state natively — no aria-expanded needed
    } else {
        pastContainer.hidden = true;
    }
}

// The months already over when the site was built are not in the page: they are
// fetched from /home-past once it has loaded (or sooner, if "View Past Events"
// is opened or a link points at one of their weeks).
let pastMonths;
function loadPastMonths() {
    const box = document.getElementById('past-events-container');
    if (!box?.dataset.src) return Promise.resolve();
    pastMonths ??= fetch(box.dataset.src)
        .then(res => {
            if (!res.ok) throw new Error(`${res.status} on ${box.dataset.src}`);
            return res.text();
        })
        .then(html => {
            const template = document.createElement('template');
            template.innerHTML = html;
            const months = template.content;
            convertPreRenderedTimes(months);
            wireEventRows(months.querySelectorAll('.ev-row'));
            filterRows(months);
            box.querySelector('.past-fallback')?.remove();
            box.querySelector('summary').after(months); // older than anything moved in here
        })
        .catch(err => {
            pastMonths = undefined; // the next open tries again
            console.error('Failed to load past events', err);
        });
    return pastMonths;
}

function setupPastMonths() {
    const box = document.getElementById('past-events-container');
    if (!box?.dataset.src) return;
    box.addEventListener('toggle', () => { if (box.open) loadPastMonths(); });
    const whenIdle = window.requestIdleCallback ?? (fn => setTimeout(fn, 200));
    const load = () => whenIdle(loadPastMonths, { timeout: 2000 });
    if (document.readyState === 'complete') load();
    else window.addEventListener('load', load);
}

// =============================================
// TIMEZONE PICKER
// =============================================
// The pre-rendered HTML timezone conversion is one-shot (convertPreRenderedTimes mutates
// the DOM and cannot run twice), so a timezone change must reload the page. This is the
// honest, bug-free approach — no stale time strings can linger.
function setupTzPicker() {
    const select = document.getElementById('tz-select');
    if (!select) return;

    // Build options: Auto first, then a curated zone list grouped by region.
    // Intl.supportedValuesOf('timeZone') lists 400+ IANA entries (every
    // Europe/* city) — useless in a dropdown. The detected zone and any
    // saved override are always added below so the current pick is visible.
    const CURATED_ZONES = [
        'America/New_York','America/Chicago','America/Denver','America/Phoenix',
        'America/Los_Angeles','America/Anchorage','America/Toronto','America/Vancouver',
        'America/Mexico_City','America/Sao_Paulo','America/Argentina/Buenos_Aires',
        'Europe/London','Europe/Dublin','Europe/Lisbon','Europe/Paris','Europe/Berlin',
        'Europe/Madrid','Europe/Rome','Europe/Amsterdam','Europe/Brussels','Europe/Zurich',
        'Europe/Vienna','Europe/Prague','Europe/Warsaw','Europe/Athens','Europe/Helsinki',
        'Europe/Kyiv','Europe/Istanbul','Europe/Moscow',
        'Africa/Cairo','Africa/Lagos','Africa/Nairobi','Africa/Johannesburg',
        'Asia/Dubai','Asia/Tehran','Asia/Karachi','Asia/Kolkata','Asia/Dhaka',
        'Asia/Bangkok','Asia/Singapore','Asia/Hong_Kong','Asia/Shanghai','Asia/Tokyo',
        'Asia/Seoul','Asia/Jakarta','Asia/Makassar',
        'Australia/Perth','Australia/Adelaide','Australia/Brisbane','Australia/Sydney',
        'Australia/Melbourne',
        'Pacific/Auckland','Pacific/Fiji','Pacific/Honolulu','UTC',
    ];

    const zones = [...new Set([DETECTED_TIMEZONE, USER_TIMEZONE, ...CURATED_ZONES])];

    // Group by prefix
    const groups = {};
    for (const z of zones) {
        const prefix = z.includes('/') ? z.split('/')[0] : 'Other';
        (groups[prefix] ??= []).push(z);
    }

    // Auto option
    const autoOpt = document.createElement('option');
    autoOpt.value = '';
    autoOpt.textContent = `Auto — ${DETECTED_TIMEZONE.replace(/_/g, ' ')}`;
    select.appendChild(autoOpt);

    // Grouped options
    for (const [prefix, tzList] of Object.entries(groups)) {
        const grp = document.createElement('optgroup');
        grp.label = prefix;
        for (const tz of tzList) {
            const opt = document.createElement('option');
            opt.value = tz;
            opt.textContent = tz.replace(/_/g, ' ');
            if (tz === USER_TIMEZONE) opt.selected = true;
            grp.appendChild(opt);
        }
        select.appendChild(grp);
    }

    select.addEventListener('change', () => {
        const val = select.value;
        try {
            if (val) localStorage.setItem('tzOverride', val);
            else localStorage.removeItem('tzOverride');
        } catch { /* storage blocked: the choice can't be kept, the page still reloads */ }
        // Reload so the one-shot convertPreRenderedTimes() runs fresh with new timezone
        location.reload();
    });
}

// =============================================
// PERSONAL ICAL SUBSCRIBE MODAL
// =============================================
function setupIcalModal() {
    const btn = document.getElementById('cal-subscribe-btn');
    const modal = document.getElementById('ical-modal');
    if (!btn || !modal) return;

    const closeBtn = document.getElementById('ical-modal-close');
    const backdrop = document.getElementById('ical-modal-backdrop');
    const linkInput = document.getElementById('ical-link-input');
    const copyBtn = document.getElementById('ical-copy-btn');
    const gcalLink = document.getElementById('ical-gcal-link');

    function buildCalUrl() {
        // Build sorted slug list from current visible series
        const visible = allSeries.filter(isSeriesVisible).sort();
        const allVisible = visible.length === allSeries.length;
        const base = 'webcal://dord.racing/api/ical';
        return allVisible ? base : base + '?series=' + visible.join(',');
    }

    function openModal() {
        const url = buildCalUrl();
        if (linkInput) linkInput.value = url;
        if (gcalLink) gcalLink.href = 'https://calendar.google.com/calendar/render?cid=' + encodeURIComponent(url);
        modal.hidden = false;
        requestAnimationFrame(() => { if (closeBtn) closeBtn.focus(); });
    }

    function closeModal() {
        modal.hidden = true;
        btn.focus();
        if (copyBtn) { copyBtn.textContent = 'Copy'; copyBtn.removeAttribute('aria-label'); }
    }

    btn.addEventListener('click', openModal);

    if (closeBtn) closeBtn.addEventListener('click', closeModal);

    if (backdrop) backdrop.addEventListener('click', closeModal);

    modal.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') { e.preventDefault(); closeModal(); }
        // Trap focus within modal
        if (e.key === 'Tab') {
            const focusable = Array.from(modal.querySelectorAll('a[href], button:not([disabled]), input'));
            const first = focusable[0];
            const last = focusable[focusable.length - 1];
            if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
            else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        }
    });

    if (copyBtn && linkInput) {
        copyBtn.addEventListener('click', () => {
            navigator.clipboard.writeText(linkInput.value).then(() => {
                copyBtn.textContent = 'Copied!';
                setTimeout(() => { copyBtn.textContent = 'Copy'; }, 2000);
            }).catch(() => {
                linkInput.select();
                document.execCommand('copy');
                copyBtn.textContent = 'Copied!';
                setTimeout(() => { copyBtn.textContent = 'Copy'; }, 2000);
            });
        });
    }
}

// =============================================
// NEXT-SEASON PREVIEW TOGGLE
// =============================================
// Months of a later season than the one the site presents as current stay
// collapsed behind a button (none while the next season has no months). The
// `preview-next-*` class names and id are kept: global.css styles them.
function setupPreviewToggle() {
    const calContainer = document.getElementById('calendar-container');
    if (!calContainer) return;

    const previewEls = Array.from(calContainer.querySelectorAll('[data-year]'))
        .filter(el => isPreviewYear(Number(el.dataset.year), seasonYear()));
    if (!previewEls.length) return;
    const year = previewEls[0].dataset.year;

    // Use style.display instead of the `hidden` attribute — CSS `display: grid`
    // on .cal-grid can override the UA `[hidden] { display: none }` rule.
    previewEls.forEach(el => { el.style.display = 'none'; });

    // Build toggle wrapper and insert it immediately before the first preview element
    // (guarantees it lands between December and January regardless of grid layout).
    const showLabel = `Preview ${year} season →`;
    const hideLabel = `Hide ${year} preview ←`;
    const wrapper = document.createElement('div');
    wrapper.className = 'preview-next-wrap';
    wrapper.innerHTML = `
      <button class="preview-next-btn" aria-expanded="false" aria-controls="preview-next-content">
        ${showLabel}
      </button>
      <div class="preview-next-note">Some ${year} calendars may be incomplete</div>
    `;
    previewEls[0].before(wrapper);

    // Year separator sits between the button and the first preview month header
    const separator = document.createElement('div');
    separator.className = 'year-separator';
    separator.id = 'preview-next-content';
    separator.textContent = `— ${year} —`;
    separator.style.display = 'none';
    wrapper.after(separator);

    const btn = wrapper.querySelector('.preview-next-btn');
    btn.addEventListener('click', () => {
        const isOpen = btn.getAttribute('aria-expanded') === 'true';
        const next = !isOpen;
        btn.setAttribute('aria-expanded', String(next));
        const display = next ? '' : 'none';
        separator.style.display = display;
        previewEls.forEach(el => { el.style.display = display; });
        btn.textContent = next ? hideLabel : showLabel;
    });
}

// =============================================
// COUNTDOWN TICK (This Weekend cards)
// =============================================
let timerInterval = setInterval(updateThisWeekendCountdowns, 1000);
document.addEventListener('visibilitychange', () => {
    if (document.hidden) clearInterval(timerInterval);
    else { updateThisWeekendCountdowns(); timerInterval = setInterval(updateThisWeekendCountdowns, 1000); }
});

// =============================================
// TIMEZONE CONVERSION ON PRE-RENDERED HTML
// =============================================
function convertPreRenderedTimes(root) {
    if (!NEEDS_TZ_CONVERSION) return;
    // Find all meta-time spans and convert their hl times
    root.querySelectorAll('.card').forEach(card => {
        const headEl = card.querySelector('.c-head');
        if (!headEl) return;
        const weekLabel = headEl.textContent;
        const year = yearOf(card);
        card.querySelectorAll('.meta-time').forEach(metaTime => {
            // The row's own date pins a time that has no weekday in front of it.
            const iso = metaTime.closest('.ev-row')?.dataset.ts;
            metaTime.innerHTML = convertTimeStr(metaTime.innerHTML, weekLabel, year, iso);
        });
    });
}

// =============================================
// CALENDAR EVENT ROWS — expand/collapse, live state
// =============================================
// One row per week card is "focused" (expanded) at a time. On load the next
// upcoming race is focused so the current week opens on something useful.
const LIVE_WINDOW_MS = 3 * 3600e3;

function setRowOpen(row, open) {
    const btn = row.querySelector('.ev-toggle');
    const panel = row.querySelector('.ev-panel');
    if (!btn || !panel) return;
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    btn.setAttribute('aria-label', btn.getAttribute('aria-label').replace(/— (show|hide) details$/, open ? '— hide details' : '— show details'));
    // 'until-found' keeps collapsed text reachable by find-in-page (and the
    // beforematch listener below opens the row when it matches). Browsers
    // without support read it as a plain `hidden` (both here and in the
    // server-rendered markup); calendar.css only lays the panel out while it is
    // NOT hidden, so those browsers still get the UA display:none.
    panel.hidden = open ? false : 'until-found';
    row.classList.toggle('is-open', open);
}

// Find-in-page matched text inside a collapsed panel: open its row so the
// toggle button's aria-expanded / label / chevron stay in sync with what's shown.
document.addEventListener('beforematch', e => {
    const row = e.target.closest?.('.ev-row');
    if (row) focusRow(row);
});

function focusRow(row) {
    const card = row.closest('.card');
    card?.querySelectorAll('.ev-row.is-open').forEach(r => { if (r !== row) setRowOpen(r, false); });
    setRowOpen(row, true);
}

// Ids and accessible names the toggle needs, added here so ~550 rows don't
// carry them in the HTML.
let panelCount = 0;
function wireEventRows(rows) {
    for (const row of rows) {
        const btn = row.querySelector('.ev-toggle');
        const panel = row.querySelector('.ev-panel');
        if (btn && panel) {
            panel.id = `evp-${++panelCount}`;
            btn.setAttribute('aria-controls', panel.id);
            const text = sel => row.querySelector(sel)?.textContent.trim() ?? '';
            btn.setAttribute('aria-label', `${text('.ev-head .tag')} ${text('.title')} — show details`);
        }
        btn?.addEventListener('click', () => {
            if (row.classList.contains('is-open')) setRowOpen(row, false);
            else focusRow(row);
        });
        // The whole header is a click target; keyboard users get the button.
        row.querySelector('.ev-head')?.addEventListener('click', e => {
            if (e.target.closest('a, button')) return;
            btn?.click();
        });
    }
}

function initEventRows() {
    const rows = document.querySelectorAll('.cal-v2 .ev-row');
    wireEventRows(rows);

    // Live flag + focus the next race that hasn't finished yet.
    const now = Date.now();
    let next = null, nextTs = Infinity;
    for (const row of rows) {
        const ts = Date.parse(row.dataset.ts);
        if (Number.isNaN(ts) || inPreview(row)) continue;
        // No LIVE flag for a TBC race: its clock time is a placeholder.
        if (!row.classList.contains('is-finished') && !row.dataset.tbc && now >= ts && now <= ts + LIVE_WINDOW_MS) {
            row.classList.add('is-live');
            const flag = row.querySelector('.live-flag');
            if (flag) flag.hidden = false;
        }
        if (ts + LIVE_WINDOW_MS >= now && ts < nextTs && row.style.display !== 'none') { next = row; nextTs = ts; }
    }
    if (next) focusRow(next);
}

// =============================================
// INIT
// =============================================
function setSeriesData(data) {
    seriesData = data;
    // Pre-cache timestamps
    for (const list of Object.values(seriesData)) {
        for (const race of list) {
            race._ts = new Date(race.date).getTime();
        }
    }
}

(function init() {
    // Race dates for the "This Weekend" countdowns — calendar HTML is pre-rendered.
    // index.astro embeds them as #series-data so the strip renders in the same
    // task as the rest of init, before first paint: a network fetch here
    // inserted the strip (and its height) above the calendar after the page
    // had painted. The fetch below is only a fallback if the block is missing.
    //
    // Whichever path supplies the data, nothing else waits on it: everything
    // below is DOM-only and must run before the reader sees the page settle.
    // Awaiting a fetch first left every past month on screen until the response
    // landed, then collapsed them into the accordion (CLS ≈ 1).
    // A failed load must not kill the rest of init: filters, toggles and
    // row clicks work fine without countdown data.
    const base = document.querySelector('meta[name="astro-base"]')?.getAttribute('content') || '';
    try {
        setSeriesData(JSON.parse(document.getElementById('series-data').textContent));
        seriesLoaded = true; // applyFilters() below renders "This Weekend" straight away
    } catch (e) {
        // Fallback: fetch the data and fill in "This Weekend" once it lands.
        // Chained here (not at the end of init) so it still happens even if a
        // later init step throws; init is synchronous, so this always runs
        // after the DOM work above has finished.
        fetch(`${base}/data/series.json`)
            .then(res => res.json())
            .then(setSeriesData)
            .catch(err => {
                console.error('Failed to load series data — countdowns disabled', err);
                seriesData = {};
            })
            .then(() => {
                seriesLoaded = true;
                renderThisWeekend();
            });
    }

    // Convert times for non-Paris timezones
    convertPreRenderedTimes(document);

    // Initialize interactive features
    initFilters();
    applyFilters(); // also renders the This Weekend section
    dimPastEvents();
    setupPreviewToggle();
    initEventRows();
    setupPastMonths();
    setupIcalModal();

    // Update timezone notice
    const tzNotice = document.querySelector('.meta');
    if (tzNotice) {
        const friendlyTz = USER_TIMEZONE.replace(/_/g, ' ').toUpperCase();
        if (TZ_IS_OVERRIDE) {
            tzNotice.textContent = `TIMES SHOWN IN: ${friendlyTz} (MANUAL)`;
        } else if (NEEDS_TZ_CONVERSION) {
            tzNotice.textContent = `TIMES CONVERTED TO YOUR TIMEZONE: ${friendlyTz}`;
        } else {
            tzNotice.textContent = `SYSTEM TIMEZONE: PARIS (CET/CEST)`;
        }
    }

    setupTzPicker();

    // Hash permalink: if a valid week hash is present, reveal & scroll to it.
    // Without one the page stays at the top, so the header banner (The Next
    // Big Thing) is the first thing a visitor sees: no auto-scroll to the
    // current week.
    revealHashTarget();

    // React to hash changes (back/forward, clicking week anchors)
    window.addEventListener('hashchange', revealHashTarget);
})();
