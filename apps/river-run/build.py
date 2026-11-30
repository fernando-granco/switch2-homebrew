"""Build the River Run payload offline. Does not connect, flash or install anything."""
import hashlib
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
SOURCES = ["model.js", "game.js"]


def build_payload(max_seconds=600):
    manifest = json.loads((HERE / "vendor/manifest.json").read_text(encoding="utf-8"))
    for name, expected in manifest["files"].items():
        if hashlib.sha256((HERE / "vendor" / name).read_bytes()).hexdigest() != expected:
            raise ValueError("Vendored library hash mismatch: " + name)
    v = HERE / "vendor"
    touch_profile = json.loads((v / "touch-profile.json").read_text(encoding="utf-8"))
    parts = [(v / "transport.js").read_bytes(),
             ("window.__riverRunConfig=" + json.dumps({"maxSeconds": max_seconds}) + ";").encode("ascii"),
             (v / "civswitch-input.js").read_bytes(),
             ("window.__switchTouchProfile=" + json.dumps(touch_profile, separators=(",", ":")) + ";").encode("ascii"),
             (v / "touch-native.js").read_bytes()]
    parts += [(HERE / name).read_bytes() for name in SOURCES]
    data = b"\n".join(parts)
    if any(b > 126 or (b < 32 and b not in (9, 10, 13)) for b in data):
        raise ValueError("Payload must stay ASCII")
    if len(data) >= 500 * 1024:
        raise ValueError("Payload exceeds the 500 KiB loader limit")
    return data


def main():
    output = HERE / "dist"
    output.mkdir(exist_ok=True)
    data = build_payload()
    (output / "river-run.js").write_bytes(data)
    manifest = {"artifact": "river-run.js", "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest(), "sessionSeconds": 600, "files": {}}
    for name in SOURCES + ["build.py", "run.py", "report_transport.py", "usb_connection.py", "usb_send.py", "vendor/manifest.json"]:
        manifest["files"][name] = hashlib.sha256((HERE / name).read_bytes()).hexdigest()
    (output / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(output / "river-run.js", len(data), "bytes", manifest["sha256"])


if __name__ == "__main__":
    main()
