import { create } from "zustand";

export const useUi = create(() => ({
  /** null, or { postId } when the post dialog is open (no postId: a new post). */
  composer: null,
  previewImage: "",
}));

export const openComposer = (postId) => useUi.setState({ composer: { postId } });
export const closeComposer = () => useUi.setState({ composer: null });
export const previewImage = (url) => useUi.setState({ previewImage: url });
