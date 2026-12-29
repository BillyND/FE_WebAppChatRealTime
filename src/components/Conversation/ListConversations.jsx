import { CloseOutlined } from "@ant-design/icons";
import { Flex } from "antd";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { SpinnerLoading } from "../../UI/SpinnerLoading";
import { StateMessage } from "../../UI/StateMessage";
import { UserThumbnail } from "../../UI/UserThumbnail";
import { TYPE_STYLE_APP } from "../../lib/constants";
import { formatTimeAgo } from "../../lib/format";
import { useDebounce, useReach, useWindowSize } from "../../lib/hooks";
import { notifyError } from "../../lib/notify";
import { useAuth } from "../../store/auth";
import { isUnread, loadConversations, useChat } from "../../store/chat";
import { useIsOnline } from "../../store/presence";
import { useStyleApp } from "../../store/theme";
import { searchUsers, useUsers } from "../../store/users";
import { WrapListConversation, WrapSearchUser } from "./StyledMessageScreen";

function preview({ senderId, text, hasImage }, me) {
  const mine = senderId === me;
  if (hasImage && !text) return mine ? "You have sent a photo." : "You have received a photo.";
  return mine ? `You: ${text}` : text;
}

function ConversationItem({ conversation, selected, onSelect }) {
  const me = useAuth((state) => state.user.id);
  const { peer, lastMessage } = conversation;
  const isOnline = useIsOnline(peer.id);
  const state = isUnread(conversation, me) ? "un-read" : "read";

  return (
    <button type="button" className={`btn-plain item-preview-conversation p-2 pr-3 ${selected ? "selected" : ""}`} aria-current={selected || undefined} onClick={() => onSelect(peer.id)}>
      <span className={`icon-un-read ${state === "un-read" ? "show" : ""}`} aria-label={state === "un-read" ? "Unread" : undefined} />
      <div className="ava-user-conversation">
        <UserThumbnail avaUrl={peer.avaUrl} size={45} />
        {isOnline && <span className="icon-online" title="Active now" />}
      </div>
      <Flex vertical gap={2} className="conversation-text none-copy">
        <span className={state}>{peer.username}</span>
        <Flex justify="space-between" gap={8} className="info-last-message">
          <span className={`content-last-message ${state}`}>{preview(lastMessage, me)}</span>
          <span className={`time-last-message ${state}`}>{formatTimeAgo(lastMessage.createdAt)}</span>
        </Flex>
      </Flex>
    </button>
  );
}

function FoundUsers({ keyword, typed, onSelect }) {
  const [found, setFound] = useState({ keyword: null, ids: [] });
  const byId = useUsers((state) => state.byId);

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
  }, [keyword]);

  if (found.keyword !== typed) return <SpinnerLoading />;
  if (!found.ids.length) return <StateMessage>No results found.</StateMessage>;

  return (
    <Flex vertical gap={12}>
      {found.ids.map((id) => (
        <button type="button" key={id} className="btn-plain item-user p-2 cursor-pointer none-copy" onClick={() => onSelect(id)}>
          <UserThumbnail avaUrl={byId[id].avaUrl} size={45} />
          <Flex vertical gap={2} style={{ minWidth: 0 }}>
            <b className="user-name">{byId[id].username}</b>
            <span className="user-email">{byId[id].about}</span>
          </Flex>
        </button>
      ))}
    </Flex>
  );
}

function ListConversations({ peerId }) {
  const list = useChat((state) => state.list);
  const status = useChat((state) => state.listStatus);
  const cursor = useChat((state) => state.listCursor);
  const [search, setSearch] = useState("");
  const typed = search.trim();
  const keyword = useDebounce(typed, 300);
  const { isMobile } = useWindowSize();
  const navigate = useNavigate();
  const { styleApp } = useStyleApp();
  const isDark = styleApp.type === TYPE_STYLE_APP.DARK ? "true" : undefined;
  const more = useReach(() => loadConversations({ more: true }), Boolean(cursor) && status === "ready" && !typed);

  useEffect(() => {
    loadConversations();
  }, []);

  const select = (id) => {
    setSearch("");
    if (id !== peerId) navigate(`/message?receiverId=${id}`);
  };

  return (
    <Flex vertical className="wrap-all-conversations">
      <WrapSearchUser $dark={isDark} className="p-2 mt-1 width-100-per">
        <input placeholder="Search" aria-label="Search people to message" className="width-100-per search-conversation" value={search} onChange={(e) => setSearch(e.target.value)} />
        {typed && (
          <button type="button" className="btn-plain suffix-input-search press-active" aria-label="Clear search" onClick={() => setSearch("")}>
            <CloseOutlined style={{ scale: "0.7" }} />
          </button>
        )}
      </WrapSearchUser>

      <WrapListConversation $dark={isDark} className={`${isMobile ? "px-2" : "pl-2"} pb-2`}>
        {typed ? (
          <FoundUsers typed={typed} keyword={keyword} onSelect={select} />
        ) : (
          <>
            {list.map((conversation) => (
              <ConversationItem key={conversation.id} conversation={conversation} selected={conversation.peer.id === peerId} onSelect={select} />
            ))}
            {!list.length && status === "ready" && <StateMessage>No conversations yet.</StateMessage>}
            {status === "error" && <StateMessage onRetry={() => loadConversations()}>Could not load conversations.</StateMessage>}
            {!list.length && (status === "loading" || status === "idle") && <SpinnerLoading />}
            <div ref={more} className="reach" />
          </>
        )}
      </WrapListConversation>
    </Flex>
  );
}

export default ListConversations;
