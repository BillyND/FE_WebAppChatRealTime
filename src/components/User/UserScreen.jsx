import { Flex } from "antd";
import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { SpinnerLoading } from "../../UI/SpinnerLoading";
import { StateMessage } from "../../UI/StateMessage";
import { useWindowSize } from "../../lib/hooks";
import { useAuth } from "../../store/auth";
import { loadFeed } from "../../store/posts";
import { openComposer } from "../../store/ui";
import { loadUser, useUsers } from "../../store/users";
import ListPost from "../Post/ListPost";
import DetailUser from "./DetailUser";
import { WrapUserScreen } from "./UserScreenStyled";

function Profile({ userId, isMe }) {
  const user = useUsers((state) => state.byId[userId]);
  const [error, setError] = useState(null);

  const load = useCallback(() => {
    setError(null);
    loadUser(userId).catch(setError);
  }, [userId]);

  useEffect(() => {
    load();
    loadFeed(userId);
  }, [load, userId]);

  if (error) {
    return error.status === 404 ? (
      <StateMessage>This person does not exist.</StateMessage>
    ) : (
      <StateMessage onRetry={load}>Could not load this profile.</StateMessage>
    );
  }
  // createdAt only comes with the full profile.
  if (!user?.createdAt) return <SpinnerLoading />;

  return (
    <>
      <DetailUser user={user} isMe={isMe} />
      <ListPost
        feedKey={userId}
        empty={
          <>
            <hr className="gray" />
            {isMe ? (
              <button type="button" onClick={() => openComposer()} className="btn-plain btn-create-new-post none-copy press-active">
                Start creating your first post
              </button>
            ) : (
              <Flex justify="center" className="pt-5">
                No articles posted yet
              </Flex>
            )}
          </>
        }
      />
    </>
  );
}

function UserScreen() {
  const { isMobile, isTablet } = useWindowSize();
  const me = useAuth((state) => state.user.id);
  const [params] = useSearchParams();
  const userId = params.get("id") || me;

  return (
    <WrapUserScreen as="main" id="user-screen" $mobile={isMobile ? "true" : undefined} $tablet={isTablet ? "true" : undefined}>
      <Flex vertical gap={16} style={{ minWidth: 0 }}>
        <Profile key={userId} userId={userId} isMe={userId === me} />
      </Flex>
    </WrapUserScreen>
  );
}

export default UserScreen;
