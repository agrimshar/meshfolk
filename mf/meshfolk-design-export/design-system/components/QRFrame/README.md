# QRFrame

The live code on Meet. The code at 240px with a 2px `on-surface` border and `radius-lg` corners, and a countdown under it. No plate, no stage: the code sits straight on the screen.

- Olive black `#2f3420` modules on warm white `#fffdf7`, the same in both themes, so any camera reads it. Keep the quiet zone inside the border. Never put it on glass or a backing card.
- Modules are drawn as rounded squares (corner radius 18% of a module) that touch their neighbours. Finder squares use the same rounded modules.
- The meshfolk mark sits in the centre on a 46px olive black disc, cream mark, no ring. The modules under and around it are left out. Generate the code at error correction level H (30%) so it still scans; never use L or M with the mark.
- The code holds an https link with the token, so a phone camera opens the web build.
- The ring and the line "New code in 42s" count down from 60. At zero, or the moment someone scans it, the code swaps to a fresh one with a 240ms cross-fade. The screen never shows an expired code.
- Raise screen brightness to full while Meet is open and restore it on leaving.
- Do not write "secure", "verified" or "proves you are together" near the code. A scan does not prove two people are in the same room.

You provide: the token link and the seconds left.
