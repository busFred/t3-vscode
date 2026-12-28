import { createContext, useContext } from "react";
import { formatDate, timeFormatOptions, type DateFormat, type TimeFormat } from "../shared/timeFormat";
export const TimeFormatContext = createContext<TimeFormat>("automatic");
export function useTimeFormat() { return timeFormatOptions(useContext(TimeFormatContext)); }

export const DateFormatContext = createContext<DateFormat>("yyyy-MM-dd");
const formats = new Map<string, Intl.DateTimeFormat>();
/** `toLocaleTimeString` makes a new formatter each time, which shows while messages scroll by. The offset is in the key for a computer that travels. */
function timeText(value: Date, options: Intl.DateTimeFormatOptions): string {
  const key = `${value.getTimezoneOffset()} ${JSON.stringify(options)}`;
  let format = formats.get(key);
  if (!format) formats.set(key, format = new Intl.DateTimeFormat(undefined, options));
  return format.format(value);
}
export function useDateTimeFormat() {
  const format = useContext(DateFormatContext), options = useTimeFormat();
  const date = (value: Date) => formatDate(value, format);
  const minutes = (value: Date) => timeText(value, { hour: "numeric", minute: "2-digit", ...options });
  return { date, timeOfDay: minutes, shortDateTime: (value: Date) => `${date(value)} ${minutes(value)}`, is24Hour: options.hourCycle === "h23", dateTime: (value: Date, withZone = false) => `${date(value)} · ${timeText(value, { hour: "numeric", minute: "2-digit", second: "2-digit", ...(withZone ? { timeZoneName: "short" as const } : {}), ...options })}` };
}
