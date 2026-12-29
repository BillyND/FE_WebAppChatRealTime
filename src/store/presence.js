import { create } from "zustand";

export const usePresence = create(() => ({ online: {} }));

export const setOnline = (ids) => usePresence.setState({ online: Object.fromEntries(ids.map((id) => [id, true])) });
export const addOnline = (id) => usePresence.setState((state) => ({ online: { ...state.online, [id]: true } }));
export const useIsOnline = (id) => usePresence((state) => Boolean(state.online[id]));
