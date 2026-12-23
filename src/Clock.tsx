import { cities, city, upcoming, zoned } from "./world";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { Box, ButtonBase, InputBase, Typography } from "@mui/material";
import { caption, duration, entry, hourText, ordered, replace, start } from "./model";
import type { Entry, Face, State } from "./model";
import {
  elapsedAt,
  resetStopwatch,
  stopwatchText,
  toggleStopwatch,
  twoDigits
} from "./stopwatch";

interface Host {
  inheritTheme?: boolean;
  state: State;
  face: (now: number) => Face;
  subscribe: (tick: () => boolean) => () => void;
  save: (value: State) => void;
  status: string;
  busy: boolean;
  dismiss?: () => void;
}

function Key(props: {
  key?: string | number;
  text: string;
  click: () => void;
  style?: string;
  label?: string;
}) {
  const name = props.style || "cl-key";
  return (
    <ButtonBase
      type="button"
      aria-label={props.label || props.text}
      className={name}
      onClick={props.click}
    >
      <Typography className={name + "-text"}>{props.text}</Typography>
    </ButtonBase>
  );
}

const Editor = memo(function Editor(props: {
  item: Entry;
  week: number;
  done: (value: Entry) => void;
  cancel: () => void;
  remove: () => void;
}) {
  const item = props.item;
  const [hours, setHours] = useState(twoDigits(Math.floor(item.seconds / 3600)));
  const [minutes, setMinutes] = useState(twoDigits(Math.floor(item.seconds / 60) % 60));
  const [seconds, setSeconds] = useState(twoDigits(item.seconds % 60));
  const [label, setLabel] = useState(item.label);
  const [days, setDays] = useState(item.days);
  const [error, setError] = useState("");
  function field(title: string, text: string, update: (value: string) => void) {
    return (
      <Box className="cl-field">
        <Typography className="cl-note">{title}</Typography>
        <InputBase
          className="cl-number"
          type="number"
          value={text}
          inputProps={{
            min: 0,
            max: title === "Hours" ? (item.alarm ? 23 : 99) : 59,
            maxLength: 2
          }}
          onChange={(e) => update(e.target.value)}
        />
      </Box>
    );
  }
  function confirm() {
    const h = Number(hours),
      m = Number(minutes),
      s = Number(seconds);
    const total = h * 3600 + m * 60 + s;
    if (
      !hours ||
      !minutes ||
      !seconds ||
      !(
        h >= 0 &&
        h <= (item.alarm ? 23 : 99) &&
        m >= 0 &&
        m < 60 &&
        s >= 0 &&
        s < 60
      ) ||
      h % 1 ||
      m % 1 ||
      s % 1 ||
      (!item.alarm && !total)
    ) {
      setError(
        item.alarm
          ? "Enter a time from 00:00 to 23:59"
          : "Enter a duration from 00:00:01 to 99:59:59"
      );
      return;
    }
    props.done({
      ...item,
      id: item.id || Date.now(),
      seconds: total,
      days,
      label: label.trim(),
      left: 0,
      end: 0
    });
  }
  return (
    <Box className="cl-sheet">
      <Typography className="cl-title">
        {(item.id ? "Edit " : "New ") + (item.alarm ? "alarm" : "timer")}
      </Typography>
      <Box className="cl-row">
        {field("Hours", hours, setHours)}
        {field("Minutes", minutes, setMinutes)}
        {!item.alarm ? field("Seconds", seconds, setSeconds) : null}
      </Box>
      <InputBase
        className="cl-label"
        placeholder="Label"
        value={label}
        inputProps={{ maxLength: 64 }}
        onChange={(e) => setLabel(e.target.value)}
      />
      {item.alarm ? (
        <Box className="cl-repeat">
          <Typography className="cl-note">{caption(days)}</Typography>
          <Box className="cl-days">
            {[0, 1, 2, 3, 4, 5, 6].map((i) => {
              const day = String((i + props.week) % 7);
              const selected = days.includes(day);
              return (
                <Key
                  key={day}
                  text={caption(day).slice(0, 1)}
                  label={caption(day)}
                  style={selected ? "cl-day-on" : "cl-day"}
                  click={() => setDays(selected ? days.replace(day, "") : days + day)}
                />
              );
            })}
          </Box>
          <Key
            text={days.length === 7 ? "Once" : "Every day"}
            click={() => setDays(days.length === 7 ? "" : "0123456")}
          />
        </Box>
      ) : null}
      {error ? <Typography className="cl-error">{error}</Typography> : null}
      <Box className="cl-end">
        {item.id ? <Key text="Delete" click={props.remove} /> : null}
        <Key text="Cancel" click={props.cancel} />
        <Key text="Save" style="cl-primary" click={confirm} />
      </Box>
    </Box>
  );
});

export function Clock(props: Host) {
  const [now, setNow] = useState(Date.now());
  const [tab, show] = useState(0);
  const [dialog, open] = useState("");
  const [draft, edit] = useState(entry(true));
  const [sort, choose] = useState(0);
  const [alert, ring] = useState("");
  const state = props.state;
  const initialized = useRef(false);
  const [query, search] = useState("");
  const [page, turn] = useState(0);
  const [chosen, select] = useState<number[]>([]);
  const options = useMemo(
    () => (dialog === "zones" ? cities(now, query) : []),
    [dialog, query, Math.floor(now / 60000)]
  );
  useEffect(() => {
    if (!props.busy && !initialized.current) {
      initialized.current = true;
      show(state.startTab === 4 ? state.lastTab : state.startTab);
    }
  }, [props.busy]);
  const watch = state.watch;
  const alarm = tab === 1;
  const list = alarm || tab === 3;
  const order = alarm ? state.alarmOrder : state.timerOrder;
  const rows = ordered(state, alarm);
  const face = props.face(now);
  function commit(value: State) {
    if (props.busy) {
      return;
    }
    props.save({ ...value, lastTab: tab });
    open("");
  }
  useEffect(() => {
    const step = tab === 2 && watch.running ? 100 : 1000;
    let last = Math.floor(Date.now() / step);
    return props.subscribe(() => {
      const current = Date.now();
      const bucket = Math.floor(current / step);
      if (bucket === last) {
        return false;
      }
      last = bucket;
      if (!props.busy) {
        let next = state;
        let message = "";
        for (const item of state.entries) {
          if (item.end > 0 && item.end <= current) {
            const updated =
              item.alarm && item.days
                ? start(item, current, props.face(current))
                : { ...item, end: 0, left: 0 };
            next = replace(next, updated, false);
            if (current - item.end < 60000) {
              message = item.label || (item.alarm ? "Alarm" : "Time’s up");
            }
          }
        }
        if (next !== state) {
          props.save(next);
        }
        if (message) {
          ring(message);
        }
      }
      if (tab !== 2 || watch.running) {
        setNow(current);
      }
      return tab !== 2 || watch.running;
    });
  }, [props.subscribe, state, props.busy, tab]);
  function change(item: Entry) {
    const at = Date.now();
    setNow(at);
    const next = item.end
      ? { ...item, end: 0, left: item.alarm ? 0 : Math.max(0, item.end - at) }
      : start(item, at, props.face(at));
    commit(replace(state, next, false));
  }
  function move(item: Entry, delta: number) {
    const entries = state.entries.slice();
    let from = 0;
    while (from < entries.length && entries[from].id !== item.id) {
      from++;
    }
    let to = from + delta;
    while (to >= 0 && to < entries.length && entries[to].alarm !== item.alarm) {
      to += delta;
    }
    if (to >= 0 && to < entries.length) {
      entries[from] = entries[to];
      entries[to] = item;
      commit({ ...state, entries });
    }
  }
  function row(item: Entry, i: number) {
    const remaining = item.end
      ? Math.max(0, item.end - now)
      : item.left || item.seconds * 1000;
    return (
      <Box key={item.id} className="cl-record">
        <Box className="cl-row">
          <ButtonBase
            type="button"
            className="cl-open"
            onClick={() => {
              edit(item);
              open("edit");
            }}
          >
            <Box className="cl-stack">
              <Box className="cl-time">
                <Typography className="cl-digits">
                  {alarm
                    ? hourText(item.seconds, state.military)
                    : duration(Math.ceil(remaining / 1000))}
                </Typography>
                {alarm && !state.military ? (
                  <Typography className="cl-period">
                    {item.seconds >= 43200 ? "pm" : "am"}
                  </Typography>
                ) : null}
              </Box>
              {alarm || item.label ? (
                <Typography className="cl-caption">
                  {item.label +
                    (alarm ? (item.label ? " · " : "") + caption(item.days) : "")}
                </Typography>
              ) : null}
            </Box>
          </ButtonBase>
          {alarm ? (
            <ButtonBase
              type="button"
              aria-label={item.end ? "Disable alarm" : "Enable alarm"}
              className={item.end ? "cl-on" : "cl-off"}
              onClick={() => change(item)}
            >
              <Box className={item.end ? "cl-knob-on" : "cl-knob"} />
            </ButtonBase>
          ) : (
            <Key
              text={item.end ? "Ⅱ" : "▶"}
              style="cl-play"
              label={item.end ? "Pause timer" : "Start timer"}
              click={() => change(item)}
            />
          )}
        </Box>
        {order === 2 || (!alarm && (item.end || item.left)) ? (
          <Box className="cl-end">
            {order === 2 && i > 0 ? (
              <Key text="Move up" click={() => move(item, -1)} />
            ) : null}
            {order === 2 && i + 1 < rows.length ? (
              <Key text="Move down" click={() => move(item, 1)} />
            ) : null}
            {!alarm && (item.end || item.left) ? (
              <Key
                text="Reset"
                click={() =>
                  commit(replace(state, { ...item, end: 0, left: 0 }, false))
                }
              />
            ) : null}
          </Box>
        ) : null}
      </Box>
    );
  }
  function localClock() {
    const next = upcoming(state, now, face);
    return (
      <Box className="cl-body">
        <Box className="cl-scroll">
          <Box className="cl-local">
            <Box className="cl-dial">
              <Typography className="cl-big">
                {hourText(face.seconds, state.military) +
                  ":" +
                  twoDigits(face.seconds % 60)}
              </Typography>
              {!state.military ? (
                <Typography className="cl-period">
                  {face.seconds >= 43200 ? "PM" : "AM"}
                </Typography>
              ) : null}
            </Box>
            <Typography className="cl-date">{face.date}</Typography>
            {next ? (
              <Key style="cl-next" text={"◷  " + next} click={() => show(1)} />
            ) : null}
          </Box>
          {state.cities.map((zone) => (
            <Box key={zone} className="cl-zone">
              <Typography className="cl-caption">{city(zone)}</Typography>
              <Typography className="cl-world">
                {zoned(zone, now, state.military)}
              </Typography>
            </Box>
          ))}
        </Box>
        <Box className="cl-add-row">
          <Key
            text="+"
            label="Add world clocks"
            style="cl-add"
            click={() => {
              search("");
              turn(0);
              select(state.cities);
              open("zones");
            }}
          />
        </Box>
      </Box>
    );
  }
  function stopwatch() {
    return (
      <Box className="cl-body">
        <Box className="cl-face">
          <Typography className="cl-display">
            {elapsedAt(watch, now) < 60000
              ? (Math.floor(Math.max(0, elapsedAt(watch, now)) / 100) / 10).toFixed(1)
              : stopwatchText(watch, now)}
          </Typography>
          {state.laps.length ? (
            <Box className="cl-laps">
              {state.laps.map((ms, index) => (
                <Typography key={index} className="cl-caption">
                  {"Lap " +
                    (state.laps.length - index) +
                    "     " +
                    stopwatchText({ running: false, started: 0, elapsed: ms }, now)}
                </Typography>
              ))}
            </Box>
          ) : null}
        </Box>
        <Box className="cl-controls">
          <Key
            label={watch.running ? "Stop" : "Start"}
            text={watch.running ? "Ⅱ" : "▶"}
            style={watch.running ? "cl-stop" : "cl-start"}
            click={() => {
              const at = Date.now();
              setNow(at);
              commit({ ...state, watch: toggleStopwatch(watch, at) });
            }}
          />
          {watch.running ? (
            <Key
              text="Lap"
              style="cl-secondary"
              click={() =>
                commit({
                  ...state,
                  laps: [elapsedAt(watch, Date.now()), ...state.laps]
                })
              }
            />
          ) : watch.elapsed ? (
            <Key
              text="Reset"
              style="cl-secondary"
              click={() => commit({ ...state, watch: resetStopwatch(), laps: [] })}
            />
          ) : null}
        </Box>
      </Box>
    );
  }
  function sheet() {
    if (dialog === "edit") {
      return (
        <Editor
          item={draft}
          week={state.week}
          cancel={() => open("")}
          remove={() => commit(replace(state, draft, true))}
          done={(item: Entry) => {
            const at = Date.now();
            commit(
              replace(state, item.alarm ? start(item, at, props.face(at)) : item, false)
            );
          }}
        />
      );
    }
    if (dialog === "sort") {
      return (
        <Box className="cl-sheet">
          <Typography className="cl-title">Sort by</Typography>
          {(alarm
            ? ["Creation order", "Alarm time", "Day and Alarm time", "Custom"]
            : ["Creation order", "Timer duration", "Custom"]
          ).map((text, i) => (
            <Key
              key={i}
              style={
                (alarm && i >= 2 ? 5 - i : i) === sort ? "cl-selected" : "cl-option"
              }
              text={((alarm && i >= 2 ? 5 - i : i) === sort ? "◉  " : "○  ") + text}
              click={() => choose(alarm && i >= 2 ? 5 - i : i)}
            />
          ))}
          <Box className="cl-end">
            <Key text="Cancel" click={() => open("")} />
            <Key
              text="OK"
              click={() =>
                commit(
                  alarm
                    ? { ...state, alarmOrder: sort }
                    : { ...state, timerOrder: sort }
                )
              }
            />
          </Box>
        </Box>
      );
    }
    if (dialog === "menu") {
      return (
        <Box className="cl-menu">
          <Key text="Settings" style="cl-option" click={() => open("settings")} />
          <Key text="About" style="cl-option" click={() => open("about")} />
          <Key text="Close" click={() => open("")} />
        </Box>
      );
    }
    if (dialog === "about") {
      return (
        <Box className="cl-sheet">
          <Typography className="cl-title">Clock</Typography>
          <Typography className="cl-caption">Kryon Labs · 1.0</Typography>
          <Typography className="cl-note">
            World clocks, alarms, stopwatch and timers. Built with Ziran.
          </Typography>
          <Key text="Close" click={() => open("")} />
        </Box>
      );
    }
    if (dialog === "zones") {
      return (
        <Box className="cl-sheet">
          <InputBase
            className="cl-label"
            placeholder="Find a city"
            value={query}
            onChange={(e) => {
              search(e.target.value);
              turn(0);
            }}
          />
          <Box className="cl-cities">
            {options.slice(page, page + 8).map((option) => {
              const selected = chosen.includes(option.zone);
              return (
                <Key
                  key={option.zone}
                  text={(selected ? "☑  " : "☐  ") + option.name}
                  style={selected ? "cl-selected" : "cl-option"}
                  click={() =>
                    select(
                      selected
                        ? chosen.filter((n) => n !== option.zone)
                        : [...chosen, option.zone]
                    )
                  }
                />
              );
            })}
            <Box className="cl-row">
              {page > 0 ? <Key text="Previous" click={() => turn(page - 8)} /> : null}
              {page + 8 < options.length ? (
                <Key text="Next" click={() => turn(page + 8)} />
              ) : null}
            </Box>
          </Box>
          <Box className="cl-end">
            <Key text="Cancel" click={() => open("")} />
            <Key text="OK" click={() => commit({ ...state, cities: chosen })} />
          </Box>
        </Box>
      );
    }
    function setting(title: string, value: string | boolean, next: State) {
      return (
        <ButtonBase
          type="button"
          className="cl-setting"
          onClick={() => props.save(next)}
        >
          <Box className="cl-stack">
            <Typography className="cl-caption">{title}</Typography>
            {typeof value === "string" ? (
              <Typography className="cl-note">{value}</Typography>
            ) : null}
          </Box>
          {typeof value === "boolean" ? (
            <Box className={value ? "cl-on" : "cl-off"}>
              <Box className={value ? "cl-knob-on" : "cl-knob"} />
            </Box>
          ) : null}
        </ButtonBase>
      );
    }
    const themes = ["Copper", "Midnight", "Forest"];
    return (
      <Box className="cl-settings">
        <Box className="cl-row">
          <Key text="←" style="cl-tool" label="Back" click={() => open("")} />
          <Typography className="cl-title">Settings</Typography>
        </Box>
        <Box className="cl-scroll">
          <Typography className="cl-section">Look &amp; feel</Typography>
          {props.inheritTheme
            ? null
            : setting("Customize appearance", themes[state.theme], {
                ...state,
                theme: (state.theme + 1) % 3
              })}
          {setting(
            "Customize widget colors",
            ["System", "Copper", "Sky", "Mint"][state.widget],
            { ...state, widget: (state.widget + 1) % 4 }
          )}
          <Typography className="cl-section">General</Typography>
          {setting("Use 24-hour time format", state.military, {
            ...state,
            military: !state.military
          })}
          {setting(
            "Tab to open at app start",
            ["Clock", "Alarm", "Stopwatch", "Timer", "Last used one"][state.startTab],
            { ...state, startTab: (state.startTab + 1) % 5 }
          )}
          {setting(
            "Start week on",
            [
              "Sunday",
              "Monday",
              "Tuesday",
              "Wednesday",
              "Thursday",
              "Friday",
              "Saturday"
            ][state.week],
            { ...state, week: (state.week + 1) % 7 }
          )}
          {setting("Keep screen awake in foreground", state.awake, {
            ...state,
            awake: !state.awake
          })}
          <Typography className="cl-section">Alarm tab</Typography>
          {setting("Max reminder duration", state.reminder + " min", {
            ...state,
            reminder:
              state.reminder === 1
                ? 5
                : state.reminder === 5
                  ? 10
                  : state.reminder === 10
                    ? 15
                    : 1
          })}
          {setting("Increase volume gradually", state.gradual, {
            ...state,
            gradual: !state.gradual
          })}
        </Box>
      </Box>
    );
  }
  if (dialog === "settings") {
    return sheet();
  }
  return (
    <Box
      className={
        props.inheritTheme
          ? "cl-panel"
          : state.theme === 1
            ? "cl-panel cl-blue"
            : state.theme === 2
              ? "cl-panel cl-green"
              : "cl-panel"
      }
    >
      <Box className="cl-toolbar">
        {list ? (
          <Key
            text="≡"
            label="Sort by"
            style="cl-tool"
            click={() => {
              choose(order);
              open("sort");
            }}
          />
        ) : null}
        <Key text="⋮" label="More options" style="cl-tool" click={() => open("menu")} />
      </Box>
      {props.status ? (
        <Typography className="cl-error" role="status">
          {props.status}
        </Typography>
      ) : null}
      {alert ? (
        <Box className="cl-row">
          <Typography className="cl-caption">{alert}</Typography>
          <Key
            text="Dismiss"
            click={() => {
              if (props.dismiss) {
                props.dismiss();
              }
              ring("");
            }}
          />
        </Box>
      ) : null}
      {list ? (
        <Box className="cl-body">
          <Box className="cl-scroll">
            {rows.length ? (
              rows.map(row)
            ) : (
              <Typography className="cl-empty">
                {alarm ? "No alarms" : "No timers"}
              </Typography>
            )}
          </Box>
          <Box className="cl-add-row">
            <Key
              text="+"
              label={alarm ? "Add alarm" : "Add timer"}
              style="cl-add"
              click={() => {
                edit(entry(alarm));
                open("edit");
              }}
            />
          </Box>
        </Box>
      ) : tab === 2 ? (
        stopwatch()
      ) : (
        localClock()
      )}
      <Box className="cl-nav">
        {["Clock", "Alarm", "Stopwatch", "Timer"].map((name, i) => (
          <ButtonBase
            key={name}
            type="button"
            className="cl-tab"
            onClick={() => {
              setNow(Date.now());
              show(i);
              if (state.startTab === 4 && !props.busy) {
                props.save({ ...state, lastTab: i });
              }
              open("");
            }}
          >
            <Box className="cl-stack">
              <Typography className={tab === i ? "cl-icon-on" : "cl-icon"}>
                {["◷", "◴", "◉", "⌛"][i]}
              </Typography>
              <Typography className={tab === i ? "cl-tab-on" : "cl-tab-name"}>
                {name}
              </Typography>
            </Box>
          </ButtonBase>
        ))}
      </Box>
      {dialog ? <Box className="cl-backdrop">{sheet()}</Box> : null}
    </Box>
  );
}
