import { Component } from 'react';

// If a WebGL scene fails (context lost, driver blocklist, chunk failed to load),
// show the lighter fallback instead of breaking the page.
export default class GLBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(err) {
    console.warn('3D scene disabled:', err?.message || err);
  }

  render() {
    return this.state.failed ? this.props.fallback ?? null : this.props.children;
  }
}
