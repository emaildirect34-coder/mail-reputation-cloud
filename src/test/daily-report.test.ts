import { describe, it, expect } from 'vitest';
import { reportAlerts, parisReportClock } from '../lib/daily-report';
const base = { date: 'x', isps: [], revenueCents: {}, quarantined: [], offlineServers: [], unsubscribes: 0 };
describe('daily report alerts', () => {
  it('alerts above 0.08 % complaints', () => expect(reportAlerts({ ...base, totals: { delivered: 1000, bounce: 0, deferred: 0, complaint: 4 } })).toHaveLength(1));
  it('alerts above 3 % bounces', () => expect(reportAlerts({ ...base, totals: { delivered: 90, bounce: 10, deferred: 0, complaint: 0 } })[0]).toMatch(/Rebonds/));
  it('stays quiet when healthy', () => expect(reportAlerts({ ...base, totals: { delivered: 1000, bounce: 10, deferred: 5, complaint: 0 } })).toEqual([]));
});

describe('Paris daily schedule', () => {
  it('runs at 8h in winter', () => expect(parisReportClock(new Date('2026-12-13T07:00:08Z')).due).toBe(true));
  it('runs at 8h in summer', () => expect(parisReportClock(new Date('2026-07-13T06:00:08Z')).due).toBe(true));
  it('skips the other UTC slot', () => expect(parisReportClock(new Date('2026-07-13T07:00:08Z')).due).toBe(false));
  it('does not round away complaints above threshold', () => expect(reportAlerts({ ...base, totals: { delivered:1000, bounce:0, complaint:1, deferred:0 } })[0]).toMatch(/0,08/));
  it('holds the exact threshold', () => expect(reportAlerts({ ...base, totals: { delivered:10000, bounce:0, complaint:8, deferred:0 } })).toEqual([]));
});

it('alerts on complaints even without a delivered event',()=>expect(reportAlerts({...base,observed:1000,totals:{delivered:0,bounce:0,complaint:1,deferred:0}})[0]).toMatch(/Plaintes/));
