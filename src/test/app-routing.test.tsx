import { QueryClient } from "@tanstack/react-query";
import { createRouter, rootRouteId } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";

import { routeTree } from "@/routeTree.gen";

// Match routes without running loaders or rendering: loaders may need a server or
// network the test run lacks, and jsdom never loads the stylesheets React waits on.
describe("App routing", () => {
  it("matches a page for / instead of falling back to not found", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });

    const matches = router.matchRoutes("/");

    expect(matches.at(-1)?.routeId).not.toBe(rootRouteId);
  });

  it("matches the mobile navigation destinations and support page", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
    expect(router.matchRoutes("/app").at(-1)?.routeId).toBe("/app");
    expect(router.matchRoutes("/friends").at(-1)?.routeId).toBe("/friends");
    expect(router.matchRoutes("/messages").at(-1)?.routeId).toBe("/messages");
    expect(router.matchRoutes("/contact").at(-1)?.routeId).toBe("/contact");
  });

  it("matches /video-chat, /admin, /discover, and public legal routes", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
    expect(router.matchRoutes("/video-chat").at(-1)?.routeId).toBe("/video-chat");
    expect(router.matchRoutes("/admin").at(-1)?.routeId).toBe("/admin");
    expect(router.matchRoutes("/discover").at(-1)?.routeId).toBe("/discover");
    expect(router.matchRoutes("/about").at(-1)?.routeId).toBe("/about");
    expect(router.matchRoutes("/safety").at(-1)?.routeId).toBe("/safety");
    expect(router.matchRoutes("/terms").at(-1)?.routeId).toBe("/terms");
    expect(router.matchRoutes("/privacy").at(-1)?.routeId).toBe("/privacy");
  });
});
