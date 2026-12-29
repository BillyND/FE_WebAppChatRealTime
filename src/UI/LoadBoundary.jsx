import { Component } from "react";
import { isLoadError, reloadForNewBuild } from "../lib/stale-build";

/** Keeps a part that failed (for example a download) from blanking the whole app. */
export class LoadBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error) {
    if (isLoadError(error)) reloadForNewBuild();
    this.props.onFail?.();
  }

  render() {
    return this.state.failed ? (this.props.fallback ?? null) : this.props.children;
  }
}
