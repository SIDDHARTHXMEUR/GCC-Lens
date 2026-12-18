import { Component, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/newsreader/opsz.css';
import '@fontsource-variable/newsreader/opsz-italic.css';
import '@fontsource-variable/inter-tight';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import App from './App.jsx';
import './index.css';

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
        <main className="min-h-screen bg-[#F1EDE0] px-6 py-12 text-[#111A14]">
          <div className="tile-paper mx-auto max-w-xl border-l-4 border-l-[#C9573B] p-8">
            <span className="mono-label text-[#C9573B]">GCC Lens · Recovery</span>
            <h1 className="mt-2 font-serif text-h2 text-[#111A14]">
              Something went wrong rendering this view.
            </h1>
            <p className="mt-2 font-sans text-body text-[#55635A]">
              Reload the page or reset to the default Loop sum example.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 h-9 rounded-[10px] bg-[#0F2B21] px-4 font-sans text-small font-medium text-[#EFEBDD] hover:bg-[#CDF25A] hover:text-[#111A14]"
            >
              Reload page
            </button>
          </div>
        </main>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <GlobalErrorBoundary>
      <App />
    </GlobalErrorBoundary>
  </StrictMode>
);
