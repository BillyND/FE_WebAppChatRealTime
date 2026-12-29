export const TYPE_STYLE_APP = {
  DARK: "dark",
  LIGHT: "light",
};

export const styleDark = {
  backgroundModalColor: "#181818",
  backgroundColor: "#101010",
  color: "#f3f5f7",
  subColor: "#99999A",
  type: TYPE_STYLE_APP.DARK,
  STROKE_COLOR_ICON: { ACTIVE: "#fff", DE_ACTIVE: "gray" },
  FILL_COLOR_ICON: { ACTIVE: "#fff", DE_ACTIVE: "#00000000" },
  navMenuStyle: { backgroundColor: "#101010d9", color: "#f3f5f7" },
  popoverSettings: { backgroundColor: "#181818", color: "#f3f5f7" },
  inputSearch: { backgroundColor: "#0A0A0A", color: "#EBEEF0" },
};

export const styleLight = {
  backgroundModalColor: "#fff",
  backgroundColor: "#FFFFFF",
  color: "#000000",
  subColor: "#99999A",
  type: TYPE_STYLE_APP.LIGHT,
  STROKE_COLOR_ICON: { ACTIVE: "black", DE_ACTIVE: "#B8B8B8" },
  FILL_COLOR_ICON: { ACTIVE: "black", DE_ACTIVE: "#00000000" },
  navMenuStyle: { backgroundColor: "#fff", color: "#000000" },
  popoverSettings: { backgroundColor: "#fff", color: "black" },
  inputSearch: { backgroundColor: "#FAFAFA", color: "#000000" },
};

export const MAX_IMG_PICK = 5;

export const OPTIONS_STYLE_CONVERSATION = [
  "#3797f0",
  "rgb(186, 73, 73)",
  "rgb(56 133 138)",
  "rgb(57 112 151)",
  "rgb(155, 130, 56)",
  "rgb(125 83 162)",
  "#af4e91",
  "rgb(81 138 88)",
  "#545764",
];

// A few of the colors are too light for white text; bubbles use a slightly deeper shade.
const READABLE = {
  "#3797f0": "#1876d1",
  "rgb(56 133 138)": "rgb(48 120 125)",
  "rgb(155, 130, 56)": "rgb(132 110 44)",
  "rgb(81 138 88)": "rgb(67 122 74)",
};
export const bubbleColor = (color) => READABLE[color] || color;
