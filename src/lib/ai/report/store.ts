import { desc, eq } from 'drizzle-orm';

import type { ChatSource } from '@/lib/ai/chat/contract';
import { db } from '@/lib/db/client';
import { dailyReports } from '@/lib/db/schema';

import { paragraphsOf } from './draft';

import type { ReportText } from './draft';

/**
 * Database side of the daily report. Kept apart from the writer so the page can
 * read a report without loading LangChain.
 */

export type DailyReport = ReportText & {
  /** UTC day, as `YYYY-MM-DD`. */
  day: string;
  dataAsOf: Date;
  model: string;
  /** The news stories the text is based on. */
  sources: ChatSource[];
};

export async function hasReport(day: string): Promise<boolean> {
  const rows = await db
    .select({ day: dailyReports.day })
    .from(dailyReports)
    .where(eq(dailyReports.day, day));
  return rows.length > 0;
}

/** The first report saved for a day wins. */
export async function saveReport({
  paragraphs,
  ...report
}: DailyReport): Promise<void> {
  await db
    .insert(dailyReports)
    .values({ ...report, body: paragraphs.join('\n\n') })
    .onConflictDoNothing();
}

export async function getLatestReport(): Promise<DailyReport | null> {
  const [row] = await db
    .select()
    .from(dailyReports)
    .orderBy(desc(dailyReports.day))
    .limit(1);
  return row === undefined
    ? null
    : {
        day: row.day,
        headline: row.headline,
        paragraphs: paragraphsOf(row.body),
        dataAsOf: row.dataAsOf,
        model: row.model,
        sources: row.sources,
      };
}
