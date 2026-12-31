import { Component, type ReactNode } from 'react';

type LoadBoundaryProps = { resetKey?: string; fallback: ReactNode; children: ReactNode };

// Code that is loaded on demand can fail to arrive: no connection, or a new version replaced the files.
export class LoadBoundary extends Component<LoadBoundaryProps, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidUpdate({ resetKey }: LoadBoundaryProps) {
    if (this.state.failed && resetKey !== this.props.resetKey) this.setState({ failed: false });
  }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}
