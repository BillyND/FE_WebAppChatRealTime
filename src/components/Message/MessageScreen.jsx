import { useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { TYPE_STYLE_APP } from "../../lib/constants";
import { useWindowSize } from "../../lib/hooks";
import { loadThread, useChat } from "../../store/chat";
import { useStyleApp } from "../../store/theme";
import ConversationBox from "../Conversation/ConversationBox";
import ListConversations from "../Conversation/ListConversations";
import { WrapMessageScreen } from "../Conversation/StyledMessageScreen";

function MessageScreen() {
  const { styleApp } = useStyleApp();
  const { isMobile } = useWindowSize();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const peerId = params.get("receiverId");
  const missing = useChat((state) => state.threads[peerId]?.status === "missing");

  useEffect(() => {
    useChat.setState({ activePeer: peerId });
    if (peerId) loadThread(peerId);
    return () => useChat.setState({ activePeer: null });
  }, [peerId]);

  // A link to yourself or to someone who is gone leads back to the list.
  useEffect(() => {
    if (missing) navigate("/message", { replace: true });
  }, [missing, navigate]);

  return (
    <WrapMessageScreen as="main" $dark={styleApp.type === TYPE_STYLE_APP.DARK ? "true" : undefined} $mobile={isMobile ? "true" : undefined}>
      {!(isMobile && peerId) && <ListConversations peerId={peerId} />}
      {(!isMobile || peerId) && <ConversationBox key={peerId || "none"} peerId={peerId} />}
    </WrapMessageScreen>
  );
}

export default MessageScreen;
