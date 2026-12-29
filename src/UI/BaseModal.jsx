import { LoadingOutlined } from "@ant-design/icons";
import { Flex, Modal } from "antd";
import { useEffect, useRef } from "react";
import { useStyleApp } from "../store/theme";

// When the focused button disappears (a deleted comment, "Cancel"), focus falls to the page and the
// dialog's own Escape handling no longer hears the key. The newest open dialog closes then.
const open = [];
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && document.activeElement === document.body) open.at(-1)?.current?.();
});

function useEscapeWithoutFocus(isOpen, onCancel) {
  const cancel = useRef(onCancel);
  useEffect(() => {
    cancel.current = onCancel;
  });
  useEffect(() => {
    if (!isOpen) return;
    open.push(cancel);
    return () => open.splice(open.indexOf(cancel), 1);
  }, [isOpen]);
}

function BaseModal({ onOk, okText = "Done", okDanger, children, loadingFooter, footer, className = "", bodyRef, ...rest }) {
  const {
    styleApp: { type },
  } = useStyleApp();
  useEscapeWithoutFocus(rest.open, rest.onCancel);

  return (
    <Modal
      {...rest}
      className={`${type} ${className}`}
      footer={
        footer !== undefined ? (
          footer
        ) : (
          <Flex justify="end" gap={8}>
            <button type="button" className={`btn-ok press-active ${okDanger ? "danger" : ""}`} onClick={onOk} disabled={loadingFooter}>
              {loadingFooter ? <LoadingOutlined aria-label="Working" /> : okText}
            </button>
          </Flex>
        )
      }
    >
      <div className="container-base-modal" ref={bodyRef}>
        {children}
      </div>
    </Modal>
  );
}

export default BaseModal;
