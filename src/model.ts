import { resetStopwatch, twoDigits } from "./stopwatch";
import type { Stopwatch } from "./stopwatch";

export interface Entry {
  id: number;
  alarm: boolean;
  seconds: number;
  label: string;
  days: string;
  end: number;
  left: number;
}

export interface State {
  watch: Stopwatch;
  laps: number[];
  entries: Entry[];
  alarmOrder: number;
  timerOrder: number;
  military: boolean;
  lastTab: number;
  startTab: number;
  week: number;
  awake: boolean;
  gradual: boolean;
  reminder: number;
  theme: number;
  widget: number;
  cities: number[];
}

export interface Face {
  display: string;
  date: string;
  weekday: number;
  seconds: number;
  millis: number;
}

export function initial(): State {
  return {
    watch: resetStopwatch(),
    laps: [],
    entries: [],
    alarmOrder: 0,
    timerOrder: 0,
    military: false,
    lastTab: 0,
    startTab: 4,
    week: 0,
    awake: false,
    gradual: true,
    reminder: 5,
    theme: 0,
    widget: 0,
    cities: []
  };
}

export function entry(alarm: boolean): Entry {
  return {
    id: 0,
    alarm,
    seconds: alarm ? 27000 : 300,
    days: "",
    label: "",
    left: 0,
    end: 0
  };
}

export function caption(days: string): string {
  if (!days) {
    return "Once";
  }
  if (days.length === 7) {
    return "Every day";
  }
  const result: string[] = [];
  const names = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  for (let i = 0; i < 7; i++) {
    if (days.includes(String(i))) {
      result.push(names[i]);
    }
  }
  return result.join(", ");
}

export function duration(seconds: number): string {
  return (
    twoDigits(Math.floor(seconds / 3600)) +
    ":" +
    twoDigits(Math.floor(seconds / 60) % 60) +
    ":" +
    twoDigits(seconds % 60)
  );
}

export function hourText(seconds: number, military: boolean): string {
  const h = Math.floor(seconds / 3600);
  return (
    (military ? twoDigits(h) : String(h % 12 || 12)) +
    ":" +
    twoDigits(Math.floor(seconds / 60) % 60)
  );
}

export function start(item: Entry, now: number, face: Face): Entry {
  if (!item.alarm) {
    return { ...item, end: now + (item.left || item.seconds * 1000), left: 0 };
  }
  for (let i = 0; i <= 7; i++) {
    const offset = i * 86400 + item.seconds - face.seconds;
    if (
      offset > 0 &&
      (!item.days || item.days.includes(String((face.weekday + i) % 7)))
    ) {
      return { ...item, end: now - face.millis + offset * 1000 };
    }
  }
  return item;
}

export function ordered(state: State, alarm: boolean): Entry[] {
  const result: Entry[] = [];
  const order = alarm ? state.alarmOrder : state.timerOrder;
  for (const item of state.entries) {
    if (item.alarm === alarm) {
      result.push(item);
    }
  }
  if (order !== 2) {
    result.sort((a, b) =>
      order === 0
        ? a.id - b.id
        : (order === 3
            ? (a.end || Number.MAX_SAFE_INTEGER) - (b.end || Number.MAX_SAFE_INTEGER)
            : 0) ||
          a.seconds - b.seconds ||
          a.id - b.id
    );
  }
  return result;
}

export function replace(state: State, item: Entry, remove: boolean): State {
  const entries: Entry[] = [];
  let found = false;
  for (const old of state.entries) {
    if (old.id === item.id) {
      found = true;
      if (!remove) {
        entries.push(item);
      }
    } else {
      entries.push(old);
    }
  }
  if (!found && !remove) {
    entries.push(item);
  }
  return { ...state, entries };
}
