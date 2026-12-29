import { RightOutlined } from "@ant-design/icons";
import { Flex } from "antd";
import { useEffect, useState } from "react";
import { SpinnerLoading } from "../../UI/SpinnerLoading";
import { IconSearchDeActive, WrapIconAntdDeActive } from "../../assets/icons/icon";
import { useWindowSize } from "../../lib/hooks";
import { notifyError } from "../../lib/notify";
import { useStyleApp } from "../../store/theme";
import { searchUsers } from "../../store/users";
import ItemPreviewUser from "./ItemPreviewUser";

function PreviewSearch({ typed, keyword }) {
  const { styleApp } = useStyleApp();
  const { isMobile } = useWindowSize();
  const [found, setFound] = useState({ keyword: null, ids: [] });
  const [retry, setRetry] = useState(0);
  const loading = found.keyword !== typed;
  const border = `1px solid ${styleApp.type === "dark" ? "#323233" : "#D9D9D9"}`;

  useEffect(() => {
    if (!keyword) return;
    let current = true;
    searchUsers(keyword)
      .then((ids) => current && setFound({ keyword, ids }))
      .catch((error) => {
        if (!current) return;
        setFound({ keyword, ids: [] });
        notifyError(error);
      });
    return () => {
      current = false;
    };
  }, [keyword, retry]);

  return (
    <div
      style={{
        ...(isMobile ? { backgroundColor: styleApp.backgroundColor } : styleApp.inputSearch),
        ...(!isMobile && { borderBottom: border, borderLeft: border, borderRight: border, borderRadius: "0 0 16px 16px" }),
      }}
      className="wrap-preview-search transition-02 none-copy"
    >
      <Flex vertical gap={10} style={{ padding: 16 }}>
        <button type="button" className="btn-plain search-keyword" onClick={() => setRetry(retry + 1)}>
          <Flex align="center" gap={16} style={{ minWidth: 0 }}>
            <IconSearchDeActive style={{ scale: "0.7", minWidth: 26 }} />
            <span className="ellipsis">{`Search "${typed}"`}</span>
          </Flex>
          <WrapIconAntdDeActive style={{ scale: "1.1", minWidth: 26 }}>
            <RightOutlined />
          </WrapIconAntdDeActive>
        </button>
        {loading && <SpinnerLoading />}

        <Flex vertical gap={16} className="mt-2">
          {!loading && found.ids.map((id) => <ItemPreviewUser key={id} userId={id} />)}
          {!loading && !found.ids.length && <div className="text-center muted">No results found.</div>}
        </Flex>
      </Flex>
    </div>
  );
}

export default PreviewSearch;
