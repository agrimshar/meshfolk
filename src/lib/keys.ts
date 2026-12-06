// Which key presses send or submit on the web. Pure: keys.test.ts runs it in Node.

/** Safari reports the Enter that confirms IME characters with this keyCode only. */
const IME_KEY_CODE = 229;

/** The parts of a browser KeyboardEvent these rules read. */
export type KeyLike = {
  key: string;
  shiftKey?: boolean;
  isComposing?: boolean;
  keyCode?: number;
};

/**
 * An IME (Japanese, Chinese, Korean) is composing: Enter confirms the characters. Chrome and
 * Firefox set isComposing; Safari sends that Enter with keyCode 229 and isComposing false.
 */
export function isComposingKey(e: KeyLike): boolean {
  return e.isComposing === true || e.keyCode === IME_KEY_CODE;
}

/** Enter without Shift, not composing: sends a chat message, or presses a popup's filled button. */
export function isSendEnter(e: KeyLike): boolean {
  return e.key === 'Enter' && !e.shiftKey && !isComposingKey(e);
}
