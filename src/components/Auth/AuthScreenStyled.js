import styled from "styled-components";

export const WrapAuthScreen = styled.div`
  min-height: 100dvh;
  background-color: #1b1530;
  background-image: url("/auth-bg.webp");
  background-repeat: no-repeat;
  background-size: cover;
  background-position: center;
  color: #fff;

  .login-logo {
    justify-self: center;
  }

  .login-container {
    padding: 14vh 0 40px;
    display: grid;

    .login-content {
      display: grid;
      gap: 20px;
      max-width: 600px;
      padding-bottom: 60px;

      .header-login {
        font-size: 34px;
        margin-bottom: 8px;
      }

      .description-login {
        color: #fff;
        font-weight: 300;
        justify-self: center;

        &:hover {
          color: #fff;
          text-decoration: underline;
        }
      }

      .input-login {
        width: 100%;
        height: 50px;
        border: none;
        border-radius: 30px;
        padding: 0 20px;
        background: #fff;
        color: #000;

        input {
          color: #000;
          background: #fff;
        }

        &::placeholder,
        input::placeholder {
          color: #767676;
        }
      }

      .password-eye {
        color: #555;
        font-size: 18px;
      }

      .button-auth {
        display: flex;
        gap: 12px;
        align-items: center;
        justify-content: center;
        color: #3b2416;
        font-weight: 500;
        background-color: #e8ba9e;
        height: 50px;
        border: none;
        border-radius: 30px;
        transition: box-shadow 0.3s, transform 0.3s;

        &:hover {
          background-color: #f3cfb8;
        }

        &.disable-btn {
          opacity: 0.9;
          background-color: #b9a293;
          cursor: progress;
        }
      }
    }
  }
`;
