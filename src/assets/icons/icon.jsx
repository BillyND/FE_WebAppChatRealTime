// Interface icons from Lucide (ISC licence), colored by the current theme.
import {
  ArrowDown,
  Check,
  Ellipsis,
  Heart,
  House,
  Image,
  Menu,
  MessageCircle,
  Moon,
  Palette,
  Search,
  SendHorizontal,
  SquarePen,
  Sun,
  UserRound,
} from "lucide-react";
import styled from "styled-components";
import { Logo } from "../../UI/Logo";
import { useStyleApp } from "../../store/theme";

const useColors = () => {
  const { styleApp } = useStyleApp();
  return { stroke: styleApp.STROKE_COLOR_ICON, fill: styleApp.FILL_COLOR_ICON };
};

export const IconLogo = (props) => {
  const { fill } = useColors();
  return <Logo {...props} color={fill.ACTIVE} />;
};

/** Menu icons: the current screen is solid and dark, the others are grey outlines. */
const navIcon = (Icon, active, fillsWhenActive = true) =>
  function NavIcon(props) {
    const { stroke } = useColors();
    const color = active ? stroke.ACTIVE : stroke.DE_ACTIVE;
    return <Icon {...props} size={26} color={color} strokeWidth={active && !fillsWhenActive ? 3.25 : 2.25} fill={active && fillsWhenActive ? color : "none"} />;
  };

export const IconHomeActive = navIcon(House, true);
export const IconHomeDeActive = navIcon(House, false);
export const IconSearchActive = navIcon(Search, true, false);
export const IconSearchDeActive = navIcon(Search, false);
export const IconPostDeActive = navIcon(SquarePen, false);
export const IconMessageDeActive = navIcon(MessageCircle, false);
export const IconUserActive = navIcon(UserRound, true);
export const IconUserDeActive = navIcon(UserRound, false);

/** `size` is the stroke width, as the post buttons pass it. */
export const IconMessageActive = ({ size = 2.5 }) => {
  const { stroke } = useColors();
  // Heavier stroke in the menu (current screen), thin under a post.
  return <MessageCircle size={size >= 2 ? 26 : 22} color={stroke.ACTIVE} strokeWidth={size >= 2 ? 3 : 1.75} />;
};

export const IconHeartActive = () => <Heart size={23} color="#ff2f40" fill="#ff2f40" />;

export const IconHeartDeActive = ({ size = 1.75 }) => {
  const { stroke } = useColors();
  return <Heart size={23} color={stroke.ACTIVE} strokeWidth={Math.max(size, 1.75)} />;
};

export const IconSettings = ({ isActive }) => {
  const { stroke } = useColors();
  return <Menu size={28} color={isActive ? stroke.ACTIVE : stroke.DE_ACTIVE} />;
};

export const IconSettingsCircle = (props) => {
  const { stroke } = useColors();
  return <Palette {...props} size={24} color={stroke.ACTIVE} />;
};

export const IconSunlight = (props) => {
  const { fill } = useColors();
  return <Sun {...props} size={18} color={fill.ACTIVE} />;
};

export const IconMoon = (props) => {
  const { fill } = useColors();
  return <Moon {...props} size={18} color={fill.ACTIVE} />;
};

export const IconDash = () => {
  const { fill } = useColors();
  return <Ellipsis size={22} color={fill.ACTIVE} />;
};

export const IconImage = (props) => {
  const { fill } = useColors();
  return <Image {...props} size={24} color={fill.ACTIVE} />;
};

export const IconSend = () => {
  const { fill } = useColors();
  return <SendHorizontal size={24} color={fill.ACTIVE} />;
};

export const IconTick = () => <Check size={28} color="#fff" strokeWidth={3} />;

export const IconDown = () => {
  const { stroke } = useColors();
  return <ArrowDown size={22} color={stroke.ACTIVE} />;
};

export const WrapIconAntdDeActive = ({ children, style }) => {
  const { stroke } = useColors();
  return (
    <StyledWrapIcon $fill={stroke.DE_ACTIVE} style={style}>
      {children}
    </StyledWrapIcon>
  );
};

const StyledWrapIcon = styled.div`
  svg {
    fill: ${(p) => p.$fill} !important;
  }
`;
