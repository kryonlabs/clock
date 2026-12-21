#!/usr/bin/env python3
"""Exercise the packaged Clock image on a private display and reopen its save."""

import argparse
import hashlib
import json
import os
from pathlib import Path
import platform
import subprocess
import sys
import tempfile
import time

from PIL import Image
from Xlib import X, display, protocol
from Xlib.ext import xtest


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--sdk", type=Path, required=True)
    parser.add_argument("--package", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--snapshot", type=Path, required=True)
    parser.add_argument("--profile", action="store_true")
    args = parser.parse_args()
    sys.path.insert(0, str(args.sdk / "tests/benchmarks/gui"))
    from session import Xvfb

    package = args.package.resolve()
    config = package / "launch.json"
    image = package / json.loads(config.read_text())["image"]
    report = {"image_sha256": hashlib.sha256(image.read_bytes()).hexdigest(),
              "runner_sha256": hashlib.sha256((package / "ziran-ui").read_bytes()).hexdigest(),
              "host": platform.node(), "platform": platform.platform(),
              "measured": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
              "diagnostic_profile": args.profile,
              "workload": "start stopwatch, record lap, stop, close and reopen same saved document",
              "runs": [], "passed": False}
    if args.output.exists():
        previous = json.loads(args.output.read_text())
        report["prior_attempts"] = previous.pop("prior_attempts", []) + [previous]
    for name in ("DISPLAY", "WAYLAND_DISPLAY", "XAUTHORITY", "DBUS_SESSION_BUS_ADDRESS"):
        os.environ.pop(name, None)
    private = Xvfb(Xvfb.free_index())
    connection = display.Display(private.display_name)
    try:
        with tempfile.TemporaryDirectory(dir=os.environ.get("TMPDIR")) as temporary:
            env = dict(os.environ, DISPLAY=private.display_name,
                       HARMONY_DESKTOP_RECOVERY="0", LIBGL_ALWAYS_SOFTWARE="1",
                       EGL_PLATFORM="x11", XDG_DATA_HOME=temporary,
                       XDG_CONFIG_HOME=temporary + "/config",
                       XDG_CACHE_HOME=temporary + "/cache")
            if args.profile:
                env["ZIRAN_EXECUTION_PROFILE"] = temporary + "/execution.tsv"
                env["ZIRAN_MODULE_PROFILE"] = temporary + "/modules.tsv"
            saved = Path(temporary) / "ziran/clock/clock.json"
            expected = None
            for index in range(2):
                run = {}
                report["runs"].append(run)
                with tempfile.TemporaryFile(dir=temporary) as output:
                    process = subprocess.Popen([package / "ziran-ui", "--config", config],
                                               cwd=package, env=env, stdout=output,
                                               stderr=subprocess.STDOUT)
                    try:
                        deadline = time.monotonic() + 10
                        window = None
                        while time.monotonic() < deadline and process.poll() is None:
                            windows = [w for w in connection.screen().root.query_tree().children
                                       if w.get_attributes().map_state == X.IsViewable
                                       and w.get_wm_name() == "Clock"]
                            if len(windows) == 1:
                                window = windows[0]
                                break
                            time.sleep(.05)
                        if window is None:
                            raise RuntimeError("Clock did not open its native window")
                        time.sleep(1)

                        def click(x, y):
                            position = connection.screen().root.translate_coords(window, 0, 0)
                            xtest.fake_input(connection, X.MotionNotify,
                                             x=position.x + x, y=position.y + y)
                            connection.sync()
                            time.sleep(.1)
                            xtest.fake_input(connection, X.ButtonPress, 1)
                            connection.sync()
                            time.sleep(.1)
                            xtest.fake_input(connection, X.ButtonRelease, 1)
                            connection.sync()
                            time.sleep(1)

                        def snapshot():
                            geometry = window.get_geometry()
                            pixels = window.get_image(0, 0, geometry.width, geometry.height,
                                                      X.ZPixmap, 0xffffffff)
                            args.snapshot.parent.mkdir(parents=True, exist_ok=True)
                            Image.frombytes("RGB", (geometry.width, geometry.height),
                                            pixels.data, "raw", "BGRX").save(args.snapshot)

                        if index == 0:
                            click(255, 720)  # Stopwatch tab.
                            deadline = time.monotonic() + 10
                            while not saved.exists() and time.monotonic() < deadline:
                                time.sleep(.05)
                            run["document_after_navigation"] = json.loads(saved.read_text()) if saved.exists() else None
                            click(206, 630)  # Start.
                            deadline = time.monotonic() + 10
                            while (not saved.exists() or not json.loads(saved.read_text())["watch"]["running"]):
                                if time.monotonic() >= deadline:
                                    break
                                time.sleep(.05)
                            snapshot()
                            if not saved.exists() or not json.loads(saved.read_text())["watch"]["running"]:
                                raise RuntimeError("Start did not update the local document")
                            click(262, 630)  # Lap, beside the running stopwatch.
                            click(160, 630)  # Stop.
                            expected = json.loads(saved.read_text())
                            if (expected["watch"]["running"] or expected["watch"]["elapsed"] <= 0
                                    or len(expected["laps"]) != 1 or expected["laps"][0] <= 0):
                                raise RuntimeError("Lap and Stop did not persist valid stopwatch state")
                            report["saved_document"] = expected
                        else:
                            if json.loads(saved.read_text()) != expected:
                                raise RuntimeError("Reopening changed the saved stopwatch state")
                            snapshot()
                        window.send_event(protocol.event.ClientMessage(
                            window=window, client_type=connection.intern_atom("WM_PROTOCOLS"),
                            data=(32, [connection.intern_atom("WM_DELETE_WINDOW"), 0, 0, 0, 0])))
                        connection.flush()
                        if process.wait(timeout=10) != 0:
                            raise RuntimeError("Clock did not exit cleanly")
                    finally:
                        if process.poll() is None:
                            if window is not None:
                                window.send_event(protocol.event.ClientMessage(
                                    window=window, client_type=connection.intern_atom("WM_PROTOCOLS"),
                                    data=(32, [connection.intern_atom("WM_DELETE_WINDOW"), 0, 0, 0, 0])))
                                connection.flush()
                            try:
                                process.wait(timeout=3)
                            except subprocess.TimeoutExpired:
                                process.kill()
                                process.wait()
                        output.seek(0)
                        run["returncode"] = process.returncode
                        run["process_output_raw"] = output.read().decode(errors="replace")
                        run["fixture_files"] = [str(path.relative_to(temporary))
                                                for path in Path(temporary).rglob("*")
                                                if path.is_file() and "cache" not in path.relative_to(temporary).parts]
                        if saved.exists():
                            run["saved_document_after_exit"] = json.loads(saved.read_text())
                        if args.profile:
                            for name in ("execution", "modules"):
                                trace = Path(temporary) / (name + ".tsv")
                                if trace.exists():
                                    run[name + "_raw"] = trace.read_text()
            report["passed"] = True
    except Exception as error:
        report["error"] = str(error)
        raise
    finally:
        connection.close()
        private.close()
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(json.dumps(report, indent=2) + "\n")
        print(args.output)


if __name__ == "__main__":
    main()
