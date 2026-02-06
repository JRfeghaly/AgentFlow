import { Request, Response, NextFunction } from "express";
import { db } from "../db.js";

export type AuthedUser = {
  id: string;
  name: string;
  apiKey: string;
};

export function authRequired(req: Request, res: Response, next: NextFunction) {
  const apiKey = req.header("x-api-key");

  if (!apiKey) {
    return res.status(401).json({ error: "Missing API key" });
  }

  const stmt = db.prepare(
    "SELECT id, name, api_key as apiKey FROM users WHERE api_key = ?"
  );
  const user = stmt.get(apiKey) as AuthedUser | undefined;

  if (!user) {
    return res.status(401).json({ error: "Invalid API key" });
  }

  (req as Request & { user: AuthedUser }).user = user;
  next();
}
