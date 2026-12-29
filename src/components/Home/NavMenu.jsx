import { LoadingOutlined } from "@ant-design/icons";
import { Flex } from "antd";
import { useState } from "react";
import { useLocation, useNavigate } from "react-router";
import PopoverCustom from "../../UI/PopoverCustom";
import ToggleSwitch from "../../UI/ToggleSwitch";
import {
  IconHomeActive,
  IconHomeDeActive,
  IconLogo,
  IconMessageActive,
  IconMessageDeActive,
  IconMoon,
  IconPostDeActive,
  IconSearchActive,
  IconSearchDeActive,
  IconSettings,
  IconSunlight,
  IconUserActive,
  IconUserDeActive,
} from "../../assets/icons/icon";
import { TYPE_STYLE_APP } from "../../lib/constants";
import { useWindowSize } from "../../lib/hooks";
import { notifyError } from "../../lib/notify";
import { signOut, useAuth } from "../../store/auth";
import { isUnread, useChat } from "../../store/chat";
import { useStyleApp } from "../../store/theme";
import { openComposer } from "../../store/ui";
import { WrapButtonSettings, WrapContentPopoverSettings, WrapControlNav, WrapNavMenu } from "./HomeStyled";
import ModalReportProblem from "./ModalReportProblem";

const scrollTop = (id) => document.getElementById(id)?.scrollTo({ top: 0, behavior: "smooth" });

function ButtonSettings() {
  const [isHover, setIsHover] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const { styleApp, updateStyleApp } = useStyleApp();
  const { isMobile } = useWindowSize();
  const light = styleApp.type === TYPE_STYLE_APP.LIGHT;

  const logout = async () => {
    setLeaving(true);
    try {
      await signOut();
    } catch (error) {
      setLeaving(false);
      notifyError(error);
    }
  };

  const menu = (
    <WrapContentPopoverSettings className="none-copy">
      <Flex className="item-nav-menu" align="center" justify="center" gap={10}>
        <IconMoon className="icon-style" aria-hidden="true" />
        <ToggleSwitch label="Light theme" active={light} onToggle={(on) => updateStyleApp(on ? TYPE_STYLE_APP.LIGHT : TYPE_STYLE_APP.DARK)} />
        <IconSunlight className="icon-style" aria-hidden="true" />
      </Flex>
      <hr className="boundary-line-item" />
      <button
        type="button"
        className="btn-plain item-nav-menu press-active"
        onClick={() => {
          setIsOpen(false);
          setReporting(true);
        }}
      >
        Report problem
      </button>
      <hr className="boundary-line-item" />
      <button type="button" className="btn-plain item-nav-menu press-active" disabled={leaving} onClick={logout}>
        <Flex justify="space-between">
          <span>Log out</span>
          {leaving && <LoadingOutlined />}
        </Flex>
      </button>
    </WrapContentPopoverSettings>
  );

  return (
    <>
      <ModalReportProblem open={reporting} onClose={() => setReporting(false)} />
      <PopoverCustom open={isOpen} onOpenChange={setIsOpen} content={menu} placement="bottomRight">
        <WrapButtonSettings
          as="button"
          type="button"
          aria-label="Settings"
          aria-expanded={isOpen}
          $mobile={isMobile ? "true" : undefined}
          className="btn-plain cursor-pointer"
          onMouseEnter={() => setIsHover(true)}
          onMouseLeave={() => setIsHover(false)}
        >
          <IconSettings isActive={isHover || isOpen} />
        </WrapButtonSettings>
      </PopoverCustom>
    </>
  );
}

function ControlMenu() {
  const { styleApp } = useStyleApp();
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const { isMobile, isTablet } = useWindowSize();
  const userId = useAuth((state) => state.user?.id);
  const unreadCount = useChat((state) => state.list.filter((c) => isUnread(c, userId)).length);
  const viewing = new URLSearchParams(search).get("id");

  const go = (path, scrollId) => {
    if (path === pathname + search) scrollTop(scrollId);
    else navigate(path);
  };

  const items = [
    { label: "Home", active: pathname === "/", icons: [IconHomeActive, IconHomeDeActive], onClick: () => go("/", "home-screen") },
    { label: "Search", active: pathname === "/search", icons: [IconSearchActive, IconSearchDeActive], onClick: () => go("/search", "list-all-user") },
    { label: "New post", active: false, icons: [IconPostDeActive, IconPostDeActive], onClick: () => openComposer() },
    { label: "Messages", active: pathname === "/message", icons: [IconMessageActive, IconMessageDeActive], onClick: () => navigate("/message"), badge: unreadCount },
    { label: "Profile", active: pathname === "/user" && (!viewing || viewing === userId), icons: [IconUserActive, IconUserDeActive], onClick: () => go("/user", "user-screen") },
  ];

  return (
    <WrapControlNav
      as="nav"
      aria-label="Main"
      $dark={styleApp.type === TYPE_STYLE_APP.DARK ? "true" : undefined}
      $tablet={isTablet ? "true" : undefined}
      $mobile={isMobile ? "true" : undefined}
      style={isMobile ? styleApp.navMenuStyle : undefined}
      className="group-nav"
    >
      <Flex align="center" justify="center" gap={1}>
        {items.map(({ label, active, icons: [Active, Inactive], onClick, badge }) => {
          const Icon = active ? Active : Inactive;
          return (
            <button
              key={label}
              type="button"
              className="btn-plain icon-nav press-active"
              aria-label={badge ? `${label}, ${badge} unread` : label}
              aria-current={active ? "page" : undefined}
              onClick={onClick}
            >
              <span className={`icon-un-read ${badge ? "show" : ""}`} aria-hidden="true">
                {badge || ""}
              </span>
              <Icon />
            </button>
          );
        })}
      </Flex>
    </WrapControlNav>
  );
}

function NavMenu() {
  const {
    styleApp: { navMenuStyle },
  } = useStyleApp();
  const { isMobile, isTablet } = useWindowSize();
  const { pathname } = useLocation();
  const navigate = useNavigate();

  return (
    <>
      {isMobile && <ControlMenu />}
      <WrapNavMenu
        as="header"
        style={navMenuStyle}
        $background={navMenuStyle.backgroundColor}
        $mobile={isMobile ? "true" : undefined}
        $tablet={isTablet ? "true" : undefined}
        className="none-copy"
      >
        <div className="group-nav-menu">
          <Flex align="center" justify="center" className="group-nav">
            <button
              type="button"
              aria-label="Home"
              className="btn-plain icon-logo cursor-pointer transition-03"
              onClick={() => (pathname === "/" ? scrollTop("home-screen") : navigate("/"))}
            >
              <IconLogo />
            </button>
          </Flex>

          {!isMobile && <ControlMenu />}

          {/* On phones the button floats over the bar, so the logo stays centred. */}
          {isMobile ? (
            <ButtonSettings />
          ) : (
            <Flex align="center" justify="center" className="group-nav">
              <ButtonSettings />
            </Flex>
          )}
        </div>
      </WrapNavMenu>
    </>
  );
}

export default NavMenu;
