# session-image-assets Specification

## Purpose

Defines secure session-scoped local image serving in the ShowMe server and automatic image discovery in local-path and web-URL source loaders so agents can reliably reference existing images.

## Requirements

### Requirement: Session-scoped local image asset endpoint
The server SHALL expose `GET /api/sessions/:id/asset?path=<relative-path>` to serve image files located strictly inside the active session's local root directory.

#### Scenario: Serving a valid local repository image
- **WHEN** a client requests `GET /api/sessions/:id/asset?path=docs/arch.png` for a session backed by a local path (with local paths enabled) and `docs/arch.png` exists inside that root
- **THEN** the server responds `200` with `Content-Type: image/png`, `X-Content-Type-Options: nosniff`, and the image bytes

#### Scenario: Blocking path traversal, symlink escapes, and non-image files
- **WHEN** a client requests an asset path containing `..`, an absolute path, a symlink targeting outside the session root, or a non-image file (e.g., `.env`, `.ts`)
- **THEN** the server rejects the request with `400`, `403`, or `415` without reading or leaking file contents

#### Scenario: Enforcing `--no-local-paths` and non-local session isolation
- **WHEN** the server runs with `allowLocalPaths: false` or the session source is a `web-url` or `github-pr`
- **THEN** `GET /api/sessions/:id/asset` responds `403` and refuses all filesystem access

#### Scenario: Sandboxing served SVG assets and enforcing size limits
- **WHEN** a client requests a valid local `.svg` image or an image exceeding the 10 MiB limit
- **THEN** `.svg` responses include `Content-Security-Policy: default-src 'none'; sandbox`, and oversized files are rejected with `413`

### Requirement: Local-path source image discovery
The local-path source loader SHALL discover image files inside the target directory separately from text files and list their relative paths in the stage-1 context.

#### Scenario: Listing repository images for the agent
- **WHEN** `loadLocalPathSource` scans a directory containing `.png`, `.jpg`, `.webp`, or `.svg` files alongside source code
- **THEN** raster images are still excluded from text-file reads, while discovered relative image paths (capped to a bounded count) are included in the stage-1 context so agents can reference them in `Image` or `CompareImages`

### Requirement: Web-URL source image extraction
The web-URL source loader SHALL extract relevant `<img>` elements from fetched HTML pages before stripping tags and include validated public `https://` image URLs with alt text in the stage-1 context.

#### Scenario: Preserving article figures from fetched HTML
- **WHEN** `extractReadableFromHtml` processes an HTML document containing `<img src="/images/flow.png" alt="Request flow">` with base URL `https://example.com/post`
- **THEN** it resolves and validates `https://example.com/images/flow.png`, excludes private/non-HTTPS/duplicate/tracker images, and exposes the image URL and alt text in the extracted context
