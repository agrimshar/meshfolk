# Popup

A `glass-strong` card that opens in the middle of the screen over a `scrim`, 16px in from each edge, with `radius-xl` corners and a close button top right. The screen behind stays visible, blurred. There are no bottom sheets and no full-screen modals.

- Use a popup for a person's details, a request draft, and every confirmation.
- Titles are serif (Source Serif 4 600, 24px).
- The Ask popup opens with a chain (`mf-chain`): your avatar, a dotted link, Sam's avatar, a dotted link, and one outlined "?" circle for whoever Sam picks. Then the title "Ask Sam", one line ("Sam knows 1 person who can help. Sam picks who to introduce."), the drafted message, and "Send to Sam" with a send icon. The "?" is always one circle, whatever the count.
- Confirm popups are only for the three actions that cannot be undone: vouching, passing on a request, ignoring an introduction. Title is the question. Body says what the other people will see. Two stacked buttons: the action, then the way out as a text button.
- The confirm button repeats the verb from the title ("Ignore"), never "OK" or "Yes".
- The close button or a tap on the scrim closes a popup without acting.
- Nothing else may put a popup between a person and an action.

You provide: title, one or two sentences of body, the action label, the cancel label.
