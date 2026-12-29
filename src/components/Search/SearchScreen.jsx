import { Flex } from "antd";
import { useWindowSize } from "../../lib/hooks";
import { useStyleApp } from "../../store/theme";
import InputSearch from "./InputSearch";
import ListAllUsers from "./ListAllUsers";
import { WrapSearchScreen } from "./SearchScreenStyled";

function SearchScreen() {
  const {
    styleApp: { type },
  } = useStyleApp();
  const { isMobile } = useWindowSize();

  return (
    <WrapSearchScreen as="main" id="search-screen" $mobile={isMobile ? "true" : undefined} $type={type}>
      <Flex vertical gap={16}>
        <InputSearch />
        <ListAllUsers />
      </Flex>
    </WrapSearchScreen>
  );
}

export default SearchScreen;
