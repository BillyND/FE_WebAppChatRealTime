import styled from "styled-components";

export const WrapUserScreen = styled.div`
  overflow-x: hidden;
  height: 100dvh;
  padding-top: 70px !important;
  width: 100%;
  display: grid;
  align-content: start;
  gap: 16px;
  padding: ${(props) =>
    props.$mobile ? "0 0 90px" : props.$tablet ? "0 15% 90px" : "0 28% 90px"};

  .profile-name {
    font-size: 24px;
    font-weight: 500;
    margin: 0 0 4px;
    word-break: break-word;
  }

  .profile-small {
    font-size: 14px;
    overflow-wrap: anywhere;
  }

  .profile-about {
    white-space: pre-wrap;
  }

  .btn-create-new-post {
    display: block;
    min-height: 30px;
    border-radius: 8px;
    border: 0.1px solid #64646473;
    width: fit-content;
    margin: auto;
    padding: 0 16px !important;
  }

  .wrap-detail-user {
    .btn-edit-profile {
      width: 100%;
      text-align: center;
      height: 34px;
      border-radius: 8px;
      border: 0.1px solid #64646473;
    }
  }
`;

export const WrapEditProfile = styled.div`
  .label-input-avatar {
    border-radius: 50%;
    width: 70px;
  }

  .btn-done-edit {
    width: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    background-color: ${(p) => (p.$dark ? "#fff" : "#000000")};
    color: ${(p) => (p.$dark ? "#000000" : "#fff")};
    border-radius: 8px;
    height: 50px;
    overflow: hidden;

    &.loading {
      opacity: 0.5;
      cursor: no-drop;
    }

    .spinner-update-info {
      position: absolute;
      scale: 0.7;
      width: 40px;
      margin-left: 70px;
    }
  }

  .input-about-of-user {
    outline: none;
    border: none;
    background-color: transparent;
    color: ${(p) => (p.$dark ? "#fff" : "#000000")};
  }
`;
