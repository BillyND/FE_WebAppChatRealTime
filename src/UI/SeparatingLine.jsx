import { useStyleApp } from "../store/theme";
import { TYPE_STYLE_APP } from "../lib/constants";

function SeparatingLine({ height = 1 }) {
  const { styleApp } = useStyleApp();
  return <div style={{ width: "100%", height, borderRadius: 200, backgroundColor: styleApp.type === TYPE_STYLE_APP.DARK ? "#424242" : "#cbcbcb" }} />;
}

export default SeparatingLine;
