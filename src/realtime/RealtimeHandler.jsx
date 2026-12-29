// Connects the live stream to the stores and keeps the tab title up to date.
import { useEffect } from "react";
import { useLocation } from "react-router";
import { checkSession, useAuth } from "../store/auth";
import { applyChatEvent, isUnread, loadConversations, loadThread, markRead, useChat } from "../store/chat";
import { applyPostEvent, loadComments, refreshFeeds, usePosts } from "../store/posts";
import { addOnline, setOnline } from "../store/presence";
import { useUi } from "../store/ui";
import { startRealtime } from "./client";

function playSound() {
  // Browsers may refuse to play before the first click; that is fine.
  new Audio("/sounds/message.mp3").play().catch(() => {});
}

function handleEvent(event, leading) {
  if (event.type === "presence.join") return addOnline(event.userId);
  if (event.type.startsWith("post.") || event.type.startsWith("comment.")) return applyPostEvent(event);
  // Only the tab holding the connection rings, so several tabs do not ring together.
  if (applyChatEvent(event) && leading) playSound();
}

let resyncing = null;
function resync() {
  resyncing ??= Promise.all([
    loadConversations(),
    useChat.getState().activePeer && loadThread(useChat.getState().activePeer),
    refreshFeeds(),
    ...Object.keys(usePosts.getState().comments).map((postId) => loadComments(postId)),
  ]).finally(() => (resyncing = null));
}

const TITLES = { "/": "", "/search": "Search", "/message": "Message", "/user": "User", "/login": "Login", "/register": "Register" };

export function RealtimeHandler() {
  const userId = useAuth((state) => state.user?.id);
  const activePeer = useChat((state) => state.activePeer);
  const unread = useChat((state) => state.list.filter((c) => isUnread(c, userId)).length);
  const lastSeq = useChat((state) => state.threads[state.activePeer]?.conversation?.lastMessage?.seq);
  const { pathname } = useLocation();
  const previewOpen = useUi((state) => Boolean(state.previewImage));

  useEffect(() => {
    if (!userId) return;
    loadConversations();
    return startRealtime({
      userId,
      onEvent: handleEvent,
      onPresence: setOnline,
      onResync: resync,
      onStatus: (live) => useUi.setState({ live }),
      checkSession,
    });
  }, [userId]);

  // The open chat counts as read only while the tab is actually being looked at.
  useEffect(() => {
    const read = () => activePeer && document.visibilityState === "visible" && markRead(activePeer);
    read();
    document.addEventListener("visibilitychange", read);
    return () => document.removeEventListener("visibilitychange", read);
  }, [activePeer, lastSeq, previewOpen]);

  useEffect(() => {
    const name = TITLES[pathname] || "Social Connectify";
    document.title = unread ? `(${unread}) ${name}` : name;
  }, [pathname, unread]);

  return null;
}
