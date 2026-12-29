import { LoadingOutlined } from "@ant-design/icons";

export const SpinnerLoading = ({ style, className = "" }) => (
  <div className={`spinner-box transition-02 ${className}`} style={style} role="status" aria-label="Loading">
    <LoadingOutlined className="icon-loading" />
  </div>
);
