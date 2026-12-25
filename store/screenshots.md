# Screenshot plan

Two moments sell meshfolk: finding out that somebody can help, and hearing that an introduction worked. They come first, because most people see only the first two or three pictures.

Each picture is one real screen, in light, with one short line above it in the app's serif on paper. No phone frame, no second line, no arrows. The first two lines are the app's own words; the others say what the person gets.

| # | Line above the picture | Screen | What must be in it |
| --- | --- | --- | --- |
| 1 | Sam may know someone who can help | Network, after typing an ask | "Sam may know someone who can help", the button "Ask Sam" |
| 2 | Priya said yes. You introduced them. | the moment on Sam's phone | the two faces, and "Open chat" |
| 3 | Connect when you meet | Meet | the code, with the monster behind it |
| 4 | Remember where you met | a person's page | their monster with something on, one private line, "Only you see this", and the days you met |
| 5 | Three good answers, and passing is one of them | Inbox, an open ask | "Introduce someone", "I can help", "Pass" |
| 6 | Say hello, the three of you | the group chat | the note from Sam on top, two messages |
| 7 | Quiet on purpose | Settings, the first two groups | the notification switches, "Take a break", "AI helper: Off" |

Play shows the same seven. Its feature graphic (1024 by 500) is the drawing of Sign in, two monsters on either end of a string, on paper, with the wordmark and no other words.

## Sizes

| Store | Size | Notes |
| --- | --- | --- |
| App Store, 6.9 inch iPhone | 1320 by 2868 | the smaller sizes are scaled from it. The app is for phones only, so no iPad pictures |
| Google Play, phone | 1080 by 2400 | PNG or JPEG, 2 to 8 pictures |
| Google Play, icon | 512 by 512 | `public/icons/icon-512.png` |

Check the sizes in the console before you draw: the stores change them.

## How to make them

The cast of the design is a world of test accounts, so no real person is in a picture:

```sh
npm --prefix tests/backend run seed -- --world=store --demo=asked     # 1, 3, 4, 5, 7: store.agrim@meshfolk.test, store.sam@meshfolk.test
npm --prefix tests/backend run seed -- --world=store --demo=accepted  # 2 (as Sam), 6
```

Take them in the iPhone simulator with the status bar set (`xcrun simctl status_bar booted override --time 9:41 --batteryState charged --batteryLevel 100`), signed in with the tour done. Use the same people and faces in every picture, each with its own thing to wear (Your profile, tap the picture), so the seven read as one story: Agrim asks, Sam introduces, Priya says yes.

Never in a picture: a real person's name, an email address, a debug bar, a placeholder, or a claim that the screen does not show.
