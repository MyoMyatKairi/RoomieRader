import React from 'react';
import { Button, Card } from './ui/primitives.tsx';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    let message = error.message || 'An unexpected error occurred.';
    try {
      const parsed = JSON.parse(error.message) as { error?: string; operationType?: string; path?: string };
      if (parsed.error) {
        if (parsed.error.includes('Quota exceeded')) {
          message =
            'Firestore daily free-tier quota was exceeded. Quota resets tomorrow, or you can upgrade your Firebase plan in the Firebase Console.';
        } else {
          message = `${parsed.error}${parsed.path ? ` (${parsed.operationType} on ${parsed.path})` : ''}`;
        }
      }
    } catch {
      // keep raw message
    }
    return { hasError: true, message };
  }

  override componentDidCatch(error: Error) {
    console.error('RoomieRader ErrorBoundary caught:', error);
  }

  override render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-canvas p-6 dark:bg-canvas-dark">
          <Card className="max-w-lg p-6">
            <h2 className="font-display text-lg font-semibold text-stone-950 dark:text-rose-50">
              Something went wrong
            </h2>
            <p className="mt-2 text-sm text-stone-600 dark:text-rose-200/70 break-words">
              {this.state.message}
            </p>
            <div className="mt-5 flex gap-3">
              <Button
                onClick={() => {
                  this.setState({ hasError: false, message: '' });
                }}
              >
                Try Again
              </Button>
              <Button variant="outline" onClick={() => window.location.assign('/')}>
                Return Home
              </Button>
            </div>
          </Card>
        </div>
      );
    }
    return this.props.children;
  }
}
