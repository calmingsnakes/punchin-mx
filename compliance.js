/* Illustrative monitoring rules from LFT reform of 1 May 2026.
   Not payroll calculation, legal opinion, or an attestation of record integrity. */
(function (root) {
  'use strict';
  const TZ = 'America/Mexico_City';
  const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
  const dateKey = (iso) => dayFmt.format(new Date(iso));
  const weeklyOrdinaryLimit = (year) => Math.max(40, 48 - 2 * Math.max(0, Number(year) - 2026));
  const weeklyExtraLimit = (year) => year < 2028 ? 9 : Math.min(12, Number(year) - 2018);
  function dayCapHours(shift) {
    const caps = { diurna: 8, nocturna: 7, mixta: 7.5 };
    if (!Object.hasOwn(caps, shift)) throw new Error('Unknown shift type');
    return caps[shift];
  }
  function summarizeWeek(punches, empId, monday, shift = 'diurna') {
    if (!/^\d{4}-\d\d-\d\d$/.test(monday) || new Date(monday + 'T00:00:00Z').getUTCDay() !== 1) throw new Error('Expected Monday YYYY-MM-DD');
    const end = new Date(Date.parse(monday + 'T00:00:00Z') + 7 * 86400000).toISOString().slice(0, 10);
    const byDay = {};
    const events = punches.filter(p => p.empId === empId && p.ts).sort((a, b) => a.ts.localeCompare(b.ts));
    let open = null, openEvents = 0;
    for (const p of events) {
      const day = dateKey(p.ts);
      const inWeek = day >= monday && day < end;
      if (p.dir === 'ENTRADA') {
        if (open && dateKey(open) >= monday && dateKey(open) < end) openEvents++;
        open = p.ts;
      } else if (p.dir === 'SALIDA') {
        if (!open) { if (inWeek) openEvents++; continue; }
        const startDay = dateKey(open);
        if (startDay >= monday && startDay < end) byDay[startDay] = (byDay[startDay] || 0) + Math.max(0, Date.parse(p.ts) - Date.parse(open));
        open = null;
      }
    }
    if (open && dateKey(open) >= monday && dateKey(open) < end) openEvents++;
    let ms = 0, extraMs = 0;
    const dailyAlerts = [];
    for (const [date, worked] of Object.entries(byDay)) {
      ms += worked;
      const hours = worked / 3600000;
      extraMs += Math.max(0, worked - dayCapHours(shift) * 3600000);
      if (hours > dayCapHours(shift) || hours > 12) dailyAlerts.push({ date, hours, cap: dayCapHours(shift), twelveHourAlert: hours > 12 });
    }
    const ordinaryLimit = weeklyOrdinaryLimit(Number(monday.slice(0, 4)));
    const extraLimit = weeklyExtraLimit(Number(monday.slice(0, 4)));
    const hours = ms / 3600000;
    return { monday, hours, ordinaryLimit, extraLimit, weeklyAlert: hours > ordinaryLimit,
      extraordinaryHoursEstimate: Math.max(extraMs / 3600000, hours - ordinaryLimit),
      extraordinaryAlert: Math.max(extraMs / 3600000, hours - ordinaryLimit) > extraLimit,
      openEvents, dailyAlerts };
  }
  function authorityRows(punches, employees) {
    const names = new Map(employees.map(e => [e.id, e.name]));
    return [...punches].sort((a, b) => String(a.ts).localeCompare(String(b.ts))).map(p => ({
      event_id: p.id, employee_id: p.empId, employee_name: names.get(p.empId) || '',
      event_type: p.dir === 'ENTRADA' ? 'START' : 'END', timestamp_utc: p.ts,
      timezone: p.tz || TZ, local_date: dateKey(p.ts),
      evidence_status: p.demo || !p.photo ? 'DEMO_UNVERIFIED' : 'DEMO_SELFIE_UNVERIFIED',
      location_status: p.demo ? 'SIMULATED' : p.lat == null ? 'UNAVAILABLE' : p.inside ? 'INSIDE' : 'OUTSIDE',
      correction_ref: p.correctionRef || '', note: p.note || ''
    }));
  }
  function dashboardMetrics(punches, employees, today) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(today) || !Number.isFinite(Date.parse(today + 'T00:00:00Z'))) throw new Error('Expected YYYY-MM-DD');
    const day = new Date(today + 'T00:00:00Z');
    const monday = new Date(day);
    monday.setUTCDate(day.getUTCDate() - (day.getUTCDay() + 6) % 7);
    const mondayKey = monday.toISOString().slice(0, 10);
    const todays = punches.filter(p => p.ts && dateKey(p.ts) === today);
    const isActualLocation = p => !p.demo && Number.isFinite(p.lat) && Number.isFinite(p.lng);
    const actual = todays.filter(isActualLocation);
    const needsReview = p => !p.photo || p.demo || !isActualLocation(p) || p.inside === false;
    const week = employees.map(e => ({ id:e.id, ...summarizeWeek(punches,e.id,mondayKey) }));
    const reviewed = new Set(todays.filter(needsReview).map(p=>p.empId));
    for (const w of week) if (w.openEvents || w.dailyAlerts.length || w.weeklyAlert || w.extraordinaryAlert) reviewed.add(w.id);
    const last7 = Array.from({length:7}, (_, i) => {
      const d = new Date(day); d.setUTCDate(day.getUTCDate() - (6-i));
      const key = d.toISOString().slice(0,10);
      return { date:key, count:punches.filter(p => p.ts && dateKey(p.ts) === key).length };
    });
    return { peopleToday:new Set(todays.map(p=>p.empId)).size, eventsToday:todays.length,
      exceptionsToday:todays.filter(needsReview).length, actualLocationCount:actual.length,
      onsitePct:actual.length ? Math.round(100*actual.filter(p=>p.inside===true).length/actual.length) : null,
      weekHours:week.reduce((sum,w)=>sum+w.hours,0), reviewCount:reviewed.size, last7 };
  }
  const api = { weeklyOrdinaryLimit, weeklyExtraLimit, dayCapHours, summarizeWeek, authorityRows, dashboardMetrics, dateKey };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PunchinRules = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
