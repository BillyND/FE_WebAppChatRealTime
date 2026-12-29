import { LeftOutlined } from "@ant-design/icons";
import { Flex } from "antd";
import { useState } from "react";
import { Link, useNavigate } from "react-router";
import BaseModal from "../../UI/BaseModal";
import { UserThumbnail } from "../../UI/UserThumbnail";
import { IconSettingsCircle, IconTick } from "../../assets/icons/icon";
import { OPTIONS_STYLE_CONVERSATION } from "../../lib/constants";
import { useWindowSize } from "../../lib/hooks";
import { useAuth } from "../../store/auth";
import { isUnread, setColor, useChat } from "../../store/chat";
import { useIsOnline } from "../../store/presence";
import { WrapBoxStyleConversation } from "./StyledMessageScreen";

function ModalSelectStyleConversation({ peerId, color, onClose }) {
  const [selected, setSelected] = useState(color);
  return (
    <BaseModal
      width={400}
      className="modal-delete-post"
      open
      onCancel={onClose}
      onOk={() => {
        if (selected !== color) setColor(peerId, selected);
        onClose();
      }}
      title="Pick a color for conversation"
    >
      <WrapBoxStyleConversation className="mt-3">
        {OPTIONS_STYLE_CONVERSATION.map((option, i) => (
          <button
            type="button"
            key={option}
            className="btn-plain item-style-conversation press-active"
            style={{ background: option }}
            aria-label={`Color ${i + 1}`}
            aria-pressed={selected === option}
            onClick={() => setSelected(option)}
          >
            {selected === option && <IconTick />}
          </button>
        ))}
      </WrapBoxStyleConversation>
    </BaseModal>
  );
}

function ConversationHeader({ peerId, peer, color = OPTIONS_STYLE_CONVERSATION[0] }) {
  const navigate = useNavigate();
  const { isMobile } = useWindowSize();
  const me = useAuth((state) => state.user.id);
  const unread = useChat((state) => state.list.filter((c) => isUnread(c, me)).length);
  const isOnline = useIsOnline(peerId);
  const [picking, setPicking] = useState(false);
  const profile = `/user?id=${peerId}`;

  return (
    <Flex vertical>
      <Flex className="header-conversation pt-3 pb-2 px-3" align="center" justify="space-between">
        <Flex gap={10} align="center" style={{ minWidth: 0 }}>
          {isMobile && (
            <button type="button" onClick={() => navigate("/message")} className="btn-plain icon-back-conversation press-active" aria-label="Back to conversations">
              <span className={`icon-un-read ${unread ? "show" : ""}`} aria-hidden="true">
                {unread || ""}
              </span>
              <LeftOutlined />
            </button>
          )}
          <Link className="ava-user-conversation" to={profile} aria-label={`Profile of ${peer.username}`}>
            <UserThumbnail avaUrl={peer.avaUrl} size={35} />
            {isOnline && <span className="icon-online" />}
          </Link>
          <Flex vertical style={{ minWidth: 0 }}>
            <Link className="header-name ellipsis" to={profile}>
              {peer.username}
            </Link>
            {isOnline && <span className="user-active-state">Active now</span>}
          </Flex>
        </Flex>

        <button type="button" className="btn-plain press-active" aria-label="Conversation color" onClick={() => setPicking(true)}>
          <IconSettingsCircle />
        </button>
      </Flex>
      <hr className="width-100-per gray" />
      {picking && <ModalSelectStyleConversation peerId={peerId} color={color} onClose={() => setPicking(false)} />}
    </Flex>
  );
}

export default ConversationHeader;
