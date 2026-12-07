import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ChatMarkdown } from "./ChatMarkdown";

vi.mock("mermaid", () => ({
  default: {
    initialize: vi.fn(),
    render: vi.fn(async () => ({ svg: '<svg data-mock="chat-mermaid">diagram</svg>' })),
  },
}));

describe("ChatMarkdown", () => {
  it("renders links, headings, lists, tables, Shiki code blocks, and live Mermaid diagrams", async () => {
    const markdown = [
      "### BPMN overzicht",
      "",
      "Zie [OMG BPMN 2.0.2](https://www.omg.org/spec/BPMN/2.0.2/PDF/#page=149) voor de spec.",
      "",
      "- Eerste punt met `inlineCode`",
      "- Tweede punt met **vetgedrukt**",
      "",
      "| Pool | Rol |",
      "| --- | --- |",
      "| Klant | Bestelt |",
      "",
      "```mermaid",
      "flowchart LR",
      "  A[Klant] --> B[Webshop]",
      "```",
      "",
      "```ts",
      "const ok = true;",
      "```",
    ].join("\n");

    const { container } = render(<ChatMarkdown content={markdown} />);

    expect(screen.getByRole("heading", { name: "BPMN overzicht" })).toBeInTheDocument();

    const link = screen.getByRole("link", { name: "OMG BPMN 2.0.2" });
    expect(link).toHaveAttribute("href", "https://www.omg.org/spec/BPMN/2.0.2/PDF/#page=149");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");

    expect(container.querySelectorAll("ul li")).toHaveLength(2);
    expect(container.querySelector("table")).toBeInTheDocument();
    expect(screen.getByText("Klant")).toBeInTheDocument();
    expect(container.textContent).toContain("const ok = true;");
    expect(container.querySelector('span[style*="--code-keyword"]')?.textContent).toBe("const");

    // No raw triple backticks leaked into rendered output
    expect(container.textContent).not.toContain("```");

    await waitFor(() => {
      expect(screen.getByTestId("mermaid-svg")).toBeInTheDocument();
    });
  });

  it("ignores unsafe non-http(s) markdown links", () => {
    render(<ChatMarkdown content="Klik [hier](javascript:alert(1)) niet." />);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });
});
