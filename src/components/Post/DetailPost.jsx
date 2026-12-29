import { Flex } from "antd";
import { useState } from "react";
import { Link } from "react-router";
import PopoverCustom from "../../UI/PopoverCustom";
import { UserThumbnail } from "../../UI/UserThumbnail";
import { IconDash, IconHeartActive, IconHeartDeActive, IconMessageActive } from "../../assets/icons/icon";
import { RichText, formatTimeAgo, plural } from "../../lib/format";
import { useWindowSize } from "../../lib/hooks";
import { sized } from "../../lib/images";
import { useAuth } from "../../store/auth";
import { hidePost, toggleLike, usePosts } from "../../store/posts";
import { useIsOnline } from "../../store/presence";
import { useStyleApp } from "../../store/theme";
import { openComposer, previewImage } from "../../store/ui";
import { StyledMenuDetailPost, WrapDetailPost } from "./StyledPost";

function PostMenu({ postId, isAuthor, onDelete }) {
  const [open, setOpen] = useState(false);
  const items = [
    { label: "Hidden", action: () => hidePost(postId) },
    isAuthor && { label: "Edit", action: () => openComposer(postId) },
    isAuthor && { label: "Delete", critical: true, action: () => onDelete(postId) },
  ].filter(Boolean);

  const menu = (
    <StyledMenuDetailPost>
      {items.map((item, index) => (
        <div key={item.label}>
          {index > 0 && <hr className="boundary-line-item" />}
          <button
            type="button"
            className={`btn-plain item-menu transition-01 none-copy ${item.critical ? "critical" : ""}`}
            onClick={() => {
              setOpen(false);
              item.action();
            }}
          >
            {item.label}
          </button>
        </div>
      ))}
    </StyledMenuDetailPost>
  );

  return (
    <PopoverCustom open={open} onOpenChange={setOpen} placement="bottomRight" content={menu}>
      <button type="button" className="btn-plain icon-more-detail none-copy" aria-label="Post options" aria-expanded={open}>
        <IconDash />
      </button>
    </PopoverCustom>
  );
}

/** One post. Inside the comment dialog there is no menu and the comment button does nothing new. */
function DetailPost({ postId, onComment, onDelete }) {
  const post = usePosts((state) => state.byId[postId]);
  const userId = useAuth((state) => state.user?.id);
  const isOnline = useIsOnline(post?.author.id);
  const {
    styleApp: { type },
  } = useStyleApp();
  const { isMobile } = useWindowSize();
  if (!post) return null;

  const { author, description, image, likeCount, commentCount, liked, createdAt } = post;

  return (
    <WrapDetailPost as="article" type={type} $mobile={isMobile ? "true" : undefined}>
      <div className="header">
        <Link className="author-link" to={`/user?id=${author.id}`}>
          <div className="ava-user-conversation">
            <UserThumbnail avaUrl={author.avaUrl} />
            {isOnline && <span className="icon-online" title="Active now" />}
          </div>
          <div className="name">{author.username}</div>
        </Link>

        <Flex gap={10} justify="center" align="center">
          <time className="time-post" dateTime={createdAt}>
            {formatTimeAgo(createdAt)}
          </time>
          {onDelete && <PostMenu postId={postId} isAuthor={author.id === userId} onDelete={onDelete} />}
        </Flex>
      </div>

      <Flex gap={24}>
        <div className="line-left-post" />

        <Flex gap={8} vertical style={{ width: "100%", minWidth: 0 }}>
          <div className="description">
            <RichText text={description} />
          </div>

          {image && (
            <div className="image">
              <button type="button" className="btn-plain image-button press-active" aria-label="View picture full screen" onClick={() => previewImage(image.url)}>
                <img
                  loading="lazy"
                  decoding="async"
                  style={image.width > 0 && image.height > 0 ? { aspectRatio: image.width / image.height } : undefined}
                  draggable={false}
                  src={sized(image.url, 800)}
                  srcSet={image.url.includes("/image/upload/") ? `${sized(image.url, 480)} 480w, ${sized(image.url, 800)} 800w, ${sized(image.url, 1600)} 1600w` : undefined}
                  sizes="(max-width: 700px) 90vw, 32vw"
                  alt={`Picture posted by ${author.username}`}
                  className="img-post border-image-dashed cursor-pointer transition-02"
                />
              </button>
            </div>
          )}

          <Flex gap={16} className="none-copy">
            <button
              type="button"
              className={`btn-plain btn-like-comment press-active ${liked ? "liked" : ""}`}
              aria-label="Like"
              aria-pressed={liked}
              onClick={() => toggleLike(postId)}
            >
              {liked ? <IconHeartActive size={1.5} /> : <IconHeartDeActive size={1.5} />}
            </button>
            <button type="button" className="btn-plain btn-like-comment press-active" aria-label="Comments" onClick={() => onComment?.(postId)}>
              <IconMessageActive size={1.5} />
            </button>
          </Flex>

          <Flex gap={8}>
            {commentCount > 0 && (
              <button type="button" className="btn-plain count-reaction press-active transition-01" onClick={() => onComment?.(postId)}>
                {plural(commentCount, "comment")}
              </button>
            )}
            {commentCount > 0 && likeCount > 0 && <span className="count-reaction">&#x2022;</span>}
            {likeCount > 0 && <span className="count-reaction">{plural(likeCount, "like")}</span>}
          </Flex>
        </Flex>
      </Flex>
    </WrapDetailPost>
  );
}

export default DetailPost;
