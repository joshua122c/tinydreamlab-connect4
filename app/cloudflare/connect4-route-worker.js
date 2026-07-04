const PAGES_HOSTNAME = "tinydreamlab-connect4.pages.dev";

export default {
  async fetch(request) {
    const url = new URL(request.url);

    if (url.pathname === "/connect4") {
      url.pathname = "/connect4/";
      return Response.redirect(url.toString(), 308);
    }

    if (!url.pathname.startsWith("/connect4/")) {
      return new Response("Not found", { status: 404 });
    }

    const targetUrl = new URL(request.url);
    targetUrl.protocol = "https:";
    targetUrl.hostname = PAGES_HOSTNAME;
    targetUrl.port = "";

    return fetch(new Request(targetUrl, request));
  },
};
