import { Component, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/newsreader/400.css';
import '@fontsource/newsreader/400-italic.css';
import '@fontsource/newsreader/500.css';
import '@fontsource/newsreader/500-italic.css';
import '@fontsource/inter-tight/400.css';
import '@fontsource/inter-tight/500.css';
import '@fontsource/inter-tight/600.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import './index.css';
import App from './App.jsx';

class GlobalErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  render() {
    if (this.state.error) {
      return (
        <div className="min-h-screen bg-[#F1EDE0] p-6 text-[#111A14]">
          <div className="mx-auto max-w-2xl tile-cream border-l-4 border-l-[#C9573B] p-8">
            <span className="mono-label text-[#9E3F27]">GCC Lens · Recovery</span>
            <h1 className="mt-2 font-serif text-3xl text-[#111A14]">
              Something unexpected happened.
            </h1>
            <p className="mt-2 font-sans text-base text-[#3A4740]">
              {this.state.error.message || 'Reload the page to reset your workspace.'}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 min-h-[44px] rounded-[10px] bg-[#0F2B21] px-5 py-2.5 font-mono text-xs uppercase text-[#CDF25A] hover:bg-[#194032]"
            >
              Reload GCC Lens
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function NotFoundPage() {
  return (
    <div className="min-h-screen bg-[#F1EDE0] px-6 py-16 text-[#111A14]">
      <div className="mx-auto max-w-2xl space-y-6">
        <div className="tile-cream p-8">
          <span className="mono-label text-[#55635A]">GCC Lens · 404</span>
          <h1 className="mt-2 font-serif text-5xl tracking-tight text-[#111A14]">
            Page not found
          </h1>
          <p className="mt-3 font-sans text-base leading-relaxed text-[#3A4740]">
            That link does not exist in GCC Lens. Everything lives on the main workspace.
          </p>
          <a
            href="/"
            className="mt-6 inline-flex min-h-[44px] items-center gap-2 rounded-[10px] bg-[#0F2B21] px-5 py-2.5 font-sans text-sm font-medium text-[#F1EDE0] transition-colors hover:bg-[#CDF25A] hover:text-[#111A14]"
          >
            Return to GCC Lens <span className="font-mono">-&gt;</span>
          </a>
        </div>
      </div>
    </div>
  );
}

const pathname = typeof window !== 'undefined' ? window.location.pathname : '/';
const isRootRoute = pathname === '/' || pathname === '/index.html';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <GlobalErrorBoundary>
      {isRootRoute ? <App /> : <NotFoundPage />}
    </GlobalErrorBoundary>
  </StrictMode>
);
