# PersonRow

One search result or one contact, as a list item on a card. Search results come in two sections, in this order, and the two kinds must never be confused.

- "Through your connections" (friend of a friend): the mutual contact's avatar, the title "Sam knows 2 people", the line "who can help with this", and a filled small "Ask Sam" pill on the right that opens the Ask popup. No names, tags or avatars for the hidden people.
- "Already connected" (direct match): avatar, first name, their tags as one comma-separated line, and an outlined small "Message" pill that opens the chat. Tapping the avatar or name opens the person popup.
- Under the card, one caption with a lock icon: "Names stay private. Your contact picks who to introduce."
- Weak tie: dashed ring avatar and the line "Introduced by Sam".
- The count is the only thing the client knows about the second hop. Never design a state that needs more.
- In plain lists (All people, chats) a row ends in a chevron instead of a pill.
- Rows are 72px tall at least, split by a 1px `outline` divider.

You provide: the kind, the first name, tags or the count.
