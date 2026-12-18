import { TOKENS } from '../styles/tokens';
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
  onSelectLine,
  canReset,
  onResetExample
}) {
  const editorRef = useRef(null);
  const monacoRef = useRef(null);
  const decorationsRef = useRef([]);
  const onCompileRef = useRef(onCompile);
  const onHoverLineRef = useRef(onHoverLine);
  const onSelectLineRef = useRef(onSelectLine);
  onCompileRef.current = onCompile;
  onHoverLineRef.current = onHoverLine;
  onSelectLineRef.current = onSelectLine;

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
    editor.onMouseDown((e) => {
      const ln = e?.target?.position?.lineNumber || null;
      if (ln && onSelectLineRef.current) {
        onSelectLineRef.current(ln);
      }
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

    const nextDecorations = [];
    for (let ln = 1; ln <= lineCount; ln += 1) {
      const txt = model.getLineContent(ln).trim();
      if (!txt) continue;
      const paletteIdx = (ln - 1) % 6;
      const active = linesSet.has(ln);
      nextDecorations.push({
        range: new monaco.Range(ln, 1, ln, 1),
        options: {
          isWholeLine: active,
          className: active ? `editor-line-tint-${paletteIdx}` : undefined,
          linesDecorationsClassName: `editor-line-id-${paletteIdx}`
        }
      });
    }

    decorationsRef.current = editor.deltaDecorations(
      decorationsRef.current,
      nextDecorations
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
  const editorHeight = Math.min(520, Math.max(220, lineCount * 22 + 32));

  return (
    <section
      aria-label="Source code editor"
      className="tile-ink editor-ink-surface flex flex-col overflow-hidden lg:h-full lg:min-h-[360px]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b hairline-pine px-5 py-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="mono-label text-[#EFEBDD]/85">(01) Your recipe</span>
          <span className="font-mono text-label text-[#EFEBDD]/80">
            Source · {lang === 'cpp' ? 'C++' : 'C'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {canReset && onResetExample && (
            <button
              type="button"
              onClick={onResetExample}
              className="rounded-[8px] border hairline-pine px-2.5 py-1 font-mono text-label text-[#EFEBDD]/80 transition-colors hover:border-[#CDF25A] hover:text-[#CDF25A]"
            >
              Reset
            </button>
          )}
          {errorLocation?.line && (
            <span className="mono-label flex items-center gap-1.5 text-[#EFEBDD]">
              <span className="inline-block h-2 w-2 rounded-full bg-[#C9573B]" aria-hidden="true" />
              Line {errorLocation.line}
            </span>
          )}
          <span className="mono-label text-[#EFEBDD]/80 hidden xl:inline">
            {compiling ? 'Compiling...' : 'Ctrl+Enter'}
          </span>
        </div>
      </div>

      <div style={{ height: `${editorHeight}px` }} className="w-full pt-2">
        <Editor
          height={editorHeight}
          language={lang === 'cpp' ? 'cpp' : 'c'}
          theme="gcc-lens-pine"
          value={code}
          onChange={(val) => onChange(val ?? '')}
          beforeMount={handleBeforeMount}
          onMount={handleMount}
          options={{
            fontFamily: TOKENS.fonts.mono,
            fontSize: TOKENS.fontSize.code,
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
