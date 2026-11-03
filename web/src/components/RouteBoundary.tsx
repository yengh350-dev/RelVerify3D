import { Component, type ReactNode } from "react";
export default class RouteBoundary extends Component<
  { children: ReactNode; routeKey: string },
  { error: boolean }
> {
  state = { error: false };
  static getDerivedStateFromError() {
    return { error: true };
  }
  componentDidUpdate(previous: { routeKey: string }) {
    if (previous.routeKey !== this.props.routeKey && this.state.error)
      this.setState({ error: false });
  }
  render() {
    return this.state.error ? (
      <div className="page">
        <div className="empty" role="alert">
          <h1>当前页面暂时无法显示</h1>
          <p>
            已经保存的项目和实验仍在。可以重试当前页面，或通过侧栏切换到其他功能。
          </p>
          <button
            className="primary"
            onClick={() => this.setState({ error: false })}
          >
            重试当前页面
          </button>
        </div>
      </div>
    ) : (
      this.props.children
    );
  }
}
