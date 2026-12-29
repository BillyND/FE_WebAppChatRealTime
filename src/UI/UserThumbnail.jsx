import { initialsAvatar } from "../lib/avatar";
import { sized } from "../lib/images";

/**
 * A person's picture, or their initial. `src` overrides it (a preview not yet saved).
 * Decorative by default: the name is always written next to it.
 */
export const UserThumbnail = ({ user, src, size = 36, alt = "" }) => {
  const fallback = initialsAvatar(user?.id, user?.username);
  return (
    <img
      className="avatar border-image-dashed"
      src={src || sized(user?.avaUrl, size * 2, true) || fallback}
      width={size}
      height={size}
      style={{ minWidth: size }}
      alt={alt}
      loading="lazy"
      decoding="async"
      draggable={false}
      onError={(e) => {
        if (e.currentTarget.src !== fallback) e.currentTarget.src = fallback;
      }}
    />
  );
};
