import { useEffect, useRef } from 'react';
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

  function handleBeforeMount(monaco) {
    monaco.editor.defineTheme('gcc-lens-forest', {
      base: 'vs-dark',
      inherit: true,
      rules: [
        { token: '', foreground: 'EFEBDD', background: '14301F' },
        { token: 'comment', foreground: '798C7D', fontStyle: 'italic' },
        { token: 'keyword', foreground: 'C6F24E', fontStyle: 'bold' },
        { token: 'keyword.directive', foreground: 'C6F24E' },
        { token: 'number', foreground: 'D8E0C8' },
        { token: 'string', foreground: 'EAE0BD' },
        { token: 'type', foreground: 'DDE8C5' },
        { token: 'identifier', foreground: 'EFEBDD' },
        { token: 'delimiter', foreground: 'A5B2A6' },
        { token: 'operator', foreground: 'C6F24E' }
      ],
      colors: {
        'editor.background': '#14301F',
        'editor.foreground': '#EFEBDD',
        'editor.lineHighlightBackground': '#1B3E29',
        'editor.selectionBackground': '#2D593D',
        'editorCursor.foreground': '#C6F24E',
        'editorLineNumber.foreground': '#6A7F6E',
        'editorLineNumber.activeForeground': '#C6F24E',
        'editorGutter.background': '#14301F',
        'editorIndentGuide.background': '#224530'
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
          message: 'GCC compilation error on this line',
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
      className="tile-forest flex flex-col overflow-hidden"
    >
      <div className="flex items-center justify-between border-b hairline-forest px-4 py-3">
        <div className="flex items-center gap-2.5">
          <span className="mono-label text-[#EFEBDD]/70">(01) Source Input</span>
          <span className="tag-chip border hairline-forest text-[#C6F24E]">
            {lang === 'cpp' ? 'C++' : 'C'}
          </span>
        </div>
        <div className="flex items-center gap-3">
          {errorLocation?.line && (
            <span className="mono-label flex items-center gap-1.5 text-[#EFEBDD]">
              <span className="inline-block h-2 w-2 rounded-full bg-[#F0552D]" aria-hidden="true" />
              Line {errorLocation.line}
            </span>
          )}
          <span className="mono-label text-[#EFEBDD]/55 hidden sm:inline">
            {compiling ? 'Compiling...' : 'Ctrl / Cmd + Enter'}
          </span>
        </div>
      </div>

      <div className="h-[340px] lg:h-[390px] w-full pt-2">
        <Editor
          height="100%"
          language={lang === 'cpp' ? 'cpp' : 'c'}
          theme="gcc-lens-forest"
          value={code}
          onChange={(val) => onChange(val ?? '')}
          beforeMount={handleBeforeMount}
          onMount={handleMount}
          options={{
            fontFamily: '"IBM Plex Mono", ui-monospace, monospace',
            fontSize: 13,
            lineHeight: 21,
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
