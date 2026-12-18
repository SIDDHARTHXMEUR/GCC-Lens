import { useEffect, useRef } from 'react';
import Editor, { loader } from '@monaco-editor/react';
import * as monaco from 'monaco-editor/editor/editor.api';
import { conf as cppConf, language as cppLanguage } from 'monaco-editor/languages/definitions/cpp/cpp';
import editorWorker from 'monaco-editor/editor/editor.worker?worker';

if (typeof self !== 'undefined' && !self.MonacoEnvironment) {
  self.MonacoEnvironment = {
    getWorker() {
      return new editorWorker();
    }
  };
}

for (const langId of ['c', 'cpp']) {
  if (!monaco.languages.getLanguages().some((l) => l.id === langId)) {
    monaco.languages.register({ id: langId });
  }
  monaco.languages.setLanguageConfiguration(langId, cppConf);
  monaco.languages.setMonarchTokensProvider(langId, cppLanguage);
}

loader.config({ monaco });

export function CodeEditorTile({
  code,
  lang,
  onChange,
  onCompile,
  errorLocation,
  compiling,
  highlightedLine,
  highlightedLines,
  onHoverLine,
  canReset,
  onResetExample
}) {
  const editorRef = useRef(null);
  const monacoRef = useRef(null);
  const decorationsRef = useRef([]);
  const onCompileRef = useRef(onCompile);
  const onHoverLineRef = useRef(onHoverLine);
  onCompileRef.current = onCompile;
  onHoverLineRef.current = onHoverLine;

  function handleBeforeMount(monaco) {
    monaco.editor.defineTheme('gcc-lens-pine', {
      base: 'vs-dark',
      inherit: true,
      rules: [
        { token: '', foreground: 'F1EDE0', background: '0F2B21' },
        { token: 'comment', foreground: '7B9085', fontStyle: 'italic' },
        { token: 'keyword', foreground: 'A3C45E', fontStyle: 'bold' },
        { token: 'keyword.directive', foreground: 'A3C45E' },
        { token: 'number', foreground: 'D8E0C8' },
        { token: 'string', foreground: 'EAE0BD' },
        { token: 'type', foreground: 'CAD7B8' },
        { token: 'identifier', foreground: 'F1EDE0' },
        { token: 'delimiter', foreground: '9FB0A5' },
        { token: 'operator', foreground: 'A3C45E' }
      ],
      colors: {
        'editor.background': '#0F2B21',
        'editor.foreground': '#F1EDE0',
        'editor.lineHighlightBackground': '#16382B',
        'editor.selectionBackground': '#255240',
        'editorCursor.foreground': '#CDF25A',
        'editorLineNumber.foreground': '#6A8176',
        'editorLineNumber.activeForeground': '#CDF25A',
        'editorGutter.background': '#0F2B21',
        'editorIndentGuide.background': '#1D4234'
      }
    });
  }

  function handleMount(editor, monaco) {
    editorRef.current = editor;
    monacoRef.current = monaco;
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => {
      onCompileRef.current?.();
    });
    editor.onMouseMove((e) => {
      const ln = e?.target?.position?.lineNumber || null;
      onHoverLineRef.current?.(ln);
    });
    editor.onMouseLeave(() => {
      onHoverLineRef.current?.(null);
    });
  }

  useEffect(() => {
    const editor = editorRef.current;
    const monaco = monacoRef.current;
    if (!editor || !monaco) return;
    const model = editor.getModel();
    if (!model) return;

    const lineCount = model.getLineCount();
    const linesSet = new Set();
    if (highlightedLine && highlightedLine >= 1 && highlightedLine <= lineCount) {
      linesSet.add(highlightedLine);
    }
    if (Array.isArray(highlightedLines)) {
      for (const ln of highlightedLines) {
        if (ln >= 1 && ln <= lineCount) linesSet.add(ln);
      }
    }

    decorationsRef.current = editor.deltaDecorations(
      decorationsRef.current,
      Array.from(linesSet).map((ln) => ({
        range: new monaco.Range(ln, 1, ln, 1),
        options: {
          isWholeLine: true,
          className: 'editor-sync-highlight',
          linesDecorationsClassName: 'editor-sync-glyph'
        }
      }))
    );
  }, [highlightedLine, highlightedLines, code]);

  useEffect(() => {
    const editor = editorRef.current;
    const monaco = monacoRef.current;
    if (!editor || !monaco) return;
    const model = editor.getModel();
    if (!model) return;

    if (errorLocation?.line) {
      monaco.editor.setModelMarkers(model, 'gcc-lens', [
        {
          startLineNumber: errorLocation.line,
          startColumn: errorLocation.column || 1,
          endLineNumber: errorLocation.line,
          endColumn: model.getLineMaxColumn(
            Math.min(errorLocation.line, model.getLineCount())
          ),
          message: 'GCC found a problem on this line',
          severity: monaco.MarkerSeverity.Error
        }
      ]);
    } else {
      monaco.editor.setModelMarkers(model, 'gcc-lens', []);
    }
  }, [errorLocation, code]);

  const lineCount = (code || '').split('\n').length;
  const editorHeight = Math.min(440, Math.max(210, lineCount * 22 + 36));

  return (
    <section
      aria-label="Source code editor"
      className="tile-pine flex h-full flex-col overflow-hidden"
    >
      <div className="flex items-center justify-between border-b hairline-pine px-5 py-3">
        <div className="flex items-center gap-2.5">
          <span className="mono-label text-[#F1EDE0]/75">(01) Your Code</span>
          <span className="tag-chip border hairline-pine text-[#F1EDE0]">
            {lang === 'cpp' ? 'C++' : 'C'}
          </span>
        </div>
        <div className="flex items-center gap-3">
          {canReset && onResetExample && (
            <button
              type="button"
              onClick={onResetExample}
              className="rounded-[8px] border hairline-pine px-2.5 py-0.5 font-mono text-[11px] text-[#F1EDE0]/80 transition-colors hover:border-[#CDF25A] hover:text-[#CDF25A]"
            >
              Reset example
            </button>
          )}
          {errorLocation?.line && (
            <span className="mono-label flex items-center gap-1.5 text-[#F1EDE0]">
              <span className="inline-block h-2 w-2 rounded-full bg-[#C9573B]" aria-hidden="true" />
              Line {errorLocation.line}
            </span>
          )}
          <span className="mono-label text-[#F1EDE0]/60 hidden sm:inline">
            {compiling ? 'Compiling...' : 'Ctrl / Cmd + Enter'}
          </span>
        </div>
      </div>

      <div style={{ minHeight: `${editorHeight}px` }} className="w-full flex-1 pt-2">
        <Editor
          height="100%"
          language={lang === 'cpp' ? 'cpp' : 'c'}
          theme="gcc-lens-pine"
          value={code}
          onChange={(val) => onChange(val ?? '')}
          beforeMount={handleBeforeMount}
          onMount={handleMount}
          options={{
            fontFamily: '"IBM Plex Mono", ui-monospace, monospace',
            fontSize: 13.5,
            lineHeight: 22,
            minimap: { enabled: false },
            scrollBeyondLastLine: false,
            padding: { top: 8, bottom: 12 },
            renderLineHighlight: 'line',
            automaticLayout: true,
            tabSize: 4
          }}
        />
      </div>
    </section>
  );
}
