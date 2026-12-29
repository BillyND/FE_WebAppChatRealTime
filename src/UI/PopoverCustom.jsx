import { Popover } from "antd";
import { useStyleApp } from "../store/theme";

/** The app's dropdown: a rounded card, closable with Escape. `content` may be a function of `close`. */
function PopoverCustom({ children, content, open, onOpenChange, placement }) {
  const {
    styleApp: { popoverSettings },
  } = useStyleApp();

  return (
    <Popover
      open={open}
      onOpenChange={onOpenChange}
      placement={placement}
      trigger="click"
      arrow={false}
      rootClassName="popover-custom"
      destroyOnHidden
      content={
        <div className="popover-card" style={popoverSettings} onKeyDown={(e) => e.key === "Escape" && onOpenChange(false)}>
          {content}
        </div>
      }
    >
      {children}
    </Popover>
  );
}

export default PopoverCustom;
