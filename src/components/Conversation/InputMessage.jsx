import { useEffect, useRef, useState } from "react";
import { ButtonSend } from "../../UI/ButtonSend";
import { isTouchDevice } from "../../lib/hooks";
import { sendTyping } from "../../store/chat";

const TYPING_REPEAT = 3_000;
const TYPING_STOP = 3_500;

/** Tells the other side that I am typing, at most every few seconds. */
function useTypingSignal(peerId) {
  const state = useRef({ sentAt: 0, timer: undefined });

  const stop = () => {
    clearTimeout(state.current.timer);
    if (state.current.sentAt) sendTyping(peerId, false);
    state.current.sentAt = 0;
  };
  const typing = () => {
    clearTimeout(state.current.timer);
    state.current.timer = setTimeout(stop, TYPING_STOP);
    if (Date.now() - state.current.sentAt < TYPING_REPEAT) return;
    state.current.sentAt = Date.now();
    sendTyping(peerId, true);
  };

  // Leaving the chat (or switching to another) ends "typing" there.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => stop, [peerId]);
  // Sending a message already clears the dots on the other side.
  const sent = () => {
    clearTimeout(state.current.timer);
    state.current.sentAt = 0;
  };
  return { typing, stop, sent };
}

function InputMessage({ peerId, hasImages, onSend }) {
  const [message, setMessage] = useState("");
  const signal = useTypingSignal(peerId);
  const disabled = !message.trim() && !hasImages;

  const submit = () => {
    if (disabled) return;
    signal.sent();
    onSend(message.trim());
    setMessage("");
  };

  return (
    <>
      <textarea
        maxLength={16000}
        value={message}
        rows={1}
        aria-label="Message"
        placeholder="Type a message..."
        className={`input-comment ${message.length > 100 || message.includes("\n") ? "full" : "mini"}`}
        onChange={(e) => {
          setMessage(e.target.value);
          if (e.target.value.trim()) signal.typing();
          else signal.stop();
        }}
        onKeyDown={(e) => {
          // Never send while an input method is still composing accents.
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && !isTouchDevice()) {
            e.preventDefault();
            submit();
          }
        }}
        autoFocus={!isTouchDevice()}
      />
      <ButtonSend onClick={submit} disabled={disabled} />
    </>
  );
}

export default InputMessage;
