import { LoadingOutlined } from "@ant-design/icons";
import { Flex } from "antd";
import { UserThumbnail } from "../../UI/UserThumbnail";
import { OPTIONS_STYLE_CONVERSATION, TYPE_STYLE_APP, bubbleColor } from "../../lib/constants";
import { RichText, formatTimeAgo } from "../../lib/format";
import { useWindowSize } from "../../lib/hooks";
import { sized } from "../../lib/images";
import { useAuth } from "../../store/auth";
import { retryMessage, useChat } from "../../store/chat";
import { useStyleApp } from "../../store/theme";
import { previewImage } from "../../store/ui";

const HOUR = 3_600_000;
const gap = (older, newer) => (older && newer ? new Date(newer.createdAt) - new Date(older.createdAt) : 0);

function MessageItem({ peerId, message, older, newer, color, mine, footnote }) {
  const { isMobile } = useWindowSize();
  const {
    styleApp: { type },
  } = useStyleApp();
  const { text, image, createdAt, status, preview } = message;
  const bigGapBefore = gap(older, message) > HOUR;
  // "start" is the newest bubble of a group (bottom), "end" the oldest (top).
  const isStart = newer?.senderId !== message.senderId || gap(message, newer) > HOUR;
  const isEnd = older?.senderId !== message.senderId || bigGapBefore;
  const shape = `${mine ? "sender" : "receiver"} ${isStart ? "start" : ""} ${isEnd ? "end" : ""}`;
  const rowClass = `${isMobile ? "mx-2" : "ml-2"} ${isEnd ? "mt-3" : "mt-1"} ${status === "failed" ? "failed" : ""}`;

  const time = (
    <Flex align="center" justify="center" className="time-message" style={{ backgroundColor: type === TYPE_STYLE_APP.DARK ? "#e7e7e78c" : "#0000008c" }}>
      {formatTimeAgo(createdAt)}
    </Flex>
  );
  const sending = status === "sending" && <LoadingOutlined className="icon-load-send-message" aria-label="Sending" />;
  const width = image?.width > 0 ? Math.min(image.width, 250) : 250;

  return (
    <Flex vertical>
      {bigGapBefore && (
        <Flex justify="center" className="m-2">
          <span className="last-time-message mt-2">{formatTimeAgo(createdAt)}</span>
        </Flex>
      )}

      {text && (
        <Flex className={rowClass} justify={mine ? "end" : "start"} align="center" gap={6}>
          {sending}
          <div style={{ backgroundColor: mine ? bubbleColor(color) : undefined }} className={`wrap-message text-message ${shape}`}>
            <span className="message-text">
              <RichText text={text} />
            </span>
            {time}
          </div>
        </Flex>
      )}

      {image && (
        <Flex className={rowClass} justify={mine ? "end" : "start"} align="center" gap={6}>
          {sending}
          <div className={`wrap-message ${shape}`}>
            <button type="button" className="btn-plain image-button press-active" aria-label="View photo full screen" onClick={() => previewImage(image.url)}>
              <img
                loading="lazy"
                decoding="async"
                alt="Photo message"
                draggable="false"
                style={{ aspectRatio: image.width > 0 && image.height > 0 ? image.width / image.height : undefined, width }}
                className={`wrap-message img-message border-image-dashed ${shape}`}
                src={preview || sized(image.url, 500)}
              />
            </button>
            {time}
          </div>
        </Flex>
      )}

      {status === "failed" && (
        <Flex justify="end" className="mx-2 mt-1 message-footnote" role="alert">
          <span>Not sent.</span>
          <button type="button" className="btn-plain retry" onClick={() => retryMessage(peerId, message.clientId)}>
            Retry
          </button>
        </Flex>
      )}
      {footnote}
    </Flex>
  );
}

function TypingDots({ peerId }) {
  const typing = useChat((state) => state.typing[peerId]);
  if (!typing) return null;
  return (
    <div className="user-typing text-message wrap-message m-2 wrap-message-typing receiver typing" role="status" aria-label="Typing">
      <span className="dot-typing" />
      <span className="dot-typing" />
      <span className="dot-typing" />
    </div>
  );
}

function MessageList({ peerId, thread }) {
  const me = useAuth((state) => state.user.id);
  const { items, peer, conversation } = thread;
  const color = conversation?.color || OPTIONS_STYLE_CONVERSATION[0];
  const peerRead = conversation?.read?.[peerId] || 0;

  // "Seen" sits under my newest message the other person has read, unless they have answered since.
  let lastMine = null;
  let seen = null;
  let answered = false;
  for (const message of items) {
    if (message.senderId === me) {
      lastMine = message;
      if (message.seq && message.seq <= peerRead) {
        seen = message;
        answered = false;
      }
    } else if (seen) answered = true;
  }
  if (answered) seen = null;

  const footnote = (message) => {
    if (message === seen) {
      return (
        <Flex className="mx-2 px-1 mt-1" justify="end" title={`Seen by ${peer.username}`}>
          <UserThumbnail avaUrl={peer.avaUrl} size={16} alt={`Seen by ${peer.username}`} />
        </Flex>
      );
    }
    if (message === lastMine && message === items.at(-1) && message.seq && !message.status?.startsWith("fail")) {
      return (
        <Flex className="mx-2 mt-1 message-footnote" justify="end">
          Sent
        </Flex>
      );
    }
    return null;
  };

  return (
    <>
      {items.map((message, i) => (
        <MessageItem
          key={message.clientId}
          peerId={peerId}
          message={message}
          older={items[i - 1]}
          newer={items[i + 1]}
          color={color}
          mine={message.senderId === me}
          footnote={footnote(message)}
        />
      ))}
      <TypingDots peerId={peerId} />
    </>
  );
}

export default MessageList;
