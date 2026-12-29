// Follows the `routes` of vercel.json the way Vercel does, so the browser scenarios see the same
// status codes and headers as a deployment.
import { statSync } from "node:fs";
import { join, resolve } from "node:path";
import type { Request, RequestHandler, Response } from "express";

interface Route {
  src?: string;
  handle?: string;
  dest?: string;
  status?: number;
  continue?: boolean;
  headers?: Record<string, string>;
}

export function vercelRoutes(routes: Route[], dist: string, api: (req: Request, res: Response) => void, header: (key: string, value: string) => string): RequestHandler {
  const phases: Record<string, Route[]> = { before: [] };
  let phase = "before";
  for (const route of routes) {
    if (route.handle) phases[(phase = route.handle)] = [];
    else phases[phase]!.push(route);
  }
  const root = resolve(dist);
  const matches = (route: Route, path: string) => new RegExp(`^${route.src}$`).test(path);
  const apply = (res: Response, route: Route) => Object.entries(route.headers ?? {}).forEach(([key, value]) => res.setHeader(key, header(key, value)));
  const fileAt = (path: string) => {
    const file = join(root, path === "/" ? "index.html" : path);
    return file.startsWith(root) && statSync(file, { throwIfNoEntry: false })?.isFile() ? file : null;
  };

  return (req, res) => {
    const path = req.path;
    phases.before!.filter((route) => matches(route, path)).forEach((route) => apply(res, route));
    const file = fileAt(path);
    if (file) {
      phases.hit!.filter((route) => matches(route, path)).forEach((route) => apply(res, route));
      // cacheControl off: only the headers from vercel.json and Vercel's own default.
      if (!res.getHeader("Cache-Control")) res.setHeader("Cache-Control", "public, max-age=0, must-revalidate");
      return void res.sendFile(file, { cacheControl: false });
    }
    const route = phases.filesystem!.find((candidate) => matches(candidate, path));
    if (route?.dest === "/api") return api(req, res);
    if (route) apply(res, route);
    if (route?.status) return void res.status(route.status).type("text/plain").send("NOT_FOUND");
    res.setHeader("Cache-Control", "public, max-age=0, must-revalidate");
    res.sendFile(fileAt("/index.html")!, { cacheControl: false });
  };
}
