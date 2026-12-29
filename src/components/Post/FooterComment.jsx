import { useState } from "react";
import { ButtonSend } from "../../UI/ButtonSend";
import { UserThumbnail } from "../../UI/UserThumbnail";
import { isTouchDevice } from "../../lib/hooks";
import { useAuth } from "../../store/auth";
import { sendComment } from "../../store/posts";

export function InputComment({ value, setValue, onSubmit, label, subControl, autoFocus }) {
  const [focused, setFocused] = useState(false);
  const disabled = !value.trim();
  const submit = () => !disabled && onSubmit();

  return (
    <div className="input-comment-row">
      <textarea
        maxLength={8000}
        value={value}
        rows={1}
        autoFocus={autoFocus}
        aria-label={label}
        placeholder="Type a comment..."
        className={`input-comment ${focused || value.length > 80 || value.includes("\n") ? "full" : "mini"}`}
        onChange={(e) => setValue(e.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onKeyDown={(e) => {
          // Enter sends on a keyboard; on touch screens it makes a new line. Never while composing accents.
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && !isTouchDevice()) {
            e.preventDefault();
            submit();
          }
        }}
      />
      <div>
        <ButtonSend onClick={submit} disabled={disabled} />
        {subControl}
      </div>
    </div>
  );
}

export function FooterComment({ postId }) {
  const avaUrl = useAuth((state) => state.user?.avaUrl);
  const [value, setValue] = useState("");

  return (
    <div className="footer-comment">
      <UserThumbnail avaUrl={avaUrl} size={38} />
      <InputComment
        label="Write a comment"
        value={value}
        setValue={setValue}
        onSubmit={() => {
          setValue("");
          sendComment(postId, value.trim());
        }}
      />
    </div>
  );
}
