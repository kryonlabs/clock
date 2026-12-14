// Fresh state for the two Android comparison packages.
import { createRoot, useState } from "react";
import { Clock } from "./Clock";
import { initial } from "./model";
import { face } from "./session";
import "./clock.css";

let step: (() => boolean) | undefined;

function subscribe(callback: () => boolean) {
  step = callback;
  return () => {
    step = undefined;
  };
}

const render = createRoot(() => {
  const [state, save] = useState(initial);
  return (
    <Clock
      state={state}
      save={save}
      busy={false}
      status=""
      face={face}
      subscribe={subscribe}
    />
  );
});
export default (
  <window title="Clock" w={412} h={760}>
    <main className="clock-root" onFrame={() => (step ? step() : false)}>
      {render()}
    </main>
  </window>
);
