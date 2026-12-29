import { useEffect } from "react";
import { useWindowSize } from "../../lib/hooks";
import { loadFeed } from "../../store/posts";
import ListPost from "../Post/ListPost";
import NewPost from "../Post/NewPost";
import { WrapHomeScreen } from "./HomeStyled";

export default function HomeScreen() {
  const { isMobile, isTablet } = useWindowSize();

  useEffect(() => {
    loadFeed("home");
  }, []);

  return (
    <WrapHomeScreen as="main" id="home-screen" $mobile={isMobile ? "true" : undefined} $tablet={isTablet ? "true" : undefined}>
      <NewPost />
      <ListPost feedKey="home" empty="No posts yet. Be the first one!" />
    </WrapHomeScreen>
  );
}
