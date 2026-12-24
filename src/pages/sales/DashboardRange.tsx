import { useEffect, useState } from "react";
import type { TimeUnit } from "../../data/sales/charts";
import { relativeDateISO } from "../shared/business-demo";

// The reports API takes Vietnam business dates and already groups hours in UTC+7.
const vietnamCalendar = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Ho_Chi_Minh",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function vietnamDate(now = Date.now()) {
  const parts = Object.fromEntries(vietnamCalendar.formatToParts(now).map(p => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function useVietnamToday() {
  const [today, setToday] = useState(() => vietnamDate());

  useEffect(() => {
    let timer: number;
    function refresh() {
      window.clearTimeout(timer);
      const now = Date.now();
      const date = vietnamDate(now);
      setToday(date);
      const midnight = Date.parse(relativeDateISO(1, date) + "T00:00:00+07:00");
      timer = window.setTimeout(refresh, midnight - now);
    }

    refresh();
    // Background tabs can miss the midnight timer when the device sleeps.
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("pageshow", refresh);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("pageshow", refresh);
    };
  }, []);

  return today;
}

export type ChartPeriod = "day" | "week" | "month" | "year";

export const CHART_PERIOD_UNIT: Record<ChartPeriod, TimeUnit> = {
  day: "hour",
  week: "day",
  month: "day",
  year: "month",
};

export function mondayOfWeek(iso: string) {
  const day = new Date(iso + "T00:00:00Z").getUTCDay();
  return relativeDateISO(-((day + 6) % 7), iso);
}

// The ISO week-year is the year of the Thursday in that week.
export function isoWeekValue(iso: string) {
  const first = mondayOfWeek(iso);
  const year = relativeDateISO(3, first).slice(0, 4);
  const offset = Date.parse(first) - Date.parse(mondayOfWeek(year + "-01-04"));
  return year + "-W" + String(1 + Math.round(offset / 604800000)).padStart(2, "0");
}

export function dateFromIsoWeek(weekStr: string) {
  const [year, week] = weekStr.split("-W");
  if (!year || !week) return null;
  return relativeDateISO((Number(week) - 1) * 7, mondayOfWeek(year + "-01-04"));
}

export function chartPeriodRange(period: ChartPeriod, date: string, today: string) {
  switch (period) {
    case "day":
      return { from: date, to: date };
    case "week": {
      const from = mondayOfWeek(date);
      return { from, to: relativeDateISO(6, from) };
    }
    case "month": {
      const month = date.slice(0, 7);
      const from = month + "-01";
      const next = relativeDateISO(31, from).slice(0, 7) + "-01";
      const endOfMonth = relativeDateISO(-1, next);
      return { from, to: month === today.slice(0, 7) ? today : endOfMonth };
    }
    case "year": {
      const year = date.slice(0, 4);
      const endOfYear = year + "-12-31";
      return { from: year + "-01-01", to: year === today.slice(0, 4) ? today : endOfYear };
    }
  }
}
