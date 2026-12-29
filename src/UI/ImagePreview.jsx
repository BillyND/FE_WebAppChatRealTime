import { Image } from "antd";
import { previewImage, useUi } from "../store/ui";
import { sized } from "../lib/images";

function ImagePreview() {
  const src = useUi((state) => state.previewImage);
  if (!src) return null;
  return (
    <Image
      className="preview-anchor"
      src={sized(src, 1600)}
      alt=""
      preview={{ open: true, onOpenChange: (open) => !open && previewImage("") }}
    />
  );
}

export default ImagePreview;
