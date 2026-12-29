import { ConfigProvider, theme } from "antd";
import { Suspense, lazy, useEffect } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router";
import { LoadBoundary } from "./UI/LoadBoundary";
import { ScreenFailed } from "./UI/ScreenFailed";
import { SpinnerLoading } from "./UI/SpinnerLoading";
import { StateMessage } from "./UI/StateMessage";
import { CLERK_KEY, USES_CLERK } from "./lib/auth-config";
import { TYPE_STYLE_APP } from "./lib/constants";
import { useWindowSize } from "./lib/hooks";
import { NotifyBridge } from "./lib/notify";
import { loadSession, signOut, useAuth } from "./store/auth";
import { setAuthorSource } from "./store/posts";
import { useStyleApp } from "./store/theme";

// Each screen is its own download.
const AppLayout = lazy(() => import("./components/AppLayout"));
const AuthScreen = lazy(() => import("./components/Auth/AuthScreen"));
// Clerk's code is only downloaded when Clerk is the one signing people in.
const ClerkRoot = lazy(() => import("./components/Auth/ClerkRoot"));
const ClerkScreen = lazy(() => import("./components/Auth/ClerkRoot").then((module) => ({ default: module.ClerkScreen })));
const HomeScreen = lazy(() => import("./components/Home/HomeScreen"));
const SearchScreen = lazy(() => import("./components/Search/SearchScreen"));
const MessageScreen = lazy(() => import("./components/Message/MessageScreen"));
const UserScreen = lazy(() => import("./components/User/UserScreen"));

setAuthorSource(() => {
  const { user } = useAuth.getState();
  return user && { id: user.id, username: user.username, avaUrl: user.avaUrl };
});

/** Screens that need an account. */
function Private() {
  const user = useAuth((state) => state.user);
  const checking = useAuth((state) => state.checking);
  const error = useAuth((state) => state.error);
  if (user) return <AppLayout />;
  if (checking) return <SpinnerLoading />;
  // With Clerk, the sign-in screen explains the problem and offers to sign out of that account.
  if (error && !USES_CLERK) return <StateMessage onRetry={() => location.reload()}>{error}</StateMessage>;
  return <Navigate to="/login" replace />;
}

/** Sign-in screens: someone already signed in goes home. */
function Public({ screen }) {
  const user = useAuth((state) => state.user);
  if (user) return <Navigate to="/" replace />;
  return USES_CLERK ? <ClerkScreen screen={screen} /> : <AuthScreen />;
}

/** With Clerk, everything lives inside its provider. */
function SignInProvider({ children }) {
  return USES_CLERK ? <ClerkRoot>{children}</ClerkRoot> : children;
}

function Logout() {
  useEffect(() => {
    signOut().catch(() => location.replace("/"));
  }, []);
  return <SpinnerLoading />;
}

function App() {
  const { styleApp } = useStyleApp();
  const { isMobile } = useWindowSize();
  const dark = styleApp.type === TYPE_STYLE_APP.DARK;

  useEffect(() => {
    if (!USES_CLERK || CLERK_KEY) loadSession();
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = styleApp.type;
    root.style.colorScheme = styleApp.type;
    document.body.style.backgroundColor = styleApp.backgroundColor;
    document.body.style.color = styleApp.color;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", styleApp.backgroundColor);
  }, [styleApp]);

  // A clear message instead of a blank page when the deployment lacks its sign-in key.
  if (USES_CLERK && !CLERK_KEY) {
    return (
      <StateMessage>
        Sign-in is not set up: add VITE_CLERK_PUBLISHABLE_KEY and CLERK_SECRET_KEY to the deployment, then deploy again.
      </StateMessage>
    );
  }

  return (
    <ConfigProvider
      theme={{
        algorithm: dark ? theme.darkAlgorithm : theme.defaultAlgorithm,
        token: {
          fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Ubuntu, sans-serif",
          colorPrimary: dark ? "#d9d9d9" : "#1f1f1f",
          colorBgElevated: styleApp.backgroundModalColor,
          borderRadius: 10,
        },
      }}
    >
      <NotifyBridge />
      <div className={`App type-app-${styleApp.type} ${isMobile ? "" : "not-mobile"}`}>
        <BrowserRouter>
          <LoadBoundary fallback={<ScreenFailed />}>
            <Suspense fallback={<SpinnerLoading />}>
              <SignInProvider>
                <Routes>
                  <Route element={<Private />}>
                    <Route index element={<HomeScreen />} />
                    <Route path="search" element={<SearchScreen />} />
                    <Route path="message" element={<MessageScreen />} />
                    <Route path="user" element={<UserScreen />} />
                    <Route path="*" element={<HomeScreen />} />
                  </Route>
                  {/* Clerk keeps its own steps (code entry, new password...) below these paths. */}
                  <Route path="login/*" element={<Public screen="sign-in" />} />
                  <Route path="register/*" element={<Public screen="sign-up" />} />
                  <Route path="forgot-password" element={<Navigate to="/login" replace />} />
                  <Route path="logout" element={<Logout />} />
                </Routes>
              </SignInProvider>
            </Suspense>
          </LoadBoundary>
        </BrowserRouter>
      </div>
    </ConfigProvider>
  );
}

export default App;
