import {describe,it,expect,vi} from 'vitest';
import {generateScheduledReport,buildDailyReport} from '@/lib/daily-report.server';
describe('daily report persistence',()=>{
  it('never calls the database outside Paris 8h',async()=>{const rpc=vi.fn();expect(await generateScheduledReport({rpc},new Date('2026-12-13T06:00:08Z'))).toEqual({skipped:true,reason:'outside_paris_8h'});expect(rpc).not.toHaveBeenCalled();});
  it('does not notify a duplicate generation',async()=>{const rpc=vi.fn().mockResolvedValue({data:[],error:null});expect(await generateScheduledReport({rpc},new Date('2026-12-13T07:00:08Z'))).toEqual({skipped:true,reason:'already_generated'});expect(rpc).toHaveBeenCalledWith('generate_daily_report',{_date:'2026-12-13'});});
  it('fails rather than formatting a false zero report',async()=>{await expect(buildDailyReport({rpc:vi.fn().mockResolvedValue({data:null,error:{code:'offline'}})})).rejects.toThrow('indisponible');});
});
