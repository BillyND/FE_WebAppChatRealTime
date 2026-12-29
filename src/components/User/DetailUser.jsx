import { Flex } from "antd";
import { useState } from "react";
import { useNavigate } from "react-router";
import { UserThumbnail } from "../../UI/UserThumbnail";
import { initialsAvatar } from "../../lib/avatar";
import { TYPE_STYLE_APP } from "../../lib/constants";
import { plural } from "../../lib/format";
import { useWindowSize } from "../../lib/hooks";
import { useStyleApp } from "../../store/theme";
import { previewImage } from "../../store/ui";
import { toggleFollow } from "../../store/users";
import EditProfileModal from "./EditProfileModal";
import InfoUserModal from "./InfoUserModal";

function DetailUser({ user, isMe }) {
  const navigate = useNavigate();
  const { isMobile } = useWindowSize();
  const {
    styleApp: { type },
  } = useStyleApp();
  const [showInfo, setShowInfo] = useState(false);
  const [editing, setEditing] = useState(false);
  const { id, username, avaUrl, email, about, followerCount, isFollowing } = user;
  const solid = type === TYPE_STYLE_APP.DARK ? { background: "#fff", color: "#000" } : { background: "#000", color: "#fff" };

  return (
    <Flex vertical gap={16} className="wrap-detail-user px-3 pt-3">
      <Flex justify="space-between" align="center" gap={24}>
        <Flex vertical style={{ minWidth: 0 }}>
          <h1 className="profile-name">
            <button type="button" className="btn-plain" onClick={() => setShowInfo(true)}>
              {username}
            </button>
          </h1>
          {email && <span className="profile-small">{email}</span>}
        </Flex>
        <button type="button" className="btn-plain press-active" aria-label="View picture full screen" onClick={() => previewImage(avaUrl || initialsAvatar(id, username))}>
          <UserThumbnail user={user} size={isMobile ? 64 : 84} />
        </button>
      </Flex>
      {about && <span className="profile-small profile-about">{about}</span>}
      <span className="count-follower none-copy">{plural(followerCount, "follower")}</span>

      {isMe ? (
        <button type="button" onClick={() => setEditing(true)} className="btn-plain btn-edit-profile press-active none-copy">
          Edit profile
        </button>
      ) : (
        <Flex gap={16} className="none-copy">
          <button type="button" className="btn-plain btn-edit-profile press-active" style={isFollowing ? undefined : solid} aria-pressed={isFollowing} onClick={() => toggleFollow(id)}>
            {isFollowing ? "Following" : "Follow"}
          </button>
          <button type="button" className="btn-plain btn-edit-profile press-active" onClick={() => navigate(`/message?receiverId=${id}`)}>
            Message
          </button>
        </Flex>
      )}

      {showInfo && <InfoUserModal user={user} onClose={() => setShowInfo(false)} />}
      {editing && <EditProfileModal onClose={() => setEditing(false)} />}
    </Flex>
  );
}

export default DetailUser;
