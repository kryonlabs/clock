import { twoDigits } from "./stopwatch";

const weekdays = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday"
];
const months = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December"
];

export function clockFace(
  time: {
    year: number;
    month: number;
    day: number;
    hour: number;
    minute: number;
    second: number;
  },
  weekday: number
) {
  const display =
    twoDigits(time.hour) + ":" + twoDigits(time.minute) + ":" + twoDigits(time.second);
  const date =
    weekdays[weekday].slice(0, 3) +
    ", " +
    String(time.day) +
    " " +
    months[time.month - 1].slice(0, 3);
  return {
    display,
    date,
    weekday,
    seconds: time.hour * 3600 + time.minute * 60 + time.second
  };
}
