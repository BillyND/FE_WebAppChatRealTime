// antd's message needs the themed context; <NotifyBridge/> creates it once the app is mounted.
import { message as antMessage } from "antd";
import { useEffect } from "react";

let message = null;

export function NotifyBridge() {
  const [api, holder] = antMessage.useMessage({ maxCount: 2 });
  useEffect(() => {
    message = api;
  }, [api]);
  return holder;
}

export const notifyError = (error) => message?.error(typeof error === "string" ? error : error?.message || "Server error!");
export const notifySuccess = (text) => message?.success(text);
