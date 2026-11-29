import type { SourceMetadata } from "@showme/shared";

export interface DrilldownContextRequest {
  title: string;
  focusHint?: string;
  filePaths?: string[];
}

export interface LoadedSourceContext {
  title: string;
  metadata: SourceMetadata;
  stage1PromptContext: string;
  stage2Promise: Promise<void>;
  getDrilldownContext(req: DrilldownContextRequest): Promise<string>;
  workingDirectory?: string;
}

export interface CommandResult {
  stdout: string;
  stderr: string;
  exitCode: number;
  notFound?: boolean;
}

export interface CommandExecutor {
  exec(command: string, args: string[], cwd?: string): Promise<CommandResult>;
}
