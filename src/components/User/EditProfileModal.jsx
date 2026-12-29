import { LoadingOutlined, LockOutlined } from "@ant-design/icons";
import { Flex } from "antd";
import { useEffect, useRef, useState } from "react";
import BaseModal from "../../UI/BaseModal";
import SeparatingLine from "../../UI/SeparatingLine";
import { UserThumbnail } from "../../UI/UserThumbnail";
import { api } from "../../lib/api";
import { TYPE_STYLE_APP } from "../../lib/constants";
import { compressImage, uploadImage } from "../../lib/images";
import { notifyError, notifySuccess } from "../../lib/notify";
import { useAuth } from "../../store/auth";
import { refreshFeeds } from "../../store/posts";
import { useStyleApp } from "../../store/theme";
import { putUsers } from "../../store/users";
import { WrapEditProfile } from "./UserScreenStyled";

function InputInfoUser({ label, value, onChange, ...rest }) {
  return (
    <label className="profile-field">
      <b>{label}</b>
      <input type="text" value={value} onChange={(e) => onChange(e.target.value)} className="input-about-of-user" {...rest} />
    </label>
  );
}

/** Mounted only while open, so the fields always start from the saved profile. */
function EditProfileModal({ onClose }) {
  const user = useAuth((state) => state.user);
  const {
    styleApp: { type },
  } = useStyleApp();
  const [username, setUsername] = useState(user.username);
  const [about, setAbout] = useState(user.about);
  const [picture, setPicture] = useState(null);
  const [preparing, setPreparing] = useState(false);
  const [saving, setSaving] = useState(false);
  const fileInput = useRef(null);

  useEffect(() => {
    const url = picture?.preview;
    return () => url && URL.revokeObjectURL(url);
  }, [picture]);

  const pick = async (event) => {
    const file = event.target.files[0];
    event.target.value = "";
    if (!file) return;
    setPreparing(true);
    try {
      const { blob } = await compressImage(file, 512);
      setPicture({ blob, preview: URL.createObjectURL(blob) });
    } catch (error) {
      notifyError(error);
    } finally {
      setPreparing(false);
    }
  };

  const save = async (event) => {
    event.preventDefault();
    if (saving || preparing) return;
    if (!username.trim()) return notifyError("Username is required.");
    setSaving(true);
    try {
      if (picture) picture.ref ??= await uploadImage("avatar", picture.blob);
      const result = await api("/me", { method: "PATCH", body: { username: username.trim(), about: about.trim(), ...(picture && { avatar: picture.ref }) } });
      useAuth.getState().setUser(result.user);
      const { id, avaUrl, username: name, about: story, followerCount } = result.user;
      putUsers([{ id, avaUrl, username: name, about: story, followerCount }]);
      refreshFeeds();
      notifySuccess(result.message);
      onClose();
    } catch (error) {
      notifyError(error);
      setSaving(false);
    }
  };

  return (
    <BaseModal className="modal-delete-post" open onCancel={() => !saving && onClose()} footer={null} width={400} aria-label="Edit profile">
      <WrapEditProfile $dark={type === TYPE_STYLE_APP.DARK ? "true" : undefined}>
        <form className="edit-profile pt-4 pb-4 px-2" onSubmit={save}>
          <Flex justify="space-between" gap={16} className="width-100-per">
            <Flex vertical gap={12} className="width-100-per">
              <Flex vertical>
                <b>Email</b>
                <Flex align="center" gap={4} style={{ cursor: "no-drop" }}>
                  <LockOutlined aria-hidden="true" />
                  <span>{user.email}</span>
                </Flex>
              </Flex>
              <SeparatingLine />
            </Flex>
            <button type="button" className="btn-plain press-active label-input-avatar" aria-label="Change picture" onClick={() => fileInput.current.click()}>
              {preparing ? <LoadingOutlined /> : <UserThumbnail avaUrl={picture?.preview || user.avaUrl} size={55} />}
            </button>
            <input ref={fileInput} type="file" accept="image/*" hidden onChange={pick} />
          </Flex>

          <InputInfoUser label="User name" value={username} onChange={setUsername} maxLength={50} />
          <SeparatingLine />
          <InputInfoUser label="Story" value={about} onChange={setAbout} maxLength={1000} />

          <button type="submit" className={`btn-plain btn-done-edit press-active ${saving ? "loading" : ""}`} disabled={saving}>
            Done
            {saving && <LoadingOutlined className="ml-2" />}
          </button>
        </form>
      </WrapEditProfile>
    </BaseModal>
  );
}

export default EditProfileModal;
