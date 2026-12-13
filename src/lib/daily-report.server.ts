import type { DailyReport } from './daily-report';


export async function buildDailyReport(db: any): Promise<DailyReport> {
  const r = await db.rpc('build_daily_report_snapshot', { _end: new Date().toISOString() });
  if (r.error || !r.data) throw new Error('Rapport quotidien indisponible.');
  return r.data as DailyReport;
}

export async function sendDailyReport(db: any) {
  const { reportText } = await import('./daily-report');
  const { fireWebhooks } = await import('./webhooks.server');
  const report = await buildDailyReport(db);
  const text = reportText(report);
  await fireWebhooks('daily_report', { ...report, text });
  const { sendTelegram } = await import('./telegram.server');
  await sendTelegram(`Email Direct · Rapport quotidien\n${text}`);
  return report;
}

export async function generateScheduledReport(db: any, now = new Date()) {
  const { parisReportClock } = await import('./daily-report');
  const clock = parisReportClock(now);
  if (!clock.due) return { skipped: true, reason: 'outside_paris_8h' };
  const generated = await db.rpc('generate_daily_report', { _date: clock.date });
  if (generated.error) throw new Error('Impossible de conserver le rapport quotidien.');
  const row = generated.data?.[0];
  if (!row) return { skipped: true, reason: 'already_generated' };
  const { fireWebhooks } = await import('./webhooks.server');
  const { reportText } = await import('./daily-report');
  const report = row.report as DailyReport;
  const text = reportText(report);
  const hooked = await fireWebhooks('daily_report', { ...report, text });
  const { sendTelegram } = await import('./telegram.server');
  const telegram = await sendTelegram(`Email Direct · Rapport quotidien 8 h\n${text}`);
  const requested = hooked || telegram.ok;
  const saved = await db.from('daily_reports').update({ notification_state: requested ? 'requested' : 'no_endpoint' }).eq('report_date', clock.date);
  if (saved.error) throw new Error('Rapport conserve, statut de notification indisponible.');
  return { generated: true, notificationRequested: requested };
}
