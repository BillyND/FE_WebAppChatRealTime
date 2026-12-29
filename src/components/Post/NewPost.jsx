import { Flex } from "antd";
import { UserThumbnail } from "../../UI/UserThumbnail";
import { useAuth } from "../../store/auth";
import { openComposer } from "../../store/ui";
import { WrapCreateNewPost } from "./StyledPost";

export const placeHolderInputPost = "What are you thinking?";

function NewPost() {
  const avaUrl = useAuth((state) => state.user?.avaUrl);
  return (
    <WrapCreateNewPost className="none-copy pt-3 px-3">
      <Flex align="center" gap={16}>
        <UserThumbnail avaUrl={avaUrl} />
        <button type="button" className="btn-plain placeholder-create-post" onClick={() => openComposer()}>
          {placeHolderInputPost}
        </button>
        <button type="button" onClick={() => openComposer()} className="btn-plain button-post press-active">
          Post
        </button>
      </Flex>
    </WrapCreateNewPost>
  );
}

export default NewPost;
