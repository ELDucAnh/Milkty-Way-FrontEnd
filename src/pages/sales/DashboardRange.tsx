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

const periods = {
  today: "Hôm nay",
  week: "7 ngày gần nhất",
  month: "Tháng hiện tại",
  pickDay: "Chọn ngày",
  pickWeek: "Chọn tuần",
  pickMonth: "Chọn tháng",
  pickYear: "Chọn năm",
};

export type DashboardPeriod = keyof typeof periods;

function monday(iso: string) {
  const day = new Date(iso + "T00:00:00Z").getUTCDay();
  return relativeDateISO(-((day + 6) % 7), iso);
}

// The ISO week-year is the year of the Thursday in that week.
function weekValue(iso: string) {
  const first = monday(iso);
  const year = relativeDateISO(3, first).slice(0, 4);
  const offset = Date.parse(first) - Date.parse(monday(year + "-01-04"));
  return year + "-W" + String(1 + offset / 604800000).padStart(2, "0");
}

export function reportRange(period: DashboardPeriod, date: string, today: string) {
  switch (period) {
    case "today": return { from: today, to: today };
    case "week": return { from: relativeDateISO(-6, today), to: today };
    case "month": return { from: today.slice(0, 7) + "-01", to: today };
    case "pickDay": return { from: date, to: date };
    case "pickWeek": {
      const from = monday(date);
      return { from, to: relativeDateISO(6, from) };
    }
    case "pickMonth": {
      const from = date.slice(0, 7) + "-01";
      const next = relativeDateISO(31, from).slice(0, 7) + "-01";
      return { from, to: relativeDateISO(-1, next) };
    }
    case "pickYear": return { from: date.slice(0, 4) + "-01-01", to: date.slice(0, 4) + "-12-31" };
  }
}

const defaultUnit: Record<DashboardPeriod, TimeUnit> = {
  today: "hour", week: "day", month: "month", pickDay: "hour", pickWeek: "day", pickMonth: "day", pickYear: "month",
};

interface Props {
  period: DashboardPeriod;
  date: string;
  today: string;
  onPeriod: (period: DashboardPeriod, unit: TimeUnit) => void;
  onDate: (date: string) => void;
}

export default function DashboardRange({ period, date, today, onPeriod, onDate }: Props) {
  const inputClass = "h-8 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 text-xs font-medium text-[var(--text)]";
  return (
    <>
      <select
        aria-label="Khoảng dữ liệu"
        className={inputClass}
        value={period}
        onChange={e => {
          const next = e.target.value as DashboardPeriod;
          onPeriod(next, defaultUnit[next]);
        }}
      >
        {Object.entries(periods).map(([key, label]) => (
          <option key={key} value={key}>{key === "today" ? label + " (" + today + ")" : label}</option>
        ))}
      </select>
      {period === "pickDay" && (
        <input type="date" aria-label="Chọn ngày" className={inputClass} value={date}
          onChange={e => { if (e.target.value) onDate(e.target.value); }} />
      )}
      {period === "pickWeek" && (
        <input type="week" aria-label="Chọn tuần" className={inputClass} value={weekValue(date)}
          onChange={e => {
            const [year, week] = e.target.value.split("-W");
            if (week) onDate(relativeDateISO((Number(week) - 1) * 7, monday(year + "-01-04")));
          }} />
      )}
      {period === "pickMonth" && (
        <input type="month" aria-label="Chọn tháng" className={inputClass} value={date.slice(0, 7)}
          onChange={e => { if (e.target.value) onDate(e.target.value + "-01"); }} />
      )}
      {period === "pickYear" && (
        <input type="number" aria-label="Chọn năm" min={1000} max={9999}
          className={inputClass + " w-20"} defaultValue={date.slice(0, 4)}
          onChange={e => { if (/^[1-9]\d{3}$/.test(e.target.value)) onDate(e.target.value + "-01-01"); }}
          onBlur={e => { e.target.value = date.slice(0, 4); }} />
      )}
    </>
  );
}
