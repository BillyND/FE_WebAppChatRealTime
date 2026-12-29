// Clerk's provider plus the bridge between a Clerk sign-in and this app's own session cookie.
import { ClerkFailed, ClerkProvider, SignIn, SignUp, useAuth as useClerkAuth, useClerk } from "@clerk/react";
import { useEffect, useRef } from "react";
import { useNavigate } from "react-router";
import { Logo } from "../../UI/Logo";
import { SpinnerLoading } from "../../UI/SpinnerLoading";
import { api } from "../../lib/api";
import { CLERK_KEY } from "../../lib/auth-config";
import { TYPE_STYLE_APP } from "../../lib/constants";
import { forget, leave, setSignInProvider, useAuth } from "../../store/auth";
import { useStyleApp } from "../../store/theme";
import { WrapAuthScreen } from "./AuthScreenStyled";

/** Our cookie lasts 5 minutes; it is renewed well before that. */
const RENEW_EVERY = 2 * 60_000;

function appearance(dark) {
  return {
    variables: {
      colorPrimary: dark ? "#f3f5f7" : "#111111",
      colorPrimaryForeground: dark ? "#111111" : "#ffffff",
      colorBackground: dark ? "#181818" : "#ffffff",
      colorForeground: dark ? "#f3f5f7" : "#111111",
      colorMutedForeground: dark ? "#9b9b9b" : "#666666",
      colorInput: dark ? "#101010" : "#ffffff",
      colorInputForeground: dark ? "#f3f5f7" : "#111111",
      colorNeutral: dark ? "#ffffff" : "#000000",
      borderRadius: "12px",
      fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Ubuntu, sans-serif",
    },
    // Our own mark sits above the card.
    options: { logoPlacement: "none" },
  };
}

/** Trades the current Clerk token for our cookie. true: done, false: not signed in, null: try later. */
async function exchange(getToken) {
  let token;
  try {
    token = await getToken();
  } catch {
    return null;
  }
  if (!token) return false;
  const { user } = await api("/auth/clerk", { method: "POST", body: { token } });
  const before = useAuth.getState().user;
  // Another account took over this browser: drop everything the previous one had loaded.
  if (before && before.id !== user.id) return location.reload();
  useAuth.getState().setUser(user);
  return true;
}

function ClerkSession() {
  const { isLoaded, isSignedIn, getToken, userId } = useClerkAuth();
  const clerk = useClerk();
  const latest = useRef({ getToken, clerk });
  useEffect(() => {
    latest.current = { getToken, clerk };
  });

  useEffect(() => {
    if (!isLoaded) return;
    if (!isSignedIn) {
      setSignInProvider(null);
      // Signed out elsewhere, or the Clerk session was ended: end ours too.
      if (useAuth.getState().user) {
        api("/auth/logout", { method: "POST", body: {} })
          .catch(() => {})
          .finally(leave);
      } else {
        forget();
      }
      return;
    }

    let renewedAt = 0;
    const renew = async () => {
      try {
        const done = await exchange(latest.current.getToken);
        if (done) renewedAt = Date.now();
        return done;
      } catch (error) {
        // Refused for a reason the person has to act on (for example an unverified e-mail).
        if (!useAuth.getState().user) useAuth.setState({ checking: false, error: error.message });
        return error.status === 401 ? false : null;
      }
    };
    setSignInProvider({ refresh: renew, signOut: () => latest.current.clerk.signOut() });
    useAuth.setState({ checking: true, error: null });
    renew();

    const tick = () => document.visibilityState === "visible" && Date.now() - renewedAt >= RENEW_EVERY && renew();
    const timer = setInterval(tick, 30_000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [isLoaded, isSignedIn, userId]);

  return null;
}

/** Clerk's script could not be loaded: say so rather than waiting forever. */
function Unreachable() {
  useEffect(() => {
    useAuth.setState({ checking: false, error: "The sign-in service could not be reached. Check your connection and try again." });
  }, []);
  return null;
}

export default function ClerkRoot({ children }) {
  const navigate = useNavigate();
  const { styleApp } = useStyleApp();

  const move = (to, replace) => {
    const url = new URL(to, location.origin);
    if (url.origin !== location.origin) return location.assign(url);
    navigate(url.pathname + url.search + url.hash, { replace });
  };

  return (
    <ClerkProvider
      publishableKey={CLERK_KEY}
      routerPush={(to) => move(to, false)}
      routerReplace={(to) => move(to, true)}
      signInUrl="/login"
      signInFallbackRedirectUrl="/"
      signUpFallbackRedirectUrl="/"
      afterSignOutUrl="/login"
      appearance={appearance(styleApp.type === TYPE_STYLE_APP.DARK)}
      telemetry={false}
    >
      <ClerkSession />
      <ClerkFailed>
        <Unreachable />
      </ClerkFailed>
      {children}
    </ClerkProvider>
  );
}

function Panel() {
  const clerk = useClerk();
  const { isSignedIn } = useClerkAuth();
  const error = useAuth((state) => state.error);

  if (!error) return <SpinnerLoading />;
  return (
    <div className="panel-card" role="alert">
      <p>{error}</p>
      <button type="button" className="btn-plain panel-button press-active" onClick={() => location.reload()}>
        Try again
      </button>
      {isSignedIn && (
        <button type="button" className="btn-plain panel-button press-active" onClick={() => clerk.signOut({ redirectUrl: "/login" })}>
          Sign out
        </button>
      )}
    </div>
  );
}

/** Clerk's own sign-in (which also covers new people and forgotten passwords) and sign-up. */
export function ClerkScreen({ screen }) {
  const { isLoaded, isSignedIn } = useClerkAuth();
  const error = useAuth((state) => state.error);

  return (
    <WrapAuthScreen>
      <main className="login-container">
        <div className="sign-in-panel">
          <Logo size={56} title="Social Connectify" />
          <h1>Social Connectify</h1>
          <p>Used it before? Continue with the same e-mail to get your posts, messages and followers back.</p>
          {!isLoaded || isSignedIn || error ? (
            <Panel />
          ) : screen === "sign-up" ? (
            <SignUp routing="path" path="/register" signInUrl="/login" />
          ) : (
            <SignIn routing="path" path="/login" withSignUp />
          )}
        </div>
      </main>
    </WrapAuthScreen>
  );
}
