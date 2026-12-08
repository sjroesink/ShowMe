import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useShowMeStore } from "../store/session-store";
import { CommentableBlock } from "./CommentableBlock";
import { MediaLightbox, parseSvgIntrinsicSize } from "./MediaLightbox";
import { RevealScope } from "./RevealContext";

beforeEach(() => {
  useShowMeStore.getState().reset();
});

describe("MediaLightbox", () => {
  it("parses intrinsic SVG size from viewBox or width/height", () => {
    expect(parseSvgIntrinsicSize('<svg viewBox="0 0 640 320"></svg>')).toEqual({
      width: 640,
      height: 320,
    });
    expect(parseSvgIntrinsicSize('<svg width="400px" height="200px"></svg>')).toEqual({
      width: 400,
      height: 200,
    });
  });

  it("renders image content with canvas background, zoom controls, and keyboard Escape close", () => {
    const onClose = vi.fn();
    render(
      <MediaLightbox
        title="Architecture"
        content={{ kind: "image", src: "https://example.com/arch.png", alt: "Architecture" }}
        caption="System overview"
        background="light"
        onClose={onClose}
      />,
    );

    expect(screen.getByRole("dialog", { name: /Architecture/i })).toBeInTheDocument();
    const img = screen.getByRole("img", { name: "Architecture" });
    expect(img).toHaveAttribute("src", "https://example.com/arch.png");
    expect(img).toHaveAttribute("referrerpolicy", "no-referrer");
    expect(document.querySelector('[data-surface="light"]')).not.toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    expect(screen.getByRole("button", { name: "Reset zoom" })).toHaveTextContent("125%");

    fireEvent.keyDown(window, { key: "-" });
    expect(screen.getByRole("button", { name: "Reset zoom" })).toHaveTextContent("100%");

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("RevealScope + CommentableBlock integration", () => {
  it("chains outer and inner reveal callbacks when a nested CommentableBlock is highlighted", () => {
    const order: string[] = [];

    render(
      <RevealScope onReveal={() => order.push("outer")}>
        <RevealScope onReveal={() => order.push("inner")}>
          <CommentableBlock
            blockType="Text"
            label="Nested Note"
            excerpt="Nested text"
            statementId="nestedNote"
          >
            <p>Hidden content</p>
          </CommentableBlock>
        </RevealScope>
      </RevealScope>,
    );

    expect(order).toEqual([]);

    act(() => {
      useShowMeStore.setState({ activeNodeId: "root", highlightedBlockId: "root:nestedNote" });
    });

    expect(order).toEqual(["outer", "inner"]);
  });
});
