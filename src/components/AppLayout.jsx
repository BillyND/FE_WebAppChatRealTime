import { Component, Suspense, lazy } from "react";
import { Outlet, useLocation } from "react-router";
import ImagePreview from "../UI/ImagePreview";
import { SpinnerLoading } from "../UI/SpinnerLoading";
import { StateMessage } from "../UI/StateMessage";
import { useOnline } from "../lib/hooks";
import { RealtimeHandler } from "../realtime/RealtimeHandler";
import { useUi } from "../store/ui";
import NavMenu from "./Home/NavMenu";

const ModalNewPost = lazy(() => import("./Post/ModalNewPost"));

/** A broken screen (for example a download that failed) must not blank the whole app. */
class ScreenBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div style={{ paddingTop: 100 }}>
        <StateMessage onRetry={() => location.reload()}>Something went wrong on this screen.</StateMessage>
      </div>
    );
  }
}

function ConnectionBanner() {
  const online = useOnline();
  const live = useUi((state) => state.live);
  const text = !online ? "You're offline. Changes can't be saved right now." : live === "connecting" ? "Reconnecting…" : null;
  return (
    <div className={`connection-banner ${text ? "show" : ""}`} role="status">
      {text}
    </div>
  );
}

function AppLayout() {
  const composer = useUi((state) => state.composer);
  const { pathname } = useLocation();

  return (
    <>
      <NavMenu />
      <ScreenBoundary key={pathname}>
        <Suspense fallback={<div className="screen-loading"><SpinnerLoading /></div>}>
          <Outlet />
        </Suspense>
      </ScreenBoundary>
      <Suspense fallback={null}>{composer && <ModalNewPost postId={composer.postId} />}</Suspense>
      <ImagePreview />
      <ConnectionBanner />
      <RealtimeHandler />
    </>
  );
}

export default AppLayout;
