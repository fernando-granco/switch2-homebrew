# River Run

A small vertical river-flight shooter for the [CivSwitch](https://github.com/Gezine/CivSwitch) JavaScript loader. Fly a tiny aircraft up a curving river, steer clear of the banks and shoot boats for points. You have three lives, and your score shows in the top bar. Play with the controller or with two fingers on the touch screen: one finger steers while the other holds FIRE. All artwork is simple geometric Canvas drawing.

![River Run in flight](screenshots/flight.png)

## Requirements

You need a working CivSwitch loader. This is a JavaScript payload, not an NRO. Native touch uses a compatibility fingerprint and refuses unsupported SDK builds; the controller still works if touch is refused.

Tested on Switch 2: controller input, two-finger touch, menus and clean exit. Switch 1 has not been tested with this game. Hardware and firmware identity are not detected.

## Run

From the repository root:

```bash
cd apps/river-run
```

Use Python 3.10+. Replace `YOUR_CONSOLE_IP` with the address shown by the loader. No address is built into the launcher.

Direct TCP, when the PC can reach the console:

```bash
python3 run.py YOUR_CONSOLE_IP
```

For the repository's [ESP USB bridge](../../tools/esp-bridge/), install the optional serial dependency and give your serial port explicitly:

```bash
python3 -m pip install -r requirements.txt
python3 run.py YOUR_CONSOLE_IP --usb --serial YOUR_SERIAL_PORT
```

From Ubuntu/WSL, Windows COM ports go through Windows Python automatically; install pyserial in Windows Python first.

Keep the terminal open. It prints `RIVER_RUN alive …` heartbeats and saves an integrity-checked report under `reports/` when the session ends. The session ends after 10 minutes by default; `--minutes` takes 0.5 to 30. Choose **EXIT TO LOADER** or press **Minus** to finish earlier. `--fetch` retrieves a completed report from the same loader process. Any compatible sender can also use [dist/river-run.js](dist/river-run.js) directly.

Exiting detaches input, clears timers, removes the canvas and hands control back to the loader.

## Controls

| Control | Action |
| --- | --- |
| Left stick / D-pad | Steer |
| A / ZR | Hold to fire |
| Right stick, horizontal | Aim shots left/right |
| L / R | Slow down / boost |
| Plus or touch PAUSE | Pause; Plus or Resume continues |
| B | Main menu; backs out of menus |
| X | Toggle the input display |
| Minus | Exit and return to the loader |
| Touch the left side, then drag | Relative steering pad |
| Second finger on FIRE | Fire while steering |

The river scrolls by itself. Avoid the banks and boats, and shoot boats for bonus points. Three collisions end the flight, with a short invulnerability period after each hit. Restart from the touch menu or with A. The best score lasts only for the session. No saves, network resources, audio or external art are used.

## How it works

- [model.js](model.js): river shape, aircraft, boats, shots, collisions and scoring.
- [game.js](game.js): menus, input, drawing on a fixed 1280×720 canvas scaled to the screen, and the session report.
- **Input:** the game reads the complete controller action stream through the InputAction adapter. Touch uses the native contact reader, so each finger keeps its own ID: the steering finger is anchored to its ID, and another finger can hold FIRE independently. Menu buttons activate when a new touch starts.
- [vendor/](vendor/): byte-identical copies of the input adapter, hash-only touch reader and profile, and report transport shipped with this repository's [Switch Input Test](../input-test/). They are pinned in [vendor/manifest.json](vendor/manifest.json), and `build.py` refuses mismatches. Touch reads the existing touch ring only; it calls no SDK function and changes no bindings.

## Report

`civswitch-river-run/1` JSON saved locally. It contains:
- session reason and errors
- flights, best score, shots, hits and kills
- buttons observed, peak touch contacts, touch-menu use and touch-fire frames

It is a summary, not a full input trace. Reports stay in `reports/`, which git ignores.

## Checks (offline)

```text
python3 build.py                                  # writes dist/river-run.js and dist/manifest.json
python3 -m unittest test_runner.py test_usb.py    # framing, report preservation, payload contents, vendor guard, USB protocol
npm ci && npm test                                # model and full game lifecycle with simulated input
npm run test:browser                              # headless Chromium: menus, controller and two-finger play, pause, exit
```

To try it on a desktop, open `preview.html` (arrows/WASD steer, Enter/Space select and fire, P pauses, Escape backs out, Q exits). Desktop runs are simulations, not hardware evidence.

## License

MIT; see [LICENSE](LICENSE) and [NOTICE.md](NOTICE.md).
