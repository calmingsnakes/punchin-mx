const test = require('node:test');
const assert = require('node:assert/strict');
const { weeklyOrdinaryLimit, weeklyExtraLimit, dayCapHours, summarizeWeek, authorityRows, dashboardMetrics } = require('../compliance.js');

test('gradual weekly limits follow the May 2026 decree', () => {
  assert.deepEqual([2026, 2027, 2028, 2029, 2030, 2031].map(weeklyOrdinaryLimit), [48, 46, 44, 42, 40, 40]);
  assert.deepEqual([2026, 2027, 2028, 2029, 2030, 2031].map(weeklyExtraLimit), [9, 9, 10, 11, 12, 12]);
});

test('daily limits vary by agreed shift type', () => {
  assert.equal(dayCapHours('diurna'), 8);
  assert.equal(dayCapHours('nocturna'), 7);
  assert.equal(dayCapHours('mixta'), 7.5);
  assert.throws(() => dayCapHours('unknown'));
});

test('weekly report pairs events, flags unpaired events and counts exact Monday-Sunday', () => {
  const events = [
    { id:'a', empId:'e1', dir:'ENTRADA', ts:'2027-01-04T15:00:00.000Z' },
    { id:'b', empId:'e1', dir:'SALIDA', ts:'2027-01-05T00:00:00.000Z' },
    { id:'c', empId:'e1', dir:'ENTRADA', ts:'2027-01-05T15:00:00.000Z' }
  ];
  const s = summarizeWeek(events, 'e1', '2027-01-04', 'diurna');
  assert.equal(s.hours, 9);
  assert.equal(s.openEvents, 1);
  assert.equal(s.ordinaryLimit, 46);
  assert.equal(s.dailyAlerts.length, 1);
  assert.equal(s.dailyAlerts[0].date, '2027-01-04');
});

test('overnight shift crossing local midnight is counted once in the week', () => {
  const events = [
    { id:'n1', empId:'e1', dir:'ENTRADA', ts:'2027-01-05T05:00:00.000Z' },
    { id:'n2', empId:'e1', dir:'SALIDA', ts:'2027-01-05T07:00:00.000Z' }
  ];
  const s = summarizeWeek(events, 'e1', '2027-01-04', 'nocturna');
  assert.equal(s.hours, 2);
  assert.equal(s.openEvents, 0);
});

test('dashboard counts distinct workers, actual geolocation and exceptions without inventing productivity', () => {
  const employees = [{id:'e1',name:'Ana'}, {id:'e2',name:'Diego'}];
  const events = [
    {id:'1',empId:'e1',dir:'ENTRADA',ts:'2026-12-02T15:00:00.000Z',inside:true,lat:19.4,lng:-99.1,photo:'data:image/jpeg;base64,a'},
    {id:'2',empId:'e1',dir:'SALIDA',ts:'2026-12-02T23:00:00.000Z',inside:false,lat:19.5,lng:-99.1,photo:null},
    {id:'3',empId:'e2',dir:'ENTRADA',ts:'2026-12-02T16:00:00.000Z',inside:true,demo:true,photo:null},
    {id:'4',empId:'e2',dir:'SALIDA',ts:'2026-12-01T23:00:00.000Z',inside:true,lat:19.4,photo:'x'}
  ];
  const d = dashboardMetrics(events,employees,'2026-12-02');
  assert.equal(d.peopleToday,2);
  assert.equal(d.eventsToday,3);
  assert.equal(d.exceptionsToday,2);
  assert.equal(d.onsitePct,50);
  assert.equal(d.actualLocationCount,2);
  assert.equal(d.weekHours,8);
  assert.equal(d.reviewCount,2);
  assert.equal(d.last7.length,7);
  assert.deepEqual(d.last7.slice(-2).map(x=>x.count),[1,3]);
});

test('dashboard empty state does not claim a zero-percent geofence rate', () => {
  const d = dashboardMetrics([],[], '2027-01-01');
  assert.equal(d.onsitePct,null);
  assert.equal(d.weekHours,0);
  assert.equal(d.reviewCount,0);
});

test('inspection export preserves individual start/end and does not claim authority from demo', () => {
  const rows = authorityRows([{ id:'p1', empId:'e1', dir:'ENTRADA', ts:'2026-12-02T15:00:00.000Z', photo:null, demo:true }], [{id:'e1',name:'Ana'}]);
  assert.equal(rows[0].event_id, 'p1');
  assert.equal(rows[0].employee_id, 'e1');
  assert.equal(rows[0].event_type, 'START');
  assert.equal(rows[0].timestamp_utc, '2026-12-02T15:00:00.000Z');
  assert.equal(rows[0].evidence_status, 'DEMO_UNVERIFIED');
});
