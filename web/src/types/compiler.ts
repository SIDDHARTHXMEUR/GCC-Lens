export type OptLevel = 'O0' | 'O1' | 'O2' | 'O3' | 'Os';
export type SourceLang = 'c' | 'cpp';

export interface AsmLineGroup {
  sourceLine: number;
  instructions: string[];
}

export interface PassInfo {
  index: number;
  name: string;
  content: string;
  cleanContent: string;
}

export interface CompileStats {
  asmInstructions: number;
  objectBytes: number;
  textBytes: number;
}

export interface CompileResult {
  ok: boolean;
  errorCode?: 'BUSY' | 'RATE_LIMITED' | 'TIMEOUT';
  preprocessed?: string;
  preprocessedClean?: string;
  gimple?: string;
  gimpleClean?: string;
  optimized?: string;
  optimizedClean?: string;
  rtl?: string;
  rtlClean?: string;
  assembly?: string;
  assemblyClean?: string;
  asmLineGroups?: AsmLineGroup[];
  disassembly?: string;
  disassemblyClean?: string;
  disassemblyNoBytes?: string;
  passes?: PassInfo[];
  cfg?: Record<string, string>;
  stats?: CompileStats;
  meta?: {
    durationMs: number;
    cached: boolean;
  };
  errors: string;
}
