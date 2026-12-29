import { useState } from "react";
import BaseModal from "../../UI/BaseModal";
import { api } from "../../lib/api";
import { notifyError, notifySuccess } from "../../lib/notify";
import { WrapInputProblem } from "./HomeStyled";

function ModalReportProblem({ open, onClose }) {
  const [detail, setDetail] = useState("");
  const [sending, setSending] = useState(false);

  const send = async () => {
    if (!detail.trim()) return notifyError("Detail problem cannot be left blank!");
    setSending(true);
    try {
      const result = await api("/reports", { method: "POST", body: { detail: detail.trim() } });
      notifySuccess(result.message);
      setDetail("");
      onClose();
    } catch (error) {
      notifyError(error);
    } finally {
      setSending(false);
    }
  };

  return (
    <BaseModal className="modal-delete-post" open={open} onCancel={onClose} onOk={send} loadingFooter={sending} title="What's your problem?">
      <WrapInputProblem>
        <textarea
          value={detail}
          maxLength={4000}
          onChange={(e) => setDetail(e.target.value)}
          className="mt-3 input-problem"
          aria-label="Describe your problem"
          placeholder="Please tell me your problem here"
          spellCheck="false"
          autoFocus
        />
      </WrapInputProblem>
    </BaseModal>
  );
}

export default ModalReportProblem;
