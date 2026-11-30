#!/usr/bin/env python3
"""Send River Run over TCP or the CivSwitch USB bridge and save its session report."""
import argparse
import datetime
import json
import math
from pathlib import Path
import socket
import sys
import time
from build import build_payload

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import report_transport as transport
from usb_connection import UsbConnection
ReportReader = transport.ReportReader
SCHEMA = "civswitch-river-run/1"


def capture(host, seconds, output, fetch=False, usb=False, serial=None, port=9026):
    if usb and not serial:
        raise ValueError("USB transport requires an explicit serial port")
    if fetch:
        code = (HERE / "vendor/transport.js").read_bytes() + b"\n" + (HERE / "fetch.js").read_bytes()
    else:
        code = build_payload(seconds)
    output.mkdir(parents=True, exist_ok=True)
    stamp = datetime.datetime.now(datetime.timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
    base = output / ("river-run-" + stamp)
    reader = ReportReader(expected_schema=SCHEMA)
    pending, total, timeout = b"", 0, seconds + 120
    deadline = time.monotonic() + timeout
    print("Fetching retained report..." if fetch else "Sending River Run. Keep this terminal open; exit with Minus or EXIT TO LOADER.", flush=True)
    connection = UsbConnection(host, timeout, serial) if usb else socket.create_connection((host, port), timeout=8)
    with base.with_suffix(".raw.log").open("xb") as raw, connection:
        connection.sendall(code)
        connection.shutdown(socket.SHUT_WR)
        connection.settimeout(1)

        def feed(line):
            if reader.feed(line) == "end":
                print("Report integrity verified.", flush=True)
            elif line.startswith("RIVER_RUN"):
                print(line, flush=True)

        while True:
            if time.monotonic() >= deadline:
                raise TimeoutError("Capture deadline reached; partial raw log retained")
            try:
                data = connection.recv(16384)
            except socket.timeout:
                continue
            if not data:
                break
            raw.write(data)
            raw.flush()
            total += len(data)
            if total > 8 * 1024 * 1024:
                raise ValueError("Capture exceeded 8 MiB")
            pending += data
            while b"\n" in pending:
                line, pending = pending.split(b"\n", 1)
                feed(line.decode("utf-8", "replace").rstrip("\r"))
            if len(pending) > 65536:
                raise ValueError("Unexpectedly long log line")
        if pending:
            feed(pending.decode("utf-8", "replace").rstrip("\r"))
    if reader.report is None:
        raise ValueError("Incomplete report; keep the game open and use --fetch")
    text = json.dumps(reader.report, indent=2, ensure_ascii=True) + "\n"
    base.with_suffix(".json").write_text(text, encoding="utf-8")
    (output / "latest-report.json").write_text(text, encoding="utf-8")
    print("Session:", reader.report.get("reason"), "| best score:", reader.report.get("best"), "| errors:", len(reader.report.get("errors", [])), "| report:", base.with_suffix(".json"), flush=True)
    return reader.report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("host", help="Console IP displayed by the loader")
    parser.add_argument("--minutes", type=float, default=10, help="Session limit, 0.5 to 30 minutes; default 10")
    parser.add_argument("--out", type=Path, default=HERE / "reports")
    parser.add_argument("--usb", action="store_true", help="Use the USB bridge instead of direct TCP; pyserial required")
    parser.add_argument("--serial", help="USB serial port; required with --usb")
    parser.add_argument("--port", type=int, default=9026, help="Direct TCP loader port")
    parser.add_argument("--fetch", action="store_true", help="Retrieve the last completed report from the same loader process")
    args = parser.parse_args()
    if not math.isfinite(args.minutes) or not 0.5 <= args.minutes <= 30:
        parser.error("minutes must be between 0.5 and 30")
    if not 1 <= args.port <= 65535:
        parser.error("port must be 1 to 65535")
    if args.usb and not args.serial:
        parser.error("--usb requires --serial")
    if args.usb and args.port != 9026:
        parser.error("USB bridge uses loader port 9026")
    try:
        capture(args.host, args.minutes * 60, args.out, args.fetch, args.usb, args.serial, args.port)
    except Exception as e:
        print("Error:", e, "Existing reports/raw logs are retained.", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
