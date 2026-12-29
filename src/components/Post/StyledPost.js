import styled from "styled-components";
import { TYPE_STYLE_APP } from "../../lib/constants";

export const WrapModalNewPost = styled.div`
  .loading-create-post {
    z-index: 9999999 !important;
    background-color: #2425264d;
    position: fixed;
    display: flex;
    justify-content: center;
    font-size: 40px;
    border-radius: 8px;
    overflow: hidden !important;
    width: 100%;
    height: 100%;
    inset: 0;
    padding-bottom: 100px;
  }

  .image-preview {
    margin: 12px 0 !important;
    min-height: 150px;
    display: flex;
    justify-content: center;
    background-color: ${(p) =>
      p.$type === TYPE_STYLE_APP.DARK ? "#72727217" : "#e9e9e9"};
    border-radius: 8px;
    margin: auto;
    padding: 16px;
    position: relative;
    align-items: center;
    position: relative;
    color: gray;
    .icon-clear-image {
      position: absolute;
    }

    img {
      min-width: 100px;
      max-width: 200px;
      max-height: 200px;
      border: 0.1px solid #313131;
      border-radius: 8px;
    }

    .icon-clear-image {
      position: absolute;
      top: 16px;
      right: 16px;
      font-size: 30px;
      cursor: pointer;
      color: rgb(183, 183, 183);

      &:hover {
        color: #fff !important;
      }
    }

    .loading-upload-image {
      position: absolute;
      width: 100%;
      height: 100%;
      display: flex;
      justify-content: center;
      align-items: center;
      font-size: 32px;
      background-color: #d8d8d89c;
      border-radius: 8px;
      color: black;
    }
  }

  .container-upload-image {
    display: flex;
    justify-content: flex-end;
    height: fit-content;
    align-items: center;
    font-size: 16px;
    gap: 8px;
    opacity: 0.6;
    transition: 0.2s;
    cursor: pointer;
    margin: 0 !important;
    color: inherit;

    &:hover {
      opacity: 1;
    }
  }

  .input-content-post {
    width: 100%;
    background-color: transparent;
    border: none;
    outline: none;
    resize: none;
    color: inherit;
    height: 200px;
    font-size: 16px;

    &::placeholder {
      color: rgb(141, 141, 141);
    }
  }
`;

export const WrapCreateNewPost = styled.div`
  .button-post {
    border: none;
    padding: 6px 16px !important;
    border-radius: 250px;
    font-weight: 500;
    background-color: #9191912b;
  }

  .placeholder-create-post {
    flex: 1;
    text-align: left;
    cursor: text;
    color: var(--muted);
    height: 100%;
  }
`;

export const WrapDetailPost = styled.div`
  width: 100%;
  border-radius: 8px;
  gap: 8px;
  display: grid;
  padding: ${(p) => (p.$mobile ? "0 12px" : "0")};

  .header {
    display: flex;
    justify-content: space-between;
    align-items: center;

    .icon-delete {
      cursor: pointer;
      font-size: 20px;
      color: gray;

      &:hover {
        color: #fff;
      }
    }
  }

  .time-post {
    white-space: nowrap;
  }

  .image {
    .image-button {
      width: 100%;
    }

    .img-post {
      height: auto;
      border-radius: 8px;
      max-width: 100%;
      width: ${(p) => (p.$mobile ? "100%" : "70%")};
    }
  }

  .btn-like-comment {
    transition: 0.2s;
    width: 36px;
    height: 36px;
    border-radius: 50%;
    cursor: pointer;
    padding: 2px;
  }

  .btn-like-comment:hover {
    background-color: #9f9f9f3b;
  }

  .liked {
    color: #0068ff;
  }

  .button-list-liker-post {
    width: fit-content;
    padding-right: 8px;
  }

  .line-left-post {
    background-color: #7777773b;
    width: 1px;
    height: 100%;
    margin-left: 16px;
    border-radius: 200px;
  }

  .name {
    font-weight: 600;
  }

  .time-post {
    color: var(--muted);
  }

  .count-reaction {
    font-size: 14px;
    color: var(--muted);
  }
`;

export const StyledMenuDetailPost = styled.div`
  min-width: 150px;
  display: grid;
  font-weight: 500;

  .item-menu {
    height: 40px;
    display: flex;
    align-items: center;
    padding: 12px;
    cursor: pointer;
    border-radius: 10px;

    &.critical {
      color: red;
    }

    &:active {
      background-color: #b3b3b324;
    }
  }

  .boundary-line-item {
    background-color: #7777774a;
    margin: 0;
  }
`;

export const WrapListPost = styled.div`
  .list-post-container {
    display: grid;
    gap: 12px;
  }
`;
