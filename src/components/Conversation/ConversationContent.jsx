import { InboxOutlined } from "@ant-design/icons";
import { Flex } from "antd";
import { Link } from "react-router";
import { SpinnerLoading } from "../../UI/SpinnerLoading";
import { UserThumbnail } from "../../UI/UserThumbnail";
import { useReach } from "../../lib/hooks";
import { loadOlder } from "../../store/chat";
import MessageList from "../Message/MessageList";

/** A column that grows upwards: the newest message stays at the bottom without any scrolling code. */
const ConversationContent = ({ peerId, thread, scroller, dragging }) => {
  const { peer, nextBefore, loadingOlder, status } = thread;
  const more = useReach(() => loadOlder(peerId), Boolean(nextBefore) && !loadingOlder);

  return (
    <div className="content-wrap">
      <div className="content-conversation" ref={scroller} role="log" aria-label={`Messages with ${peer.username}`}>
        <div className="message-column">
          <MessageList peerId={peerId} thread={thread} />
        </div>
        {status === "loading" && <SpinnerLoading />}
        {loadingOlder && <SpinnerLoading />}
        <div ref={more} className="reach" />
        {!nextBefore && status !== "loading" && (
          <Flex vertical align="center" justify="center" gap={12} className="pt-5 chat-intro">
            <UserThumbnail avaUrl={peer.avaUrl} size={70} />
            <b>{peer.username}</b>
            <Link to={`/user?id=${peer.id}`} className="btn-view-profile press-active">
              View profile
            </Link>
          </Flex>
        )}
      </div>
      {dragging && (
        <div className="drop-image-message">
          <InboxOutlined />
          <p>Drop your photos here to upload</p>
        </div>
      )}
    </div>
  );
};

export default ConversationContent;
