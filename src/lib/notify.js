// antd's message needs the themed context; <NotifyBridge/> hands it over once the app is mounted.
import { App } from "antd";
import { useEffect } from "react";

let message = null;

export function NotifyBridge() {
  const context = App.useApp();
  useEffect(() => {
    message = context.message;
  }, [context]);
  return null;
}

export const notifyError = (error) => message?.error(typeof error === "string" ? error : error?.message || "Server error!");
export const notifySuccess = (text) => message?.success(text);
