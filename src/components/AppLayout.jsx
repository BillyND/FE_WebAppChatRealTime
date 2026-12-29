import { Suspense, lazy } from "react";
import { Outlet, useLocation } from "react-router";
import ImagePreview from "../UI/ImagePreview";
import { LoadBoundary } from "../UI/LoadBoundary";
import { ScreenFailed } from "../UI/ScreenFailed";
import { SpinnerLoading } from "../UI/SpinnerLoading";
import { useOnline } from "../lib/hooks";
import { notifyError } from "../lib/notify";
import { RealtimeHandler } from "../realtime/RealtimeHandler";
import { closeComposer, useUi } from "../store/ui";
import NavMenu from "./Home/NavMenu";

const ModalNewPost = lazy(() => import("./Post/ModalNewPost"));

const composerFailed = () => {
  closeComposer();
  notifyError("This couldn't be opened. Check your connection and try again.");
};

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
      <LoadBoundary key={pathname} fallback={<ScreenFailed />}>
        <Suspense fallback={<div className="screen-loading"><SpinnerLoading /></div>}>
          <Outlet />
        </Suspense>
      </LoadBoundary>
      {composer && (
        <LoadBoundary onFail={composerFailed}>
          <Suspense fallback={null}>
            <ModalNewPost postId={composer.postId} />
          </Suspense>
        </LoadBoundary>
      )}
      <ImagePreview />
      <ConnectionBanner />
      <RealtimeHandler />
    </>
  );
}

export default AppLayout;
