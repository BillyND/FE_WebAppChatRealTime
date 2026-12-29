import { Flex } from "antd";
import { useEffect } from "react";
import { SpinnerLoading } from "../../UI/SpinnerLoading";
import { StateMessage } from "../../UI/StateMessage";
import { useReach } from "../../lib/hooks";
import { loadAllUsers, useUsers } from "../../store/users";
import ItemPreviewUser from "./ItemPreviewUser";

export default function ListAllUsers() {
  const { ids, cursor, status } = useUsers((state) => state.all);
  const more = useReach(() => loadAllUsers({ more: true }), Boolean(cursor) && status === "ready");

  useEffect(() => {
    loadAllUsers();
  }, []);

  return (
    <div className="wrap-list-all-user pl-2 pb-3" id="list-all-user">
      <Flex vertical gap={16}>
        {ids.map((id) => (
          <ItemPreviewUser key={id} userId={id} />
        ))}
        {ids.length > 0 && <hr className="gray ml-5" />}
        {!ids.length && status === "ready" && <StateMessage>No other people here yet.</StateMessage>}
        {status === "error" && <StateMessage onRetry={() => loadAllUsers({ more: ids.length > 0 })}>Could not load people.</StateMessage>}
        {(status === "loading" || status === "idle") && <SpinnerLoading />}
        <div ref={more} className="reach" />
      </Flex>
    </div>
  );
}
