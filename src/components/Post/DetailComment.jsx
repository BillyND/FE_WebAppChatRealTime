import { DeleteOutlined, EditOutlined } from "@ant-design/icons";
import { useState } from "react";
import { Link } from "react-router";
import { UserThumbnail } from "../../UI/UserThumbnail";
import { RichText, formatTimeAgo } from "../../lib/format";
import { useAuth } from "../../store/auth";
import { editComment, sendComment } from "../../store/posts";
import { InputComment } from "./FooterComment";

export function DetailComment({ comment, onDelete }) {
  const userId = useAuth((state) => state.user?.id);
  const [draft, setDraft] = useState(null);
  const isOwner = userId === comment.author.id;
  const editing = draft !== null;
  const stored = !comment.pending && !comment.failed;

  return (
    <div className="comment-item">
      <UserThumbnail avaUrl={comment.author.avaUrl} size={32} />
      <div className="wrap-detail-comment" style={editing ? { flex: 1 } : { width: "fit-content" }}>
        <div className="comment-row">
          {isOwner && !editing && (
            <div className="control-comment none-copy">
              <button type="button" className="btn-plain control-delete" aria-label="Delete comment" disabled={comment.pending} onClick={() => onDelete(comment)}>
                <DeleteOutlined />
              </button>
              {stored && (
                <button type="button" className="btn-plain control-edit" aria-label="Edit comment" onClick={() => setDraft(comment.content)}>
                  <EditOutlined />
                </button>
              )}
            </div>
          )}
          <div className="detail-comment">
            {editing ? (
              <InputComment
                label="Edit comment"
                autoFocus
                value={draft}
                setValue={setDraft}
                onSubmit={() => {
                  setDraft(null);
                  if (draft.trim() !== comment.content) editComment(comment, draft.trim());
                }}
                subControl={
                  <button type="button" className="btn-plain cancel-edit-comment" onClick={() => setDraft(null)}>
                    Cancel
                  </button>
                }
              />
            ) : (
              <>
                <Link className="owner-name" to={`/user?id=${comment.author.id}`}>
                  {comment.author.username}
                </Link>
                <div className="comment-text">
                  <RichText text={comment.content} />
                </div>
              </>
            )}
          </div>
          <span className="sub-content-comment px-2" hidden={editing}>
            {comment.pending ? (
              "Writing ..."
            ) : comment.failed ? (
              <button type="button" className="btn-plain retry" onClick={() => sendComment(comment.postId, comment.content, comment.clientId)}>
                Failed. Retry
              </button>
            ) : (
              formatTimeAgo(comment.createdAt)
            )}
          </span>
        </div>
      </div>
    </div>
  );
}
