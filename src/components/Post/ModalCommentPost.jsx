import { useEffect, useRef, useState } from "react";
import BaseModal from "../../UI/BaseModal";
import { SpinnerLoading } from "../../UI/SpinnerLoading";
import { StateMessage } from "../../UI/StateMessage";
import { notifyError } from "../../lib/notify";
import { deleteComment, loadComments, usePosts } from "../../store/posts";
import { DetailComment } from "./DetailComment";
import DetailPost from "./DetailPost";
import { FooterComment } from "./FooterComment";

function ModalCommentPost({ postId, onClose }) {
  const post = usePosts((state) => state.byId[postId]);
  const comments = usePosts((state) => state.comments[postId]);
  const [toDelete, setToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const body = useRef(null);
  const { items = [], status = "loading", nextBefore } = comments || {};
  const newest = items.at(-1)?.clientId;
  const lastSeen = useRef(null);

  useEffect(() => {
    loadComments(postId);
  }, [postId]);

  // Follow a newly written comment, but do not jump when the list first appears.
  useEffect(() => {
    if (lastSeen.current && newest !== lastSeen.current) body.current?.scrollTo({ top: body.current.scrollHeight, behavior: "smooth" });
    lastSeen.current = newest;
  }, [newest]);

  const confirmDelete = async () => {
    setDeleting(true);
    try {
      await deleteComment(toDelete);
      setToDelete(null);
    } catch (error) {
      notifyError(error);
    } finally {
      setDeleting(false);
    }
  };

  if (!post) return null;

  return (
    <BaseModal open width={700} onCancel={onClose} title={`Post by ${post.author.username}`} footer={<FooterComment postId={postId} />} className="modal-comment-post" style={{ top: 20 }} bodyRef={body}>
      <DetailPost postId={postId} />
      <hr className="gray mt-3 mb-3" />

      <div className="list-comment mb-2">
        {nextBefore && (
          <button type="button" className="btn-plain load-older" onClick={() => loadComments(postId, { older: true })}>
            View previous comments
          </button>
        )}
        {items.map((comment) => (
          <DetailComment key={comment.clientId} comment={comment} onDelete={setToDelete} />
        ))}
        {!items.length && status === "ready" && <div className="box-no-comment pt-5 pb-5 text-center">No comments yet.</div>}
        {status === "error" && <StateMessage onRetry={() => loadComments(postId)}>Could not load comments.</StateMessage>}
      </div>
      {status === "loading" && <SpinnerLoading className="pb-3" />}

      <BaseModal className="modal-delete-comment" title="Delete comments?" open={Boolean(toDelete)} onCancel={() => setToDelete(null)} onOk={confirmDelete} loadingFooter={deleting}>
        Are you sure you want to delete this comment?
      </BaseModal>
    </BaseModal>
  );
}

export default ModalCommentPost;
