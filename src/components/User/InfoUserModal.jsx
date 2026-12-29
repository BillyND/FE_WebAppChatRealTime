import { Flex } from "antd";
import BaseModal from "../../UI/BaseModal";
import SeparatingLine from "../../UI/SeparatingLine";
import { UserThumbnail } from "../../UI/UserThumbnail";
import { formatMonthYear } from "../../lib/format";

function InfoUserModal({ user, onClose }) {
  const { avaUrl, username, email, createdAt } = user;
  return (
    <BaseModal className="modal-delete-post" open onCancel={onClose} footer={null} width={400} aria-label={`About ${username}`}>
      <Flex vertical className="pt-4 pb-4 px-2" gap={8}>
        <Flex justify="space-between" gap={16}>
          <Flex vertical gap={8} style={{ width: "100%" }}>
            <Flex vertical>
              <b>Name</b>
              <span>{username}</span>
            </Flex>
            <SeparatingLine />
            {email && (
              <>
                <Flex vertical>
                  <b>Email</b>
                  <span>{email}</span>
                </Flex>
                <SeparatingLine />
              </>
            )}
          </Flex>
          <UserThumbnail avaUrl={avaUrl} size={55} />
        </Flex>
        <Flex vertical>
          <b>Time to join</b>
          <span>{formatMonthYear(createdAt)}</span>
        </Flex>
      </Flex>
    </BaseModal>
  );
}

export default InfoUserModal;
