import { Flex } from "antd";
import { useEffect, useRef, useState } from "react";
import { SpinnerLoading } from "../../UI/SpinnerLoading";
import { StateMessage } from "../../UI/StateMessage";
import { MAX_IMG_PICK } from "../../lib/constants";
import { notifyError } from "../../lib/notify";
import { emptyThread, loadThread, sendMessage, useChat } from "../../store/chat";
import ConversationContent from "./ConversationContent";
import ConversationFooter from "./ConversationFooter";
import ConversationHeader from "./ConversationHeader";

/** Reads a picture's size so its bubble has the right shape before it is uploaded. */
function measure(url) {
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight });
    image.onerror = () => resolve(null);
    image.src = url;
  });
}

function ConversationBox({ peerId }) {
  const thread = useChat((state) => state.threads[peerId] || emptyThread);
  const [attachments, setAttachments] = useState([]);
  const [dragging, setDragging] = useState(false);
  const scroller = useRef(null);
  const dragDepth = useRef(0);
  const pending = useRef([]);
  pending.current = attachments;

  // Previews that were never sent are released with the chat.
  useEffect(() => () => pending.current.forEach((item) => URL.revokeObjectURL(item.preview)), []);

  const addFiles = async (files) => {
    const images = [...files].filter((file) => file.type.startsWith("image/"));
    if (files.length && !images.length) return notifyError("Please select an image!");
    const free = MAX_IMG_PICK - pending.current.length;
    if (images.length > free) notifyError("The photo limit has been reached.");
    const added = [];
    for (const file of images.slice(0, Math.max(0, free))) {
      const preview = URL.createObjectURL(file);
      const size = await measure(preview);
      if (size) added.push({ id: preview, file, preview, ...size });
      else {
        URL.revokeObjectURL(preview);
        notifyError("This image can't be read, please choose another one.");
      }
    }
    setAttachments((now) => [...now, ...added].slice(0, MAX_IMG_PICK));
  };

  const remove = (id) => {
    URL.revokeObjectURL(id);
    setAttachments((now) => now.filter((item) => item.id !== id));
  };

  const send = (text) => {
    if (attachments.length) {
      // The text goes with the first picture.
      attachments.forEach((item, i) => sendMessage(peerId, { ...item, text: i ? "" : text }));
      setAttachments([]);
    } else if (text) {
      sendMessage(peerId, { text });
    }
    scroller.current?.scrollTo({ top: 0 });
  };

  if (!peerId) {
    return (
      <Flex className="wrap-detail-conversation" align="center" justify="center" style={{ color: "gray" }}>
        Please select a conversation!
      </Flex>
    );
  }

  if (!thread.peer) {
    return (
      <Flex className="wrap-detail-conversation" align="center" justify="center">
        {thread.status === "error" ? <StateMessage onRetry={() => loadThread(peerId)}>Could not load this conversation.</StateMessage> : <SpinnerLoading />}
      </Flex>
    );
  }

  const drag = (depth) => (event) => {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    dragDepth.current = Math.max(0, dragDepth.current + depth);
    setDragging(dragDepth.current > 0);
  };

  return (
    <Flex
      vertical
      className="wrap-detail-conversation"
      onDragEnter={drag(1)}
      onDragLeave={drag(-1)}
      onDragOver={drag(0)}
      onDrop={(event) => {
        if (!event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        dragDepth.current = 0;
        setDragging(false);
        addFiles(event.dataTransfer.files);
      }}
    >
      <ConversationHeader peerId={peerId} peer={thread.peer} color={thread.conversation?.color} />
      <ConversationContent peerId={peerId} thread={thread} scroller={scroller} dragging={dragging} />
      <ConversationFooter peerId={peerId} scroller={scroller} attachments={attachments} onFiles={addFiles} onRemove={remove} onSend={send} />
    </Flex>
  );
}

export default ConversationBox;
