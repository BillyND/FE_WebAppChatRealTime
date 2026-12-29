import { Flex } from "antd";
import { Link } from "react-router";
import { UserThumbnail } from "../../UI/UserThumbnail";
import { TYPE_STYLE_APP } from "../../lib/constants";
import { plural } from "../../lib/format";
import { useStyleApp } from "../../store/theme";
import { toggleFollow, useUsers } from "../../store/users";

function ItemPreviewUser({ userId }) {
  const user = useUsers((state) => state.byId[userId]);
  const {
    styleApp: { type },
  } = useStyleApp();
  if (!user) return null;
  const border = `1px solid ${type === TYPE_STYLE_APP.DARK ? "#323233" : "#D9D9D9"}`;

  return (
    <Flex vertical gap={12} className="none-copy">
      <hr className="gray ml-5" />
      <Flex justify="space-between" align="center" gap={12}>
        <Link className="user-link" to={`/user?id=${user.id}`}>
          <UserThumbnail avaUrl={user.avaUrl} />
          <Flex vertical gap={8} style={{ minWidth: 0 }}>
            <span className="user-namer">{user.username}</span>
            {user.about && <span className="user-about ellipsis">{user.about}</span>}
            <span className="count-follower">{plural(user.followerCount, "follower")}</span>
          </Flex>
        </Link>

        <button
          type="button"
          onClick={() => toggleFollow(user.id)}
          aria-pressed={user.isFollowing}
          style={{ border }}
          className={`btn-plain button-follow press-active ${user.isFollowing ? "following" : ""}`}
        >
          {user.isFollowing ? "Following" : "Follow"}
        </button>
      </Flex>
    </Flex>
  );
}

export default ItemPreviewUser;
