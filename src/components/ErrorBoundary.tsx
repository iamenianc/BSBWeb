import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'An unexpected rendering error occurred.',
    };
  }

  public componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // Error UI state already captured in getDerivedStateFromError
  }

  public render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="loading-banner" role="alert">
        <div style={{ textAlign: 'center', maxWidth: 420, padding: '0 20px' }}>
          <p style={{ margin: '0 0 12px', textTransform: 'none', letterSpacing: '0.02em' }}>
            Something went wrong while rendering the reader.
          </p>
          {this.state.message && (
            <p
              style={{
                margin: '0 0 16px',
                fontSize: 12,
                opacity: 0.75,
                textTransform: 'none',
                letterSpacing: 'normal',
              }}
            >
              {this.state.message}
            </p>
          )}
          <button
            type="button"
            className="editorial-btn editorial-btn--primary"
            onClick={() => window.location.reload()}
          >
            Reload Reader
          </button>
        </div>
      </div>
    );
  }
}
