import { CloseOutlined } from "@ant-design/icons";
import { Flex } from "antd";
import { useEffect, useRef, useState } from "react";
import { IconSearchDeActive } from "../../assets/icons/icon";
import { useDebounce, useWindowSize } from "../../lib/hooks";
import { useStyleApp } from "../../store/theme";
import PreviewSearch from "./PreviewSearch";

function InputSearch() {
  const {
    styleApp: { inputSearch: inputSearchStyle },
  } = useStyleApp();
  const { isMobile } = useWindowSize();
  const [value, setValue] = useState("");
  const [open, setOpen] = useState(false);
  const input = useRef(null);
  const wrap = useRef(null);
  const keyword = useDebounce(value.trim(), 300);
  const showing = open && Boolean(value.trim());

  // Pressing anywhere else closes the preview.
  useEffect(() => {
    const close = (event) => !wrap.current.contains(event.target) && setOpen(false);
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, []);

  const clear = () => {
    setValue("");
    input.current.focus();
  };

  return (
    <div ref={wrap} className="search-box" onKeyDown={(e) => e.key === "Escape" && setOpen(false)}>
      <Flex justify="center" align="center" gap={8} className="none-copy">
        <label
          className="label-search transition-02"
          style={{ ...inputSearchStyle, ...(!isMobile && showing && { borderBottomLeftRadius: 0, borderBottomRightRadius: 0 }) }}
        >
          <div className="prefix-input-search" aria-hidden="true">
            <IconSearchDeActive style={{ scale: "0.7" }} />
          </div>
          <input
            ref={input}
            value={value}
            onFocus={() => setOpen(true)}
            onChange={(e) => {
              setValue(e.target.value);
              setOpen(true);
            }}
            style={inputSearchStyle}
            className="input-search transition-02"
            placeholder="Search"
            aria-label="Search people"
            type="text"
            enterKeyHint="search"
            autoComplete="off"
          />
          {!isMobile && value && (
            <button type="button" className="btn-plain suffix-input-search m-2" aria-label="Clear search" onClick={clear}>
              <CloseOutlined style={{ scale: "0.7" }} />
            </button>
          )}
        </label>

        {isMobile && value && (
          <button type="button" onClick={clear} className="btn-plain press-active">
            Cancel
          </button>
        )}
      </Flex>

      {showing && <PreviewSearch typed={value.trim()} keyword={keyword} />}
    </div>
  );
}

export default InputSearch;
