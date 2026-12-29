import { StateMessage } from "./StateMessage";

export const ScreenFailed = () => (
  <div style={{ paddingTop: 100 }}>
    <StateMessage onRetry={() => location.reload()}>Something went wrong on this screen.</StateMessage>
  </div>
);
