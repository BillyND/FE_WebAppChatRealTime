import { styleLight } from "../../lib/constants";
import styled from "styled-components";

export const WrapMessageScreen = styled.div`
  height: 100dvh;
  padding-top: 70px !important;
  font-weight: 400 !important;
  display: grid;
  grid-template-columns: ${(p) => (p.$mobile ? "100%" : "350px minmax(0, 1fr)")};

  .wrap-all-conversations {
    height: ${(p) =>
      p.$mobile ? "calc(100dvh - 136px)" : "calc(100dvh - 70px)"};
    width: ${(p) => (p.$mobile ? "100vw" : undefined)};
    border-inline-end: 1.5px solid #80808033;
  }

  .wrap-detail-conversation {
    height: ${(p) => (p.$mobile ? "100dvh" : "calc(100dvh - 70px)")};
    width: ${(p) => (p.$mobile ? "100vw" : undefined)};
    top: 0;
    position: ${(p) => (p.$mobile ? "fixed" : "static")};
    z-index: ${(p) => (p.$mobile ? "99" : undefined)};
    background-color: ${(p) => (p.$dark ? "#101010" : "#FFFFFF")};

    .btn-view-profile {
      border-radius: 16px;
      border: none;
      outline: none;
      padding: 6px 16px;
      font-weight: bold;
      color: ${(p) => (p.$dark ? "#fff" : "#000000")};
      background-color: #88888838;

      &:hover {
        text-decoration: none;
      }
    }

    .message-column {
      display: flex;
      flex-direction: column;
      padding-bottom: 4px;
    }

    .chat-intro {
      flex-shrink: 0;
    }

    .user-email {
      color: gray;
    }

    .content-conversation {
      display: flex;
      flex-direction: column-reverse;
      overflow-y: auto;
      overflow-x: hidden;
      flex: 1;
      min-height: 0;
    }

    .icon-back-conversation {
      padding: 6px;
      border-radius: 8px;
      font-size: 16px;
      font-weight: 700;
      transition: 0.2s;
      position: relative;

      .icon-un-read {
        left: -10px;
        top: -10px;
      }

      &:hover {
        background: #8080805c;
      }
    }
  }

  .footer-conversation {
    position: relative;

    .composer {
      padding-bottom: max(1rem, env(safe-area-inset-bottom)) !important;
    }

    .disable-pick-img {
      opacity: 0.5;
      cursor: no-drop;

      &::active {
        scale: 1 !important;
      }
    }

    .icon-back-first-message {
      position: absolute;
      border-radius: 40px;
      left: calc(50% - 15px);
      padding: 2px;
      top: 0;
      opacity: 0;
      pointer-events: none;
      padding: 5px;
      width: 34px;
      height: 34px;
      background-color: ${styleLight.backgroundColor};
      border: 0.1px dashed gray;
      &.show-back-first {
        top: -60px;
        opacity: 1;
        pointer-events: auto;
      }

      &.is-dark {
        background-color: #2d2d2d;
      }
    }

    .icon-show-more-option {
      scale: 1.6;
      padding: 8px;
      cursor: pointer;
      transition: 0.2s;

      &:active {
        scale: 1.4;
      }
    }

    .input-comment {
      background-color: ${(p) => (p.$dark ? "#3a3b3c" : "#adadad4f")};
      color: ${(p) => (p.$dark ? "#fff" : "#000000")};
    }

    .button-send:hover {
      background-color: ${(p) =>
        p.$dark ? "rgb(56, 56, 56)" : "#3838381c"};
    }
  }

  .wrap-message.sender {
    .time-message {
      left: -55px !important;
    }
  }

  .time-message {
    color: #fff;
    position: absolute;
    right: -55px;
    width: 50px;
    top: 50%;
    transform: translateY(-50%);
    border-radius: 8px;
    padding: 4px;
    transition: 0.5s;
    opacity: 0;
    pointer-events: none;
    font-size: 12px;
    box-shadow: rgba(149, 157, 165, 0.2) 0px 8px 24px;
    text-align: center;
  }

  .wrap-message {
    border-radius: 18px;
    max-width: 70%;
    min-width: 0;
    overflow-wrap: anywhere;
    position: relative;
    * {
      transition: 0.2s;
    }

    &.img-message {
      max-width: 250px;
    }

    &.text-message {
      background-color: ${(p) => (p.$dark ? "#2d2d2d" : "#efefef")};
      padding: 6px 12px;
    }

    &.sender {
      color: #fff;
      border-top-right-radius: 6px;
      border-bottom-right-radius: 6px;

      &.start {
        border-bottom-right-radius: 18px;
      }

      &.end {
        border-top-right-radius: 18px;
      }
    }

    &.receiver {
      border-top-left-radius: 6px;
      border-bottom-left-radius: 6px;

      &.start {
        border-bottom-left-radius: 18px;
      }

      &.end {
        border-top-left-radius: 18px;
      }
    }

    &:hover {
      .time-message {
        opacity: 1;
      }
    }
  }

  .wrap-message-typing {
    width: fit-content;
    height: 35px;
    border-radius: 18px !important;
  }

  .icon-load-send-message {
    color: gray;
  }
`;

export const WrapSearchUser = styled.div`
  position: relative;

  .search-conversation {
    height: 40px;
    border-radius: 8px;
    padding: 8px;
    padding-right: 34px;
    outline: none;
    border: none;
    color: ${(props) => (props.$dark ? "#fff" : "black")};
    background-color: ${(props) =>
      props.$dark ? "#2d2d2d" : "#ededed"};

    &::placeholder {
      color: gray;
    }
  }

  .suffix-input-search {
    position: absolute;
    right: 16px;
    top: 19px;
    width: 20px;
    height: 20px;
    background-color: #b8b8b8;
    border-radius: 50%;
    display: flex;
    justify-content: center;
    align-items: center;
    svg {
      fill: ${(props) => (props.$dark ? "#000000" : "#fff")};
    }
  }
`;

export const WrapListConversation = styled.div`
  display: flex;
  flex-direction: column;
  gap: 12px;
  overflow-y: scroll;

  .icon-un-read {
    width: 10px;
    min-height: 10px;
    height: 10px;
  }

  .state-message {
    padding-top: 16px;
  }

  .item-preview-conversation {
    display: flex;
    gap: 8px;
    width: 100%;
    flex-shrink: 0;
    border-radius: 12px;
    cursor: pointer;
    position: relative;

    &:hover {
      background-color: #80808014;
    }

    &.selected {
      background-color: #80808026;
    }

    .info-last-message {
      color: gray;
    }

    .conversation-text {
      min-width: 0;
      flex: 1;
    }

    .un-read {
      font-weight: 700;
      color: ${(p) => (p.$dark ? "#DADDE1" : "#000000")} !important;
    }

    .read {
      color: gray !important;
      font-weight: 400 !important;
    }

    .content-last-message,
    .time-last-message {
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
      min-width: 0;
      font-size: 13px;
      font-weight: 400;
    }
  }

  .warning-no-conversation {
    color: gray;
  }

  .item-user {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    border-radius: 12px;

    &:hover {
      background-color: #80808026;
    }

    .user-email {
      color: gray;
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
      max-width: 250px;
    }

    .user-name {
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
      max-width: 250px;
    }
  }
`;

export const WrapBoxStyleConversation = styled.div`
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  padding: 0;
  overflow-y: hidden !important;

  .item-style-conversation {
    width: 60px;
    height: 60px;
    border-radius: 0.6rem;
    user-select: none;
    min-width: 50px;
    display: flex;
    align-items: center;
    justify-content: center;
  }
`;
