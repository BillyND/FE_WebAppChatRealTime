import { EyeInvisibleOutlined, EyeOutlined, LoadingOutlined } from "@ant-design/icons";
import { Input } from "antd";
import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { Logo } from "../../UI/Logo";
import { api } from "../../lib/api";
import { notifyError, notifySuccess } from "../../lib/notify";
import { signIn } from "../../store/auth";
import { WrapAuthScreen } from "./AuthScreenStyled";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const USERNAME = /^[A-Za-z0-9_]{1,15}$/;

const PAGES = {
  "/login": { title: "Sign in", button: "SIGN IN", other: ["/register", "Don't have an account yet? Register now!"] },
  "/register": { title: "Sign up", button: "SIGN UP", other: ["/login", "Already have an account? Log in now!"] },
  "/forgot-password": { title: "Forgot password", button: "SEND RESET LINK", other: ["/login", "Back to sign in"] },
  "/reset-password": { title: "New password", button: "SAVE PASSWORD", other: ["/login", "Back to sign in"] },
};

// antd already wraps the icon in a button; it only needs a name.
const passwordIcon = (visible) => {
  const Icon = visible ? EyeOutlined : EyeInvisibleOutlined;
  return <Icon className="password-eye" aria-label={visible ? "Hide password" : "Show password"} />;
};

function AuthForm({ path }) {
  const navigate = useNavigate();
  const { hash } = useLocation();
  const page = PAGES[path];
  const [values, setValues] = useState({ email: "", username: "", password: "" });
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState("");

  const field = (name) => ({
    name,
    value: values[name],
    onChange: (e) => setValues((now) => ({ ...now, [name]: e.target.value })),
  });

  const problem = () => {
    if (path !== "/reset-password" && !EMAIL.test(values.email.trim())) return "Please enter a valid email address.";
    if (path === "/register" && !USERNAME.test(values.username.trim())) {
      return "Username must be between 1 and 15 characters long and contain only letters (uppercase and lowercase), numbers, and underscores.";
    }
    if (path === "/login" && !values.password) return "Please enter your password.";
    if ((path === "/register" || path === "/reset-password") && values.password.length < 8) return "Password must be at least 8 characters.";
    return null;
  };

  const submit = async (event) => {
    event.preventDefault();
    if (loading) return;
    const invalid = problem();
    if (invalid) return notifyError(invalid);
    setLoading(true);
    const email = values.email.trim();
    try {
      if (path === "/login") {
        notifySuccess(await signIn(email, values.password));
        navigate("/", { replace: true });
      } else if (path === "/register") {
        const result = await api("/auth/register", { method: "POST", body: { email, username: values.username.trim(), password: values.password } });
        notifySuccess(result.message);
        navigate("/login");
      } else if (path === "/forgot-password") {
        setSent((await api("/auth/forgot-password", { method: "POST", body: { email } })).message);
      } else {
        const token = new URLSearchParams(hash.slice(1)).get("token") || "";
        const result = await api("/auth/reset-password", { method: "POST", body: { token, password: values.password } });
        notifySuccess(result.message);
        navigate("/login", { replace: true });
      }
    } catch (error) {
      notifyError(error);
    } finally {
      setLoading(false);
    }
  };

  return (
    <form className="login-content container text-center" onSubmit={submit} noValidate>
      <Logo size={56} className="login-logo" title="Social Connectify" />
      <h1 className="header-login">{page.title}</h1>
      <Link className="description-login" to={page.other[0]}>
        {page.other[1]}
      </Link>

      {sent ? (
        <p role="status">{sent}</p>
      ) : (
        <>
          {path !== "/reset-password" && (
            <Input {...field("email")} size="large" type="email" inputMode="email" autoComplete="email" aria-label="Email" placeholder="Email" className="input-login" autoFocus />
          )}
          {path === "/register" && <Input {...field("username")} size="large" autoComplete="username" aria-label="Username" placeholder="Username" className="input-login" />}
          {path !== "/forgot-password" && (
            <Input.Password
              {...field("password")}
              size="large"
              autoComplete={path === "/login" ? "current-password" : "new-password"}
              aria-label="Password"
              placeholder={path === "/reset-password" ? "New password" : "Password"}
              className="input-login password"
              iconRender={passwordIcon}
            />
          )}
          <button type="submit" className={`press-active button-auth ${loading ? "disable-btn" : ""}`} disabled={loading}>
            {page.button}
            {loading && <LoadingOutlined className="spinner-auth" />}
          </button>
          {path === "/login" && (
            <Link className="description-login" to="/forgot-password">
              Forgot password?
            </Link>
          )}
        </>
      )}
    </form>
  );
}

export default function AuthScreen() {
  const { pathname } = useLocation();
  const path = PAGES[pathname] ? pathname : "/login";
  return (
    <WrapAuthScreen>
      <main className="login-container">
        <AuthForm key={path} path={path} />
      </main>
    </WrapAuthScreen>
  );
}
