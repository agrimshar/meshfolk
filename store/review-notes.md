# Review notes

## Before each review

1. `npm --prefix tests/backend run seed:review -- --hosted` makes the reviewer's account on the hosted project and prints a new password once. Sam's request in it can be answered for 4 days, so run it right before you send the build in, and again if the review takes longer.
2. Put the email address and the password into the sign-in fields of App Store Connect and Play Console, not into this file.
3. Paste the text below.

## Text for the notes field

meshfolk is a private network of people who have met in person, and the introductions they can make for each other. It is for adults (18 or older). There is no feed and no directory: a new account is empty until its owner meets someone, so please use the account in the sign-in fields. It has two connections, Sam and Priya, and one request waiting.

A path through the app, on one phone:

1. On the first screen tick "I'm 18 or older", choose "Continue with email" and sign in.
2. Network: tap "Ask for help..." and type "fundraising". Priya, a connection, can help.
3. Inbox, Requests: Sam asks for an introduction. "Introduce someone" leads to Priya and a short note. "I can help" opens a chat with Sam instead. "Pass" ends it quietly.
4. Network, tap Priya: her page, with a private line that only you can read.
5. Meet: your code, and Scan. The camera only reads codes; no picture is kept. To see two people connect you need a second phone with a second account: one shows the code, the other scans it.
6. Your face in the middle of Network, then Settings: notifications, AI helper, App lock, Download my data, Delete account.

What people write, and how we keep it in order (guideline 1.2):

- Names, tags, sentences, asks, notes and messages pass a word filter on our server before they are saved.
- Report: on a person's page and in a chat, from the menu at the top; on a single message, by holding it down.
- Block: in the same menus. It works at once, in both directions, and the other person is not told.
- We read every report and can suspend an account. The rules are at /help/rules, child safety at /help/child-safety, and how to reach us at /help, on the web and in the app.

Account deletion (5.1.1): Settings, "Delete account". It takes effect at once. Without the app: /help/delete-account on the web.

AI (5.1.2): an optional helper suggests tags and drafts text. It is off until the person turns it on, on a screen that says what is sent and to whom (OpenRouter and a model provider). The app is complete without it. The review account has it off.

Notifications are asked for after the first connection or the first ask, not at launch. They never show a name or a message.

## For the owner

- A reviewer may delete the account, as step 6 offers. Run the seed again, and give the new password.
- Try the path yourself on the build that you send in, with the account from step 1.
- "We read every report" is a promise. Somebody has to: `select * from private.kept_reports order by reported_at desc;` in the SQL editor of the hosted project.
