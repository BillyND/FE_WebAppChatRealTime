import { CloseOutlined } from "@ant-design/icons";
import { Flex } from "antd";
import { useEffect, useRef, useState } from "react";
import { IconDown, IconImage } from "../../assets/icons/icon";
import { MAX_IMG_PICK, TYPE_STYLE_APP } from "../../lib/constants";
import { useStyleApp } from "../../store/theme";
import InputMessage from "./InputMessage";

function ButtonBackToFirstMessage({ scroller }) {
  const [show, setShow] = useState(false);
  const { styleApp } = useStyleApp();

  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    // The column is reversed: 0 is the bottom, scrolling up gives negative values.
    const onScroll = () => setShow(Math.abs(element.scrollTop) > 100);
    element.addEventListener("scroll", onScroll, { passive: true });
    return () => element.removeEventListener("scroll", onScroll);
  }, [scroller]);

  return (
    <button
      type="button"
      aria-label="Back to the latest message"
      tabIndex={show ? 0 : -1}
      aria-hidden={!show}
      className={`btn-plain icon-back-first-message border-image-dashed press-active ${styleApp.type === TYPE_STYLE_APP.DARK ? "is-dark" : ""} ${show ? "show-back-first" : ""}`}
      onClick={() => scroller.current.scrollTo({ top: 0, behavior: "smooth" })}
    >
      <IconDown />
    </button>
  );
}

function ConversationFooter({ peerId, scroller, attachments, onFiles, onRemove, onSend }) {
  const input = useRef(null);
  const full = attachments.length >= MAX_IMG_PICK;

  return (
    <Flex className="footer-conversation" vertical>
      <ButtonBackToFirstMessage scroller={scroller} />
      <hr className="gray width-100-per" />

      {attachments.length > 0 && (
        <ul className="attachments">
          {attachments.map((item) => (
            <li key={item.id}>
              <img src={item.preview} alt={item.file.name} />
              <button type="button" className="btn-plain attachment-remove" aria-label={`Remove ${item.file.name}`} onClick={() => onRemove(item.id)}>
                <CloseOutlined />
              </button>
            </li>
          ))}
        </ul>
      )}

      <Flex className="px-3 pt-2 pb-3 mt-1 composer" gap={12} align="center">
        <button
          type="button"
          className={`btn-plain mx-1 ${full ? "disable-pick-img" : "press-active"}`}
          aria-label="Add photos"
          title={full ? "The photo limit has been reached." : "Add photos"}
          disabled={full}
          onClick={() => input.current.click()}
        >
          <IconImage />
        </button>
        <input
          ref={input}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => {
            onFiles([...e.target.files]);
            e.target.value = "";
          }}
        />
        <InputMessage peerId={peerId} hasImages={attachments.length > 0} onSend={onSend} />
      </Flex>
    </Flex>
  );
}

export default ConversationFooter;
