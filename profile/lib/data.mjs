/**
 * Shared helpers for shaping GitHub data and deterministic sample data.
 */

export function pad2(value) {
  return String(value).padStart(2, '0');
}

export function toISODate(date) {
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
}

export function parseISODate(value) {
  return new Date(`${value}T00:00:00Z`);
}

export function addDays(date, amount) {
  const next = new Date(date.getTime());
  next.setUTCDate(next.getUTCDate() + amount);
  return next;
}

export function formatNumber(value) {
  return new Intl.NumberFormat('en-US').format(Math.max(0, Math.round(Number(value) || 0)));
}

export function formatCompact(value) {
  const n = Number(value) || 0;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1).replace(/\.0$/, '')}M`;
  if (n >= 10_000) return `${(n / 1_000).toFixed(0)}k`;
  return formatNumber(n);
}

export function formatShortDate(iso, { year = true } = {}) {
  if (!iso) return '';
  const date = parseISODate(iso);
  const month = date.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' });
  const day = date.getUTCDate();
  return year ? `${month} ${day}, ${date.getUTCFullYear()}` : `${month} ${day}`;
}

export function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)} MB`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)} kB`;
  return `${n} B`;
}

export function flattenCalendar(calendar) {
  const days = [];
  for (const week of calendar?.weeks ?? []) {
    for (const day of week.days ?? []) {
      if (day && day.date) {
        days.push({
          date: day.date,
          count: Math.max(0, Number(day.count) || 0),
          weekday: Number.isInteger(day.weekday) ? day.weekday : new Date(`${day.date}T00:00:00Z`).getUTCDay(),
        });
      }
    }
  }
  days.sort((a, b) => a.date.localeCompare(b.date));
  return days;
}

/**
 * A streak is a run of consecutive days with at least one contribution.
 * The current streak may end today, or yesterday while today is still in progress.
 */
export function computeStreak(calendar) {
  const days = flattenCalendar(calendar);
  const total = days.reduce((sum, day) => sum + day.count, 0);

  let longest = { length: 0, start: null, end: null };
  let runStart = null;
  let runLength = 0;
  for (let i = 0; i < days.length; i += 1) {
    const day = days[i];
    if (day.count > 0) {
      if (runLength === 0) runStart = day.date;
      runLength += 1;
      if (runLength > longest.length) {
        longest = { length: runLength, start: runStart, end: day.date };
      }
    } else {
      runLength = 0;
      runStart = null;
    }
  }

  let current = { length: 0, start: null, end: null };
  if (days.length > 0) {
    let index = days.length - 1;
    // Today may not be over yet; a blank today does not break a live streak.
    if (index >= 0 && days[index].count === 0) index -= 1;
    const endIndex = index;
    let length = 0;
    while (index >= 0 && days[index].count > 0) {
      length += 1;
      index -= 1;
    }
    if (length > 0) {
      current = {
        length,
        start: days[index + 1].date,
        end: days[endIndex].date,
      };
    }
  }

  return { totalContributions: total, current, longest };
}

export function buildStreakDays(calendar) {
  const days = flattenCalendar(calendar);
  const { longest } = computeStreak(calendar);
  const set = new Set();
  if (longest.start && longest.end) {
    for (const day of days) {
      if (day.date >= longest.start && day.date <= longest.end) set.add(day.date);
    }
  }
  return { days, longestDates: set };
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Explicitly labelled sample data, used only when profile/data/github.json is missing.
 * Numbers are deterministic demo values, not claims about the real profile.
 */
export function makeSampleData(today = new Date()) {
  const random = mulberry32(hashString('CommanderTho-sample-v1'));
  const end = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
  const start = addDays(end, -52 * 7 - end.getUTCDay());
  const weeks = [];
  let week = null;

  // Plant a clear longest streak and a shorter current streak so every card has something to show.
  const currentStart = addDays(end, -5);
  const longestStart = addDays(end, -66);
  const longestEnd = addDays(longestStart, 33);

  for (let date = new Date(start.getTime()); date <= end; date = addDays(date, 1)) {
    if (!week || date.getUTCDay() === 0) {
      week = { days: [] };
      weeks.push(week);
    }
    const iso = toISODate(date);
    const inCurrent = iso >= toISODate(currentStart);
    const inLongest = iso >= toISODate(longestStart) && iso <= toISODate(longestEnd);
    let count = 0;
    if (inCurrent || inLongest) {
      count = 1 + Math.floor(random() * 6);
    } else if (random() < 0.46) {
      const roll = random();
      count = roll < 0.55 ? 1 + Math.floor(random() * 2) : roll < 0.9 ? 3 + Math.floor(random() * 3) : 6 + Math.floor(random() * 7);
    }
    week.days.push({ date: iso, count, weekday: date.getUTCDay() });
  }

  const calendar = {
    totalContributions: weeks.reduce((sum, w) => sum + w.days.reduce((s, d) => s + d.count, 0), 0),
    weeks,
  };
  const streak = computeStreak(calendar);

  return {
    fetchedAt: null,
    source: 'sample',
    login: 'CommanderTho',
    stats: {
      commits: 318,
      pullRequests: 14,
      issues: 9,
      stars: 12,
      repos: 1,
      followers: 7,
    },
    languages: [
      { name: 'C++', bytes: 184320 },
      { name: 'Python', bytes: 92160 },
      { name: 'Kotlin', bytes: 55296 },
      { name: 'C', bytes: 30720 },
    ],
    calendar,
    streak,
  };
}

export function normalizeFetchedData(raw, loginFallback = 'CommanderTho') {
  if (!raw || typeof raw !== 'object') throw new Error('GitHub data is not an object');
  const calendar = raw.calendar;
  if (!calendar || !Array.isArray(calendar.weeks) || calendar.weeks.length === 0) {
    throw new Error('GitHub data has no contribution calendar');
  }
  const stats = raw.stats ?? {};
  const numeric = (value) => (Number.isFinite(Number(value)) ? Math.max(0, Math.round(Number(value))) : 0);
  const languages = Array.isArray(raw.languages)
    ? raw.languages
        .filter((lang) => lang && lang.name && Number(lang.bytes) > 0)
        .map((lang) => ({ name: String(lang.name), bytes: Math.round(Number(lang.bytes)) }))
        .sort((a, b) => b.bytes - a.bytes)
    : [];
  const normalizedCalendar = {
    totalContributions: numeric(calendar.totalContributions),
    weeks: calendar.weeks.map((week) => ({
      days: (week.days ?? []).map((day) => ({
        date: String(day.date),
        count: numeric(day.count),
        weekday: Number.isInteger(day.weekday) ? day.weekday : new Date(`${day.date}T00:00:00Z`).getUTCDay(),
      })),
    })),
  };
  return {
    fetchedAt: raw.fetchedAt ?? null,
    source: raw.source ?? 'github-graphql',
    login: raw.login ?? loginFallback,
    stats: {
      commits: numeric(stats.commits),
      pullRequests: numeric(stats.pullRequests),
      issues: numeric(stats.issues),
      stars: numeric(stats.stars),
      repos: numeric(stats.repos),
      followers: numeric(stats.followers),
    },
    languages,
    calendar: normalizedCalendar,
    streak: computeStreak(normalizedCalendar),
  };
}
