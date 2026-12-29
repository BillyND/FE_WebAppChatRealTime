import { CloseCircleOutlined, LoadingOutlined } from "@ant-design/icons";
import { Flex, Modal } from "antd";
import { useEffect, useRef, useState } from "react";
import { IconImage } from "../../assets/icons/icon";
import { useWindowSize } from "../../lib/hooks";
import { compressImage, sized, uploadImage } from "../../lib/images";
import { notifyError, notifySuccess } from "../../lib/notify";
import { createPost, updatePost, usePosts } from "../../store/posts";
import { useStyleApp } from "../../store/theme";
import { closeComposer } from "../../store/ui";
import { placeHolderInputPost } from "./NewPost";
import { WrapModalNewPost } from "./StyledPost";

/** Mounted only while open, so every opening starts from the current post. */
function ModalNewPost({ postId }) {
  const { isMobile } = useWindowSize();
  const {
    styleApp: { type },
  } = useStyleApp();
  const [original] = useState(() => (postId ? usePosts.getState().byId[postId] : null));
  const [description, setDescription] = useState(original?.description || "");
  /** null: no picture, "keep": the current one, otherwise a new file. */
  const [picture, setPicture] = useState(original?.image ? "keep" : null);
  const [preparing, setPreparing] = useState(false);
  const [saving, setSaving] = useState(false);
  const fileInput = useRef(null);
  const textarea = useRef(null);

  const preview = picture === "keep" ? sized(original.image.url, 400) : picture?.preview;
  const changed = !original || description.trim() !== original.description.trim() || (picture === "keep" ? false : Boolean(picture) || Boolean(original.image));
  const disabled = saving || preparing || (!description.trim() && !picture) || !changed;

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
      const { blob } = await compressImage(file);
      setPicture({ blob, preview: URL.createObjectURL(blob) });
    } catch (error) {
      notifyError(error);
    } finally {
      setPreparing(false);
    }
  };

  const save = async () => {
    if (disabled) return;
    setSaving(true);
    try {
      let image = picture === "keep" ? undefined : null;
      if (picture && picture !== "keep") {
        picture.ref ??= await uploadImage("post", picture.blob);
        image = picture.ref;
      }
      const result = original ? await updatePost(postId, description.trim(), image) : await createPost(description.trim(), image);
      notifySuccess(result);
      closeComposer();
    } catch (error) {
      notifyError(error);
      setSaving(false);
    }
  };

  const title = original ? "Update post" : "Create post";

  return (
    <Modal
      open
      zIndex={1100}
      style={{ top: isMobile ? 16 : 40 }}
      width={isMobile ? "calc(100vw - 32px)" : 500}
      className={`modal-create-post ${type}`}
      title={title}
      onCancel={() => !saving && closeComposer()}
      afterOpenChange={(open) => open && textarea.current?.focus()}
      footer={
        <Flex justify="end">
          <button type="button" className={`btn-create-post px-3 ${disabled ? "" : "enable press-active"}`} onClick={save} disabled={disabled}>
            {saving && <LoadingOutlined className="mr-2" />}
            {original ? "Update" : "Post"}
          </button>
        </Flex>
      }
    >
      <WrapModalNewPost $type={type}>
        <textarea
          ref={textarea}
          maxLength={8000}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className="input-content-post pt-3"
          aria-label="Post text"
          placeholder={placeHolderInputPost}
          disabled={saving}
          autoFocus
        />

        <div className="image-preview">
          {preview ? (
            <>
              <img src={preview} alt="Selected picture" />
              <button type="button" className="btn-plain icon-clear-image" aria-label="Remove picture" disabled={saving} onClick={() => setPicture(null)}>
                <CloseCircleOutlined />
              </button>
            </>
          ) : (
            <button type="button" className="btn-plain press-active container-upload-image" onClick={() => fileInput.current.click()}>
              <IconImage aria-hidden="true" />
              <span>Add image</span>
            </button>
          )}
          {preparing && (
            <div className="loading-upload-image">
              <LoadingOutlined aria-label="Preparing picture" />
            </div>
          )}
        </div>

        <input ref={fileInput} type="file" accept="image/*" hidden onChange={pick} />
      </WrapModalNewPost>
    </Modal>
  );
}

export default ModalNewPost;
