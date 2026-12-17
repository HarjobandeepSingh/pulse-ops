import { readFileSync } from "node:fs";
import { clean } from "../clean.js";

const data = clean(
  JSON.parse(readFileSync(new URL("../service-usage.json", import.meta.url))),
);
const body = JSON.stringify(data);
export default function usage(req, res) {
  res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
  res.end(body);
}
