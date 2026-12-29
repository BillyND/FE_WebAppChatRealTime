import { Fragment, Suspense, lazy, useState } from "react";
import BaseModal from "../../UI/BaseModal";
import { LoadBoundary } from "../../UI/LoadBoundary";
import { SpinnerLoading } from "../../UI/SpinnerLoading";
import { StateMessage } from "../../UI/StateMessage";
import { useReach } from "../../lib/hooks";
import { notifyError } from "../../lib/notify";
import { deletePost, emptyFeed, loadFeed, usePosts } from "../../store/posts";
import DetailPost from "./DetailPost";
import { WrapListPost } from "./StyledPost";

const ModalCommentPost = lazy(() => import("./ModalCommentPost"));

function ListPost({ feedKey, empty }) {
  const feed = usePosts((state) => state.feeds[feedKey] || emptyFeed);
  const hidden = usePosts((state) => state.hidden);
  const [commenting, setCommenting] = useState(null);
  const [toDelete, setToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const more = useReach(() => loadFeed(feedKey, { more: true }), Boolean(feed.cursor) && feed.status === "ready");
  const ids = feed.ids.filter((id) => !hidden[id]);

  const confirmDelete = async () => {
    setDeleting(true);
    try {
      await deletePost(toDelete);
      setToDelete(null);
    } catch (error) {
      notifyError(error);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <WrapListPost>
      <div className="list-post-container">
        {ids.map((id) => (
          <Fragment key={id}>
            <hr className="gray" />
            <DetailPost postId={id} onComment={setCommenting} onDelete={setToDelete} />
          </Fragment>
        ))}
      </div>

      {!ids.length && feed.status === "ready" && !feed.cursor && (typeof empty === "string" ? <StateMessage>{empty}</StateMessage> : empty)}
      {feed.status === "error" && (
        <StateMessage onRetry={() => loadFeed(feedKey, { more: feed.ids.length > 0 })}>Could not load posts.</StateMessage>
      )}
      {(feed.status === "loading" || feed.status === "idle") && <SpinnerLoading />}
      <div ref={more} className="reach" />

      {commenting && (
        <LoadBoundary
          onFail={() => {
            setCommenting(null);
            notifyError("Comments couldn't be opened. Check your connection and try again.");
          }}
        >
          <Suspense fallback={null}>
            <ModalCommentPost postId={commenting} onClose={() => setCommenting(null)} />
          </Suspense>
        </LoadBoundary>
      )}
      <BaseModal className="modal-delete-post" title="Delete post?" open={Boolean(toDelete)} onCancel={() => setToDelete(null)} onOk={confirmDelete} loadingFooter={deleting}>
        Post will be permanently deleted. Do you agree?
      </BaseModal>
    </WrapListPost>
  );
}

export default ListPost;
