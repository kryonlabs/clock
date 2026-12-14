import { service, parseJson } from "ziran";
import { isObject } from "ziran/json/json";
import { modes } from "ziran/app/protocol";
import { documentClient } from "ziran/storage/client";
import { session } from "./session";

const clock = session(
  documentClient("", service("storage")),
  service("clock-schedule"),
  true
);

export function hostedView() {
  return clock.render();
}

export function hostedCommand(raw: string): string | undefined {
  const message = parseJson(raw);
  if (!message.ok || !isObject(message.value) || message.value.mode !== modes.save) {
    return undefined;
  }
  return JSON.stringify({ reply: clock.saved() ? "saved" : "failed" });
}
