import type { IncomingMessage } from "node:http";
import { type Plugin, defineConfig, mergeConfig } from "vite";
import { createTestD1 } from "../../packages/data/tests/helpers/sqliteD1";
import { FAILING_PATH, LISTENS_PATH } from "./tests/e2e-listens/paths";
import base from "./vite.config";

// The dev server of the `test:e2e:listens` suite only: `vite dev` as the other
// suites run it, plus a real SQLite database behind `POST /api/collect`, which
// has no D1 binding in dev and answers 503 there. The page talks to the real
// handler over HTTP on its own origin, so a request sent as a page closes is
// the browser's to finish.

const read = async (req: IncomingMessage): Promise<Buffer> => {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks);
};

function listensDatabase(): Plugin {
  return {
    name: "listens-e2e-database",
    configureServer(server) {
      // Built from `apps/web/schema.sql`; lives as long as the server.
      const db = createTestD1();
      let failing = false;
      server.middlewares.use(async (req, res, next) => {
        try {
          if (req.method === "POST" && req.url === "/api/collect") {
            if (failing) {
              res.statusCode = 503;
              res.end();
              return;
            }
            const { answerCollect } = (await server.ssrLoadModule(
              "/app/routes/api/collect.ts",
            )) as typeof import("./app/routes/api/collect");
            const request = new Request(`http://localhost${req.url}`, {
              method: "POST",
              headers: { "content-type": req.headers["content-type"] ?? "" },
              body: await read(req),
            });
            const answer = await answerCollect(request, db, Date.now());
            res.statusCode = answer.status;
            res.setHeader("content-type", answer.headers.get("content-type") ?? "text/plain");
            res.end(await answer.text());
            return;
          }
          if (req.method === "GET" && req.url === LISTENS_PATH) {
            res.setHeader("content-type", "application/json");
            res.end(JSON.stringify(db.raw.prepare("SELECT * FROM listens").all()));
            return;
          }
          if (req.method === "POST" && req.url === FAILING_PATH) {
            const asked: unknown = JSON.parse((await read(req)).toString("utf8"));
            failing =
              typeof asked === "object" && asked !== null && "on" in asked && asked.on === true;
            res.end();
            return;
          }
        } catch (error) {
          res.statusCode = 500;
          res.end(String(error));
          return;
        }
        next();
      });
    },
  };
}

export default mergeConfig(base, defineConfig({ plugins: [listensDatabase()] }));
