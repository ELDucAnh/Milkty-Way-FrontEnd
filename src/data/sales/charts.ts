export type TimeUnit = "hour" | "day" | "week" | "month" | "quarter";

export const TIME_UNIT_META: Record<
  TimeUnit,
  { label: string; axisX: string; revenueAxisY: string; customerAxisY: string; cupAxisY: string }
> = {
  hour: {
    label: "Giờ",
    axisX: "Khung giờ trong ngày",
    revenueAxisY: "Triệu đồng / Giờ",
    customerAxisY: "Lượt khách / Giờ",
    cupAxisY: "Số ly / Giờ",
  },
  day: {
    label: "Ngày",
    axisX: "Ngày trong tuần",
    revenueAxisY: "Triệu đồng / Ngày",
    customerAxisY: "Lượt khách / Ngày",
    cupAxisY: "Số ly / Ngày",
  },
  week: {
    label: "Tuần",
    axisX: "Tuần trong tháng",
    revenueAxisY: "Triệu đồng / Tuần",
    customerAxisY: "Lượt khách / Tuần",
    cupAxisY: "Số ly / Tuần",
  },
  month: {
    label: "Tháng",
    axisX: "Tháng trong năm",
    revenueAxisY: "Triệu đồng / Tháng",
    customerAxisY: "Lượt khách / Tháng",
    cupAxisY: "Số ly / Tháng",
  },
  quarter: {
    label: "Quý",
    axisX: "Quý trong năm",
    revenueAxisY: "Triệu đồng / Quý",
    customerAxisY: "Lượt khách / Quý",
    cupAxisY: "Số ly / Quý",
  },
};
