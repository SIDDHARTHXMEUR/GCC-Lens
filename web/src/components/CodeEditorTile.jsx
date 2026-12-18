import { useEffect, useMemo, useRef } from 'react';
import Editor from '@monaco-editor/react';

export function CodeEditorTile({
  code,
  lang,
  onChange,
  onCompile,
  errorLocation,
  compiling
}) {
  const editorRef = useRef(null);
  const monacoRef = useRef(null);
  const onCompileRef = useRef(onCompile);
  onCompileRef.current = onCompile;

  const editorHeight = useMemo(() => {
    const lineCount = (code || '').split('\n').length;
    return Math.min(500, Math.max(290, lineCount * 22 + 36));
  }, [code]);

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
  }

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

  return (
    <section
      aria-label="Source code editor"
      className="tile-pine flex flex-col overflow-hidden"
    >
      <div className="flex items-center justify-between border-b hairline-pine px-5 py-3.5">
        <div className="flex items-center gap-2.5">
          <span className="mono-label text-[#F1EDE0]/75">(01) Your Code</span>
          <span className="tag-chip border hairline-pine text-[#F1EDE0]">
            {lang === 'cpp' ? 'C++' : 'C'}
          </span>
        </div>
        <div className="flex items-center gap-3">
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

      <div style={{ height: `${editorHeight}px` }} className="w-full pt-2 transition-[height] duration-200">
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
