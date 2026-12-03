import { ChevronRight, ExternalLink, FileText, GitPullRequest, Globe, Sparkles } from "lucide-react";
import {
  getActiveRootNode,
  getBreadcrumbTrail,
  useShowMeStore,
} from "../store/session-store";
import { SessionSwitcher } from "./SessionSwitcher";
import { ThemeToggle } from "./ThemeToggle";

export function HeaderBreadcrumbs() {
  const session = useShowMeStore((s) => s.session);
  const activeNodeId = useShowMeStore((s) => s.activeNodeId);
  const selectNode = useShowMeStore((s) => s.selectNode);

  const trail = session ? getBreadcrumbTrail(session.nodes, activeNodeId) : [];
  const activeRoot = getActiveRootNode(session, activeNodeId);
  const activeSource = activeRoot?.source ?? session?.source;

  return (
    <header className="flex items-center justify-between gap-2 border-b border-line bg-panel px-4 py-2 pt-[max(0.5rem,env(safe-area-inset-top))] sm:gap-4 lg:pl-5 lg:pr-4">
      <div className="flex min-w-0 items-center gap-2 sm:gap-3">
        <div className="font-heading flex shrink-0 items-center gap-2 text-[15px] font-bold tracking-tight text-fg-strong">
          <Sparkles className="h-4 w-4" />
          <span className="hidden sm:inline">ShowMe</span>
        </div>

        <SessionSwitcher />

        {trail.length > 0 && <span className="hidden text-fg-faint md:inline">/</span>}

        <nav aria-label="Breadcrumb" className="hidden min-w-0 items-center gap-1 overflow-x-auto md:flex">
          {trail.map((node, idx) => {
            const isLast = idx === trail.length - 1;
            return (
              <div key={node.id} className="flex min-w-0 items-center gap-1">
                {idx > 0 && <ChevronRight className="h-3.5 w-3.5 shrink-0 text-fg-faint" />}
                <button
                  type="button"
                  onClick={() => selectNode(node.id)}
                  className={`max-w-[240px] truncate rounded-md px-2 py-0.5 text-[13px] transition-colors cursor-pointer ${
                    isLast
                      ? "bg-chip font-medium text-fg-strong"
                      : "text-fg-muted hover:bg-chip hover:text-fg-strong"
                  }`}
                >
                  {node.title}
                </button>
              </div>
            );
          })}
        </nav>
      </div>

      <div className="flex shrink-0 items-center gap-3">
        {activeSource?.kind === "github-pr" && (
          <div className="hidden items-center gap-3 text-xs text-fg-muted lg:flex">
            <span className="flex items-center gap-1.5">
              <GitPullRequest className="h-3.5 w-3.5" />
              <span className="font-mono">
                {activeSource.owner}/{activeSource.repo}#{activeSource.number}
              </span>
            </span>
            {activeSource.changedFiles !== undefined && (
              <span className="rounded-md bg-chip px-2 py-0.5 font-medium">
                {activeSource.changedFiles} files
              </span>
            )}
            {activeSource.additions !== undefined && activeSource.deletions !== undefined && (
              <span className="font-mono font-semibold">
                <span className="text-ok">+{activeSource.additions}</span>{" "}
                <span className="text-bad">-{activeSource.deletions}</span>
              </span>
            )}
          </div>
        )}

        {activeSource?.kind === "local-path" && (
          <div className="hidden items-center gap-3 text-xs text-fg-muted lg:flex">
            <span className="flex items-center gap-1.5">
              <FileText className="h-3.5 w-3.5" />
              <span className="font-mono">{activeSource.displayPath}</span>
            </span>
            <span className="rounded-md bg-chip px-2 py-0.5 font-medium">
              {activeSource.fileCount} {activeSource.fileCount === 1 ? "file" : "files"}
            </span>
          </div>
        )}

        {activeSource?.kind === "web-url" && (
          <div className="hidden items-center gap-2 text-xs text-fg-muted lg:flex">
            <a
              href={activeSource.url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1.5 rounded-md px-2 py-0.5 transition-colors hover:bg-chip hover:text-fg-strong"
              title={activeSource.url}
            >
              <Globe className="h-3.5 w-3.5" />
              <span className="font-mono">{activeSource.hostname}</span>
              <ExternalLink className="h-3 w-3 text-fg-faint" />
            </a>
          </div>
        )}

        <ThemeToggle />
      </div>
    </header>
  );
}
