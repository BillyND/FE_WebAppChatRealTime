import { IconSend } from "../assets/icons/icon";

/** Keeps the keyboard open on phones: pressing it does not take focus from the text box. */
export const ButtonSend = ({ disabled, onClick }) => (
  <button
    type="button"
    aria-label="Send"
    className={`btn-plain button-send cursor-pointer ${disabled ? "disabled" : "press-active"}`}
    disabled={disabled}
    onMouseDown={(e) => e.preventDefault()}
    onClick={onClick}
  >
    <div className="icon-send">
      <IconSend />
    </div>
  </button>
);
