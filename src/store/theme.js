import { create } from "zustand";
import { TYPE_STYLE_APP, styleDark, styleLight } from "../lib/constants";

const KEY = "sc-theme";

function stored() {
  try {
    // "KEY_STYLE_APP" is where the previous version kept the choice.
    const value = localStorage.getItem(KEY) || JSON.parse(localStorage.getItem("KEY_STYLE_APP"));
    return value === TYPE_STYLE_APP.DARK ? TYPE_STYLE_APP.DARK : TYPE_STYLE_APP.LIGHT;
  } catch {
    return TYPE_STYLE_APP.LIGHT;
  }
}

const styleOf = (type) => (type === TYPE_STYLE_APP.DARK ? styleDark : styleLight);

const useTheme = create(() => ({ type: stored() }));

export function useStyleApp() {
  const type = useTheme((state) => state.type);
  const updateStyleApp = (next) => {
    localStorage.setItem(KEY, next);
    useTheme.setState({ type: next });
  };
  return { styleApp: styleOf(type), updateStyleApp };
}
