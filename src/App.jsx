import { App as AntApp, ConfigProvider, theme } from "antd";
import { Suspense, lazy, useEffect } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router";
import { SpinnerLoading } from "./UI/SpinnerLoading";
import { StateMessage } from "./UI/StateMessage";
import { TYPE_STYLE_APP } from "./lib/constants";
import { useWindowSize } from "./lib/hooks";
import { NotifyBridge } from "./lib/notify";
import { loadSession, signOut, useAuth } from "./store/auth";
import { setAuthorSource } from "./store/posts";
import { useStyleApp } from "./store/theme";

// Each screen is its own download.
const AppLayout = lazy(() => import("./components/AppLayout"));
const AuthScreen = lazy(() => import("./components/Auth/AuthScreen"));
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
  if (error) return <StateMessage onRetry={() => location.reload()}>{error}</StateMessage>;
  return <Navigate to="/login" replace />;
}

/** Sign-in screens: someone already signed in goes home. */
function Public() {
  const user = useAuth((state) => state.user);
  return user ? <Navigate to="/" replace /> : <AuthScreen />;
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
    loadSession();
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = styleApp.type;
    root.style.colorScheme = styleApp.type;
    document.body.style.backgroundColor = styleApp.backgroundColor;
    document.body.style.color = styleApp.color;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", styleApp.backgroundColor);
  }, [styleApp]);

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
      <AntApp component={false} message={{ maxCount: 2 }}>
        <NotifyBridge />
        <div className={`App type-app-${styleApp.type} ${isMobile ? "" : "not-mobile"}`}>
        <BrowserRouter>
          <Suspense fallback={<SpinnerLoading />}>
            <Routes>
              <Route element={<Private />}>
                <Route index element={<HomeScreen />} />
                <Route path="search" element={<SearchScreen />} />
                <Route path="message" element={<MessageScreen />} />
                <Route path="user" element={<UserScreen />} />
                <Route path="*" element={<HomeScreen />} />
              </Route>
              <Route path="login" element={<Public />} />
              <Route path="register" element={<Public />} />
              <Route path="forgot-password" element={<Public />} />
              {/* A reset link works even where someone is signed in. */}
              <Route path="reset-password" element={<AuthScreen />} />
              <Route path="logout" element={<Logout />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
        </div>
      </AntApp>
    </ConfigProvider>
  );
}

export default App;
