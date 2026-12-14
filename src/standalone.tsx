import { documents } from "ziran/storage/documents";
import { session } from "./session";

export function standalone(schedule?: (request: string) => string | undefined) {
  const clock = session(documents("clock"), schedule);
  return (
    <window title="Clock" w={412} h={760} onCloseRequest={clock.saved}>
      {clock.render()}
    </window>
  );
}
