import { createRoot } from "react";
import { localTime, parseJson, signal } from "ziran";
import { isObject } from "ziran/json/json";
import { dayOrdinal } from "ziran/time/calendar";
import type {
  DocumentStorage,
  DocumentWrite,
  DocumentVersion
} from "ziran/storage/client";
import { Clock } from "./Clock";
import { clockFace } from "./time";
import { initial } from "./model";
import type { State } from "./model";
import { parseStopwatch } from "./stopwatch";
import "./clock.css";

export function face(now: number) {
  const t = localTime(Math.floor(now / 1000));
  const ordinal = dayOrdinal(t.year * 10000 + t.month * 100 + t.day);
  return { ...clockFace(t, (((ordinal + 4) % 7) + 7) % 7), millis: now % 1000 };
}

export function session(
  documents: DocumentStorage,
  schedule?: (request: string) => string | undefined,
  inheritTheme = false
) {
  const filename = "clock.json";
  const state = signal(initial());
  const busy = signal(true);
  const status = signal("");
  let version: DocumentVersion | undefined;
  let pending: DocumentWrite | undefined;
  let draft = initial();
  let tick: (() => boolean) | undefined;
  let failed = false;
  function subscribe(callback: () => boolean) {
    tick = callback;
    return () => {
      if (tick === callback) {
        tick = undefined;
      }
    };
  }
  function sync(value: State) {
    if (schedule) {
      const active = value.entries.filter((item) => item.end > Date.now());
      const result = schedule(
        JSON.stringify({
          entries: active,
          awake: value.awake,
          gradual: value.gradual,
          reminder: value.reminder
        })
      );
      if (result !== "ok" && active.length) {
        status.value = result || "Keep Clock open for alerts on this device";
      }
    }
  }
  function load() {
    if (!documents.ready()) {
      if (documents.failed()) {
        status.value = "Clock storage is unavailable";
      }
      return;
    }
    const saved = documents.read(filename);
    const data = initial();
    if (!saved.ok) {
      status.value = "Could not read Clock data";
      failed = true;
      return;
    }
    if (saved.missing) {
      const previous = documents.read("stopwatch.txt");
      if (!previous.ok) {
        status.value = "Could not read stopwatch";
        failed = true;
        return;
      }
      if (!previous.missing) {
        const old = parseStopwatch(previous.text);
        if (old) {
          data.watch = old;
        } else {
          status.value = "The saved stopwatch is unreadable";
        }
      }
      state.value = data;
    } else {
      const parsed = parseJson(saved.text);
      const value = parsed.value;
      if (
        !parsed.ok ||
        !isObject(value) ||
        !isObject(value.watch) ||
        !Array.isArray(value.entries) ||
        !Array.isArray(value.laps)
      ) {
        status.value = "Clock data is unreadable";
        failed = true;
        return;
      }
      state.value = { ...initial(), ...(value as unknown as State) };
    }
    version = saved.missing ? { missing: true } : { text: saved.text };
    busy.value = false;
    sync(state.value);
  }
  function poll() {
    if (pending === undefined) {
      return;
    }
    if (pending.done()) {
      version = { text: JSON.stringify(draft) };
      pending = undefined;
      busy.value = false;
      status.value = "";
      sync(draft);
    } else if (pending.failed() || pending.conflict()) {
      status.value = pending.conflict()
        ? "Clock changed in another window"
        : "Could not save changes";
      pending = undefined;
      version = undefined;
      load();
    }
  }
  function save(value: State) {
    if (version === undefined || pending !== undefined) {
      return;
    }
    pending = documents.writeIf(filename, JSON.stringify(value), version);
    if (!pending) {
      status.value = "Could not save changes";
      return;
    }
    draft = value;
    busy.value = true;
    state.value = value;
    poll();
  }
  function frame() {
    const previous = state.value;
    const wasBusy = busy.value;
    const message = status.value;
    if (!version && !failed) {
      load();
    }
    poll();
    const changed = tick ? tick() : false;
    return (
      changed ||
      state.value !== previous ||
      busy.value !== wasBusy ||
      status.value !== message
    );
  }
  // Read the local document before creating the first usable view.
  load();
  const render = createRoot(() => (
    <main className="clock-root" onFrame={frame}>
      <Clock
        dismiss={() => {
          if (schedule) {
            schedule("dismiss");
          }
        }}
        inheritTheme={inheritTheme}
        face={face}
        state={state.value}
        save={save}
        status={status.value}
        busy={busy.value}
        subscribe={subscribe}
      />
    </main>
  ));
  return {
    render,
    saved: () => {
      poll();
      return pending === undefined;
    }
  };
}
