import { DEFAULT_AVATAR, sized } from "../lib/images";

/** Decorative by default: the name is always written next to it. */
export const UserThumbnail = ({ avaUrl, size = 36, alt = "" }) => (
  <img
    className="avatar border-image-dashed"
    src={sized(avaUrl, size * 2, true) || DEFAULT_AVATAR}
    width={size}
    height={size}
    style={{ minWidth: size }}
    alt={alt}
    loading="lazy"
    decoding="async"
    draggable={false}
    onError={(e) => {
      if (!e.currentTarget.src.endsWith(DEFAULT_AVATAR)) e.currentTarget.src = DEFAULT_AVATAR;
    }}
  />
);
