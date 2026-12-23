// Si una part de l'app falla, en lloc de deixar la pantalla en blanc es mostra un avís amb un botó per
// tornar-ho a provar. Les fitxes ja són desades al mòbil: no es perd res.
import { Component, Fragment, type ErrorInfo, type ReactNode } from "react";

interface Props {
  children: ReactNode;
  /** Què es mostra si falla; `retry` torna a crear la part que ha fallat. */
  fallback: (retry: () => void) => ReactNode;
}

interface State {
  failed: boolean;
  attempt: number;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { failed: false, attempt: 0 };

  static getDerivedStateFromError(): Partial<State> {
    return { failed: true };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error("Error de l'app:", error, info.componentStack);
  }

  retry = () => this.setState((s) => ({ failed: false, attempt: s.attempt + 1 }));

  render() {
    if (this.state.failed) return this.props.fallback(this.retry);
    return <Fragment key={this.state.attempt}>{this.props.children}</Fragment>;
  }
}

/** Avís que ocupa el lloc de la part que ha fallat. */
export function Problem({ title, action, onAction }: { title: string; action: string; onAction: () => void }) {
  return (
    <div className="problem" role="alert">
      <p className="problem-title">{title}</p>
      <p className="muted">Les fitxes són desades al mòbil: no s'ha perdut res.</p>
      <button type="button" className="btn primary" onClick={onAction}>
        {action}
      </button>
    </div>
  );
}
