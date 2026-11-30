# Notices

River Run game code and Canvas artwork are MIT licensed; see [LICENSE](LICENSE). The game uses simple geometric shapes only and contains no artwork, audio or code from any other game.

The files in `vendor/` are byte-identical copies of libraries from this repository's [Switch Input Test](../input-test/): the input adapter, native touch reader, touch compatibility profile and report transport. They are pinned in `vendor/manifest.json`. The touch profile contains hashes and offsets, not SDK function bodies.

The report transport and USB launcher are built around CivSwitch. CivSwitch is copyright 2026 Gezine, MIT; its notice is retained in [licenses/CivSwitch-MIT.txt](licenses/CivSwitch-MIT.txt).
