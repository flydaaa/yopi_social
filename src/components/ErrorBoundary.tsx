import { Component, type ErrorInfo, type ReactNode } from 'react';
import { RotateCw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('error boundary caught an error:', error, info.componentStack);
  }

  private handleReload = () => {
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <section className="section error-boundary" role="alert">
          <div className="container">
            <div className="card error-boundary-card">
              <span className="pill pill-brown">something went wrong</span>
              <h2 className="error-boundary-title">this part of the page failed to load</h2>
              <p className="text-secondary error-boundary-copy">
                an unexpected error happened while rendering. reloading the page usually fixes it.
              </p>
              <div>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={this.handleReload}
                >
                  <RotateCw size={15} aria-hidden="true" />
                  <span>reload page</span>
                </button>
              </div>
            </div>
          </div>
        </section>
      );
    }

    return this.props.children;
  }
}
