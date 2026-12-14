import { zones, indexes, rules } from "./zones";
import { twoDigits } from "./stopwatch";
import { hourText } from "./model";
import type { State, Face } from "./model";

export function zoneOffset(zone: number, now: number) {
  const rule = rules[indexes[zone]];
  let result = rule[0];
  for (let i = 1; i < rule.length && now >= rule[i] * 60000; i += 2) {
    result = rule[i + 1];
  }
  return result;
}

export function cities(now: number, query: string) {
  const items: { zone: number; name: string; minutes: number }[] = [];
  for (let i = 0; i < zones.length; i++) {
    const name = city(i);
    if (query && !name.toLowerCase().includes(query.toLowerCase())) {
      continue;
    }
    const offset = zoneOffset(i, now);
    const gmt =
      "GMT" +
      (offset < 0 ? "-" : "+") +
      twoDigits(Math.floor(Math.abs(offset) / 60)) +
      ":" +
      twoDigits(Math.abs(offset) % 60);
    items.push({ zone: i, name: gmt + "  " + name, minutes: offset });
  }
  return items.sort((a, b) => a.minutes - b.minutes || a.zone - b.zone);
}

export function city(zone: number) {
  const parts = zones[zone].split("/");
  return parts[parts.length - 1].split("_").join(" ");
}

export function zoned(zone: number, now: number, military: boolean) {
  const seconds = (Math.floor(now / 1000) + zoneOffset(zone, now) * 60) % 86400;
  return (
    hourText(seconds, military) + (military ? "" : seconds >= 43200 ? " PM" : " AM")
  );
}

export function upcoming(state: State, now: number, face: Face) {
  let end = 0;
  let seconds = 0;
  for (const item of state.entries) {
    if (item.alarm && item.end > now && (!end || item.end < end)) {
      end = item.end;
      seconds = item.seconds;
    }
  }
  if (!end) {
    return "";
  }
  const diff = Math.round(
    ((end - now + face.millis) / 1000 + face.seconds - seconds) / 86400
  );
  return (
    ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][(face.weekday + diff) % 7] +
    " " +
    hourText(seconds, state.military) +
    (state.military ? "" : seconds >= 43200 ? " PM" : " AM")
  );
}
